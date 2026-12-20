import * as z from 'zod/mini';
import {DEVICE_TRIP_LIMIT,itinerariesChanged,itineraryKey,validateEditableItinerary} from './pipItinerary.mjs';
import type {PortableItinerary} from './pipItinerary.mjs';
import {STORAGE,sanitizeTrip,parseStoredTrip} from './tripPlan.mjs';
import {lifecycleKeyPrefix,normalizeTripLifecycle,unlinkedNotesId} from './tripLifecycle.mjs';
const MAX_BYTES=700_000;
type DeviceStorage=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>;
export type DeviceBackup={schema:1;entries:Record<string,string>};
function owned(key:string){
 return key===STORAGE||key===itineraryKey||(key.startsWith(lifecycleKeyPrefix)&&/^[A-Za-z0-9_:%-]{1,150}$/.test(key.slice(lifecycleKeyPrefix.length)));
}
const backupEnvelope=z.strictObject({schema:z.literal(1),entries:z.record(z.string().check(z.refine(owned)),z.string())});
const bad=()=>Error('A saved record could not be read. Nothing was changed.');
function clean(key:string,raw:string):string{
 let v;try{v=JSON.parse(raw);}catch{throw bad();}
 if(key===itineraryKey){
  if(!Array.isArray(v))throw bad();
  const ids=new Set<string>();
  return JSON.stringify(v.map(row=>{
   if(!row||typeof row.id!=='string'||!row.id||row.id==='preview'||ids.has(row.id))throw bad();
   ids.add(row.id);
   const {conversation: _private,...plan}=validateEditableItinerary({...row,conversation:[]});
   return {...plan,id:row.id,...(typeof row.createdAt==='string'?{createdAt:row.createdAt}:{})};
  }));
 }
 if(!v||typeof v!=='object'||Array.isArray(v))throw bad();
 if(key===STORAGE)try{return JSON.stringify(parseStoredTrip(raw).trip);}catch{throw bad();}
 if(key.startsWith(lifecycleKeyPrefix))return JSON.stringify(normalizeTripLifecycle(v));
 return JSON.stringify(v);
}
export function encodeDeviceBackup(backup:DeviceBackup){
 const payload=JSON.stringify(backup);
 if(new TextEncoder().encode(payload).length>MAX_BYTES)throw Error('This backup is too large to save in one file. Your device data is unchanged.');
 return payload;
}
export function parseDeviceBackup(payload:string):DeviceBackup{
 if(typeof payload!=='string'||new TextEncoder().encode(payload).length>MAX_BYTES)throw bad();
 let data:unknown;try{data=JSON.parse(payload);}catch{throw bad();}
 // Validate original keys too; the parser may discard prototype-related keys.
 const keys=data&&typeof data==='object'&&'entries' in data?data.entries:null;
 if(keys&&typeof keys==='object'&&Object.keys(keys).some(key=>!owned(key)))throw bad();
 const envelope=backupEnvelope.safeParse(data);
 if(!envelope.success)throw bad();
 const entries:Record<string,string>=Object.create(null);
 for(const [key,raw] of Object.entries(envelope.data.entries)){
  entries[key]=clean(key,raw);
 }
 return {schema:1,entries};
}
export function readDeviceBackup(storage:Pick<DeviceStorage,'length'|'key'|'getItem'>):DeviceBackup{
 const entries:Record<string,string>=Object.create(null);
 for(let i=0;i<storage.length;i++){
  const key=storage.key(i);
  if(!key||!owned(key))continue;
  const raw=storage.getItem(key);
  if(raw!==null)entries[key]=clean(key,raw);
 }
 const backup:DeviceBackup={schema:1,entries};
 encodeDeviceBackup(backup);
 return backup;
}
export function restoreDeviceBackup(storage:DeviceStorage,backup:DeviceBackup){
 // Validate everything before touching local data, and undo completed writes if one fails.
 const safe=parseDeviceBackup(encodeDeviceBackup(backup));
 for(const key of Object.keys(safe.entries)){
  const raw=storage.getItem(key);
  if(raw!==null)clean(key,raw);
 }
 const old=new Map<string,string|null>();
 try{
  for(const [key,value] of Object.entries(safe.entries)){
   const before=storage.getItem(key);
   if(before!==value){storage.setItem(key,value);old.set(key,before);}
  }
 }catch{
  let rollbackFailed=false;
  for(const [key,before] of [...old].reverse())try{
   if(before===null)storage.removeItem(key);else storage.setItem(key,before);
  }catch{rollbackFailed=true;}
  throw Error(rollbackFailed?'Restoring on this device was interrupted. Keep the cloud copy and use your downloaded device copy before trying again.':'Could not restore the backup on this device. Local changes were rolled back.');
 }
}

// One-click account sync appends missing plans only. The cloud copy may
// contain unrelated data from another device; keep it and existing trip IDs.
export function appendMissingTripsToBackup(storage:Pick<DeviceStorage,'getItem'>,source:string|null){
 // Check the shape and size, but retain the original stored strings. A
 // normalizer must not rewrite another device's legacy data during a trip sync.
 if(source!==null)parseDeviceBackup(source);
 const backup:DeviceBackup=source===null?{schema:1,entries:Object.create(null)}:JSON.parse(source);
 const raw=storage.getItem(itineraryKey);
 const outgoing:PortableItinerary[]=JSON.parse(raw===null?'[]':clean(itineraryKey,raw));
 const existing:PortableItinerary[]=JSON.parse(backup.entries[itineraryKey]??'[]');
 const ids=new Set(existing.map(plan=>plan.id));
 const additions=outgoing.filter(plan=>!ids.has(plan.id));
 if(!additions.length)return {count:0,payload:null};
 if(existing.length+additions.length>DEVICE_TRIP_LIMIT)throw Error('Not enough room for all missing trips in your account. No trips were changed.');
 backup.entries[itineraryKey]=JSON.stringify([...existing,...additions]);
 return {count:additions.length,payload:encodeDeviceBackup(backup)};
}

// This path copies only missing itinerary IDs. Existing plans, even edited
// versions of the same ID, and every other local storage entry stay untouched.
export function copyMissingBackupTrips(storage:Pick<DeviceStorage,'getItem'|'setItem'>,payload:string){
 const safe=parseDeviceBackup(payload);
 const incoming=JSON.parse(safe.entries[itineraryKey]??'[]') as {id:string}[];
 const raw=storage.getItem(itineraryKey);
 const existing:unknown=raw===null?[]:JSON.parse(raw);
 if(!Array.isArray(existing))throw bad();
 const existingIds=new Set(existing.map(row=>row?.id));
 const missing=incoming.filter(row=>!existingIds.has(row.id));
 if(!missing.length)return 0;
 if(existing.length+missing.length>DEVICE_TRIP_LIMIT)throw Error('Not enough room for all missing trips on this device. No trips were changed.');
 storage.setItem(itineraryKey,JSON.stringify([...existing,...missing]));
 if(typeof window!=='undefined')window.dispatchEvent(new Event(itinerariesChanged));
 return missing.length;
}

type RowChange={action:'Add'|'Replace'|'Remove from this device';label:string;id:string};
type ChangeRow={label:string;added:number;changed:number;notInBackup:number;changes:RowChange[]};
type Identified={id:string;name?:string;destination?:string};
function compareRows(label:string,local:Identified[],incoming:Identified[]):ChangeRow{
 const before=new Map(local.map(row=>[row.id,row]));
 const after=new Map(incoming.map(row=>[row.id,row]));
 const name=(row:Identified)=>row.name||row.destination||'Untitled record';
 const add=incoming.filter(row=>!before.has(row.id));
 const changed=incoming.filter(row=>before.has(row.id)&&JSON.stringify(before.get(row.id))!==JSON.stringify(row));
 const gone=local.filter(row=>!after.has(row.id));
 return {label,added:add.length,changed:changed.length,notInBackup:gone.length,
  changes:[...add.map(row=>({action:'Add' as const,label:name(row),id:row.id})),
   ...changed.map(row=>({action:'Replace' as const,label:name(before.get(row.id)!)===name(row)?name(row):name(before.get(row.id)!)+' → '+name(row),id:row.id})),
   ...gone.map(row=>({action:'Remove from this device' as const,label:name(row),id:row.id}))]};
}
// Review and apply itinerary plans only; never replace other device data.
export function reviewBackupTripUpdates(storage:Pick<DeviceStorage,'getItem'>,source:string){
 const backup=parseDeviceBackup(source);
 const raw=storage.getItem(itineraryKey);
 const local:PortableItinerary[]=JSON.parse(raw===null?'[]':clean(itineraryKey,raw));
 const incoming:PortableItinerary[]=JSON.parse(backup.entries[itineraryKey]??'[]');
 const row=compareRows('Trips',local,incoming);
 const planSummary=(plan:PortableItinerary)=>{
  const stops=plan.days.flatMap(day=>day.items.map(item=>({id:item.id,text:['Day '+day.day,item.time,item.title,item.place?.name].filter(Boolean).join(' · ')})));
  return {stops,overview:[plan.destination,plan.startDate,plan.transport,plan.accommodation,plan.budgetIntent??(plan.currency+' '+plan.budget)].filter(Boolean).join(' · ')};
 };
 const changes=row.changes.filter(item=>item.action!=='Remove from this device').map(item=>{
  if(item.action!=='Replace')return item;
  const before=planSummary(local.find(plan=>plan.id===item.id)!);
  const after=planSummary(incoming.find(plan=>plan.id===item.id)!);
  return {...item,difference:{currentCount:before.stops.length,backupCount:after.stops.length,
   before:before.stops.filter(stop=>!after.stops.some(other=>other.id===stop.id&&other.text===stop.text)).map(stop=>stop.text),
   after:after.stops.filter(stop=>!before.stops.some(other=>other.id===stop.id&&other.text===stop.text)).map(stop=>stop.text),
   ...(before.overview!==after.overview?{currentDetails:before.overview,backupDetails:after.overview}:{})}};
 });
 return {added:row.added,changed:row.changed,changes,incomingCount:incoming.length,localOnlyCount:row.notInBackup,
  fits:local.length+row.added<=DEVICE_TRIP_LIMIT,snapshot:JSON.stringify([source,raw])};
}
export function applyBackupTripUpdates(storage:Pick<DeviceStorage,'getItem'|'setItem'>,source:string,snapshot:string){
 const review=reviewBackupTripUpdates(storage,source);
 if(review.snapshot!==snapshot)throw Error('A copy changed since this review. Nothing was changed.');
 if(!review.fits)throw Error('Not enough room for all new trips on this device. No trips were changed.');
 if(!review.changes.length)return 0;
 const existing=JSON.parse(storage.getItem(itineraryKey)??'[]') as (Identified&{conversation?:unknown})[];
 const incoming=JSON.parse(parseDeviceBackup(source).entries[itineraryKey]??'[]') as Identified[];
 const changes=new Map(incoming.filter(t=>review.changes.some(c=>c.id===t.id)).map(t=>[t.id,t]));
 const next=existing.map(row=>{
  const replacement=changes.get(row.id);
  if(!replacement)return row;
  changes.delete(row.id);
  return {...replacement,...(Object.prototype.hasOwnProperty.call(row,'conversation')?{conversation:row.conversation}:{})};
 });
 storage.setItem(itineraryKey,JSON.stringify([...next,...changes.values()]));
 if(typeof window!=='undefined')window.dispatchEvent(new Event(itinerariesChanged));
 return review.changes.length;
}
export function reviewDeviceReplacement(storage:Pick<DeviceStorage,'getItem'>,source:string){
 const backup=parseDeviceBackup(source);
 const rows:ChangeRow[]=[],otherChanges:string[]=[],snapshots:[string,string|null][]=[];
 for(const [key,value] of Object.entries(backup.entries)){
  const raw=storage.getItem(key);
  snapshots.push([key,raw]);
  if(raw===value)continue;
  if(key===itineraryKey){
   rows.push(compareRows('Trips',raw===null?[]:JSON.parse(clean(key,raw)),JSON.parse(value)));
  }else if(key===STORAGE){
   const before=sanitizeTrip(raw===null?null:JSON.parse(clean(key,raw))),after=sanitizeTrip(JSON.parse(value));
   rows.push(compareRows('Favorites',before.saved,after.saved),compareRows('Expenses',before.expenses,after.expenses));
   if(JSON.stringify(before.days)!==JSON.stringify(after.days))otherChanges.push('Saved day assignments');
   if(before.currency!==after.currency||before.currencyManual!==after.currencyManual)otherChanges.push('Currency preference');
   if(before.budget!==after.budget||JSON.stringify(before.budgets)!==JSON.stringify(after.budgets))otherChanges.push('Spending limits');
  }else if(raw===null||clean(key,raw)!==value){
   const id=key.slice(lifecycleKeyPrefix.length);
   // Use names only from local/validated travel copies; never send them to logs.
   const copies=JSON.parse(backup.entries[itineraryKey]??'[]') as Identified[];
   const plan=copies.find(p=>p.id===id);
   otherChanges.push(id===unlinkedNotesId?'Notes without a linked trip':'Trip progress, visits and notes'+(plan?.name?' for '+plan.name:''));
  }
 }
 return {rows:rows.filter(r=>r.changes.length),otherEntries:otherChanges.length,otherChanges,
  // Kept only in memory so a write cannot proceed after a different tab edits the reviewed records.
  snapshot:JSON.stringify([source,snapshots])};
}
