import * as z from 'zod/mini';
import {DEVICE_TRIP_LIMIT,itinerariesChanged,itineraryKey,validateEditableItinerary} from './pipItinerary.mjs';
import type {PortableItinerary} from './pipItinerary.mjs';
import {activeJourneyLimitMessage,assertActiveJourneyTransition,journeyStorageWithChanges} from './journeyCapacity.ts';
import {STORAGE,sanitizeTrip,parseStoredTrip} from './tripPlan.mjs';
import {checkedTripLifecycle,lifecycleKeyPrefix,unlinkedNotesId} from './tripLifecycle.mjs';
import {decodeTripStays,encodeTripStays,parseTripStaysKey,tripStaysChanged,tripStaysStorageKey} from './stayStorage.ts';
import {readRememberedTripCity,isSavedTripCity} from './itineraryDestination.ts';
const MAX_BYTES=700_000;
type Owner=string|null;
const portableStay=(key:string)=>{const parsed=parseTripStaysKey(key);return parsed?.ownerId===null?parsed:null;};
const stayKey=(id:string,owner:Owner=null)=>tripStaysStorageKey(id,owner)!;
function scopedKey(key:string,owner:Owner){const stay=portableStay(key);return stay?stayKey(stay.tripId,owner):key;}
function canonicalStay(key:string,raw:string){
 const stay=portableStay(key);if(!stay)throw bad();
 const decoded=decodeTripStays(raw,stay.tripId);
 if(!decoded.ok)throw bad();
 return encodeTripStays(stay.tripId,decoded.stays,decoded.dayChoices);
}

type DeviceStorage=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>;
export type DeviceBackup={schema:1;entries:Record<string,string>};
function owned(key:string){
 return Boolean(portableStay(key))||key===STORAGE||key===itineraryKey||(key.startsWith(lifecycleKeyPrefix)&&/^[A-Za-z0-9_:%-]{1,150}$/.test(key.slice(lifecycleKeyPrefix.length)));
}
const backupEnvelope=z.strictObject({schema:z.literal(1),entries:z.record(z.string().check(z.refine(owned)),z.string())});
const bad=()=>Error('A saved record could not be read. Nothing was changed.');
function clean(key:string,raw:string):string{
 if(portableStay(key))return canonicalStay(key,raw);
 let v;try{v=JSON.parse(raw);}catch{throw bad();}
 if(key===itineraryKey){
  if(!Array.isArray(v)||v.length>DEVICE_TRIP_LIMIT)throw bad();
  const ids=new Set<string>();
  return JSON.stringify(v.map(row=>{
   if(!row||typeof row.id!=='string'||!/^[A-Za-z0-9:_-]{1,160}$/.test(row.id)||row.id==='preview'||ids.has(row.id))throw bad();
   ids.add(row.id);
   const {conversation: _private,...plan}=validateEditableItinerary({...row,conversation:[]});
   return {...plan,id:row.id,...(typeof row.createdAt==='string'?{createdAt:row.createdAt}:{})};
  }));
 }
 if(!v||typeof v!=='object'||Array.isArray(v))throw bad();
 if(key===STORAGE)try{return JSON.stringify(parseStoredTrip(raw).trip);}catch{throw bad();}
 if(key.startsWith(lifecycleKeyPrefix))try{return JSON.stringify(checkedTripLifecycle(v));}catch{throw bad();}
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
 // Stay records must be tied to plans in this same backup, not arbitrary IDs.
 const ids=new Set<string>((JSON.parse(entries[itineraryKey]??'[]') as {id:string}[]).map(t=>t.id));
 if(Object.keys(entries).some(k=>{const stay=portableStay(k);return stay&&!ids.has(stay.tripId);}))throw bad();
 return {schema:1,entries};
}
export function readDeviceBackup(storage:Pick<DeviceStorage,'length'|'key'|'getItem'>,ownerId:Owner=null,includeStays=true):DeviceBackup{
 const entries:Record<string,string>=Object.create(null);
 for(let i=0;i<storage.length;i++){
  const key=storage.key(i);
  if(!key)continue;
  const stay=parseTripStaysKey(key);
  if(stay){
   if(!includeStays||stay.ownerId!==ownerId)continue;
   const plans=entries[itineraryKey]??(storage.getItem(itineraryKey)===null?'[]':clean(itineraryKey,storage.getItem(itineraryKey)!));
   if(!(JSON.parse(plans) as {id:string}[]).some(t=>t.id===stay.tripId))continue;
   const raw=storage.getItem(key),portable=stayKey(stay.tripId);
   if(raw!==null)entries[portable]=clean(portable,raw);
   continue;
  }
  if(!owned(key))continue;
  const raw=storage.getItem(key);
  if(raw!==null){
   entries[key]=clean(key,raw);
   if(key===itineraryKey)entries[key]=JSON.stringify(JSON.parse(entries[key]).map((plan:PortableItinerary)=>{
    if(plan.destinationCity)return plan;
    const city=readRememberedTripCity(plan.id,plan.destination,storage);
    return city&&isSavedTripCity(plan.destination,city)?{...plan,destinationCity:city}:plan;
   }));
  }
 }
 const backup:DeviceBackup={schema:1,entries};
 encodeDeviceBackup(backup);
 return backup;
}
function backupTargets(storage:Pick<DeviceStorage,'getItem'>,safe:DeviceBackup,ownerId:Owner):Map<string,string|null>{
 const result=new Map<string,string|null>(Object.entries(safe.entries).map(([key,value])=>[scopedKey(key,ownerId),value]));
 if(safe.entries[itineraryKey]){
  const next=new Set((JSON.parse(safe.entries[itineraryKey]) as {id:string}[]).map(t=>t.id));
  const before=JSON.parse(clean(itineraryKey,storage.getItem(itineraryKey)??'[]')) as {id:string}[];
  for(const trip of before)if(!next.has(trip.id)){
   const key=stayKey(trip.id,ownerId);
   if(storage.getItem(key)!==null)result.set(key,null);
  }
 }
 return result;
}
function atomicEntries(storage:Pick<DeviceStorage,'getItem'|'setItem'|'removeItem'>,values:Map<string,string|null>){
 const old=new Map<string,string|null>();
 try{
  for(const [key,value] of values){
   const before=storage.getItem(key);
   if(before!==value){if(value===null)storage.removeItem(key);else storage.setItem(key,value);old.set(key,before);}
  }
 }catch{
  let rollbackFailed=false;
  for(const [key,before] of [...old].reverse())try{
   if(before===null)storage.removeItem(key);else storage.setItem(key,before);
  }catch{rollbackFailed=true;}
  throw Error(rollbackFailed?'Restoring on this device was interrupted. Keep the cloud copy and use your downloaded device copy before trying again.':'Could not restore the backup on this device. Local changes were rolled back.');
 }
}
export function restoreDeviceBackup(storage:DeviceStorage,backup:DeviceBackup,ownerId:Owner=null){
 const safe=parseDeviceBackup(encodeDeviceBackup(backup));
 const targets=backupTargets(storage,safe,ownerId);
 for(const key of targets.keys()){
  const raw=storage.getItem(key),stay=parseTripStaysKey(key);
  if(raw!==null)clean(stay?stayKey(stay.tripId):key,raw);
 }
 assertActiveJourneyTransition(storage,journeyStorageWithChanges(storage,targets));
 atomicEntries(storage,targets);
}

// One-click account sync appends missing plans only. The cloud copy may
// contain unrelated data from another device; keep it and existing trip IDs.
export function appendMissingTripsToBackup(storage:Pick<DeviceStorage,'getItem'>,source:string|null,ownerId:Owner=null,includeStays=true){
 // Check the shape and size, but retain the original stored strings. A
 // normalizer must not rewrite another device's legacy data during a trip sync.
 if(source!==null)parseDeviceBackup(source);
 const backup:DeviceBackup=source===null?{schema:1,entries:Object.create(null)}:JSON.parse(source);
 const previous={...backup.entries};
 const raw=storage.getItem(itineraryKey);
 const outgoing:PortableItinerary[]=JSON.parse(raw===null?'[]':clean(itineraryKey,raw));
 const existing:PortableItinerary[]=JSON.parse(backup.entries[itineraryKey]??'[]');
 const ids=new Set(existing.map(plan=>plan.id));
 const additions=outgoing.filter(plan=>!ids.has(plan.id));
 if(!additions.length)return {count:0,payload:null};
 if(existing.length+additions.length>DEVICE_TRIP_LIMIT)throw Error('Not enough room for all missing trips in your account. No trips were changed.');
 backup.entries[itineraryKey]=JSON.stringify([...existing,...additions]);
 for(const trip of includeStays?additions:[]){
  const raw=storage.getItem(stayKey(trip.id,ownerId));
  if(raw!==null)backup.entries[stayKey(trip.id)]=canonicalStay(stayKey(trip.id),raw);
 }
 assertActiveJourneyTransition({getItem:key=>previous[key]??null},{getItem:key=>backup.entries[key]??null});
 return {count:additions.length,payload:encodeDeviceBackup(backup)};
}

// This path copies only missing itinerary IDs. Existing plans, even edited
// versions of the same ID, and every other local storage entry stay untouched.
export function copyMissingBackupTrips(storage:Pick<DeviceStorage,'getItem'|'setItem'|'removeItem'>,payload:string,ownerId:Owner=null){
 const safe=parseDeviceBackup(payload);
 const incoming=JSON.parse(safe.entries[itineraryKey]??'[]') as {id:string}[];
 const raw=storage.getItem(itineraryKey);
 const existing:unknown=raw===null?[]:JSON.parse(raw);
 if(!Array.isArray(existing))throw bad();
 const existingIds=new Set(existing.map(row=>row?.id));
 const missing=incoming.filter(row=>!existingIds.has(row.id));
 if(!missing.length)return 0;
 if(existing.length+missing.length>DEVICE_TRIP_LIMIT)throw Error('Not enough room for all missing trips on this device. No trips were changed.');
 const writes=new Map<string,string|null>([[itineraryKey,JSON.stringify([...existing,...missing])]]);
 for(const row of missing){
  const local=stayKey(row.id,ownerId),incoming=safe.entries[stayKey(row.id)];
  // An orphan lodging record for this ID must not be silently reattached
  // to a restored trip (including older files that have no stay field).
  if(storage.getItem(local)!==null)throw Error('A saved record could not be read. Nothing was changed.');
  if(incoming!==undefined)writes.set(local,incoming);
 }
 assertActiveJourneyTransition(storage,journeyStorageWithChanges(storage,writes));
 atomicEntries(storage,writes);
 if(typeof window!=='undefined'){window.dispatchEvent(new Event(itinerariesChanged));window.dispatchEvent(new Event(tripStaysChanged));}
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
export function reviewBackupTripUpdates(storage:Pick<DeviceStorage,'getItem'>,source:string,ownerId:Owner=null){
 const backup=parseDeviceBackup(source);
 const raw=storage.getItem(itineraryKey);
 const local:PortableItinerary[]=JSON.parse(raw===null?'[]':clean(itineraryKey,raw));
 const incoming:PortableItinerary[]=JSON.parse(backup.entries[itineraryKey]??'[]');
 const withStay=(plans:PortableItinerary[],isIncoming:boolean)=>plans.map(plan=>{
  const incomingRaw=backup.entries[stayKey(plan.id)];
  // Older backups do not represent removal of a stay.
  if(incomingRaw===undefined)return plan;
  const raw=isIncoming?incomingRaw:storage.getItem(stayKey(plan.id,ownerId));
  return {...plan,stayReview:raw===null?null:canonicalStay(stayKey(plan.id),raw)};
 });
 const beforePlans=withStay(local,false),afterPlans=withStay(incoming,true);
 const row=compareRows('Trips',beforePlans,afterPlans);
 const staySnapshots=incoming.map(plan=>[plan.id,storage.getItem(stayKey(plan.id,ownerId))]);
 const planSummary=(plan:PortableItinerary)=>{
  const stops=plan.days.flatMap(day=>day.items.map(item=>({id:item.id,text:['Day '+day.day,item.time,item.title,item.place?.name].filter(Boolean).join(' · ')})));
  return {stops,overview:[plan.destination,plan.startDate,plan.transport,plan.accommodation,plan.budgetIntent??(plan.currency+' '+plan.budget)].filter(Boolean).join(' · ')};
 };
 const changes=row.changes.filter(item=>item.action!=='Remove from this device').map(item=>{
  if(item.action!=='Replace')return item;
  const before=planSummary(local.find(plan=>plan.id===item.id)!);
  const after=planSummary(incoming.find(plan=>plan.id===item.id)!);
  const incomingRaw=backup.entries[stayKey(item.id)],localRaw=storage.getItem(stayKey(item.id,ownerId));
  const stayDiff=incomingRaw!==undefined&&incomingRaw!==(localRaw===null?null:canonicalStay(stayKey(item.id),localRaw));
  if(stayDiff){
   const summary=(raw:string|null)=>{const parsed=raw===null?null:decodeTripStays(raw,item.id);return parsed?.ok?parsed.stays.length+' lodging record(s), '+Object.keys(parsed.dayChoices).length+' custom day route(s)':'No lodging records';};
   before.overview+=(before.overview?' · ':'')+summary(localRaw);after.overview+=(after.overview?' · ':'')+summary(incomingRaw);
  }
  return {...item,difference:{currentCount:before.stops.length,backupCount:after.stops.length,
   before:before.stops.filter(stop=>!after.stops.some(other=>other.id===stop.id&&other.text===stop.text)).map(stop=>stop.text),
   after:after.stops.filter(stop=>!before.stops.some(other=>other.id===stop.id&&other.text===stop.text)).map(stop=>stop.text),
   ...(before.overview!==after.overview?{currentDetails:before.overview,backupDetails:after.overview}:{})}};
 });
 const incomingById=new Map(incoming.map(plan=>[plan.id,plan]));
 const localIds=new Set(local.map(plan=>plan.id));
 const next=[...local.map(plan=>incomingById.get(plan.id)??plan),...incoming.filter(plan=>!localIds.has(plan.id))];
 let capacityError='';
 try{assertActiveJourneyTransition(storage,journeyStorageWithChanges(storage,new Map([[itineraryKey,JSON.stringify(next)]])));}catch{capacityError=activeJourneyLimitMessage()+' Your existing trips are unchanged.';}
 return {added:row.added,changed:row.changed,changes,incomingCount:incoming.length,localOnlyCount:row.notInBackup,
  fits:local.length+row.added<=DEVICE_TRIP_LIMIT&&!capacityError,capacityError,snapshot:JSON.stringify([source,raw,staySnapshots])};
}
export function applyBackupTripUpdates(storage:Pick<DeviceStorage,'getItem'|'setItem'|'removeItem'>,source:string,snapshot:string,ownerId:Owner=null){
 const review=reviewBackupTripUpdates(storage,source,ownerId);
 if(review.snapshot!==snapshot)throw Error('A copy changed since this review. Nothing was changed.');
 if(!review.fits)throw Error(review.capacityError||'Not enough room for all new trips on this device. No trips were changed.');
 if(!review.changes.length)return 0;
 const existing=JSON.parse(storage.getItem(itineraryKey)??'[]') as (Identified&{conversation?:unknown})[];
 const safe=parseDeviceBackup(source);
 const incoming=JSON.parse(safe.entries[itineraryKey]??'[]') as Identified[];
 const changes=new Map(incoming.filter(t=>review.changes.some(c=>c.id===t.id)).map(t=>[t.id,t]));
 const next=existing.map(row=>{
  const replacement=changes.get(row.id);
  if(!replacement)return row;
  changes.delete(row.id);
  return {...replacement,...(Object.prototype.hasOwnProperty.call(row,'conversation')?{conversation:row.conversation}:{})};
 });
 const writes=new Map<string,string|null>([[itineraryKey,JSON.stringify([...next,...changes.values()])]]);
 for(const change of review.changes){
  const key=stayKey(change.id,ownerId),raw=safe.entries[stayKey(change.id)];
  if(change.action==='Add'&&storage.getItem(key)!==null)throw Error('A saved record could not be read. Nothing was changed.');
  if(raw!==undefined)writes.set(key,raw);
 }
 assertActiveJourneyTransition(storage,journeyStorageWithChanges(storage,writes));
 atomicEntries(storage,writes);
 if(typeof window!=='undefined'){window.dispatchEvent(new Event(itinerariesChanged));window.dispatchEvent(new Event(tripStaysChanged));}
 return review.changes.length;
}
export function reviewDeviceReplacement(storage:Pick<DeviceStorage,'getItem'>,source:string,ownerId:Owner=null){
 const backup=parseDeviceBackup(source);
 const rows:ChangeRow[]=[],otherChanges:string[]=[],snapshots:[string,string|null][]=[];
 let requiresBackup=false;
 for(const [key,value] of backupTargets(storage,backup,ownerId)){
  const stay=parseTripStaysKey(key);
  const raw=storage.getItem(key);
  snapshots.push([key,raw]);
  if(raw===value)continue;
  if(raw!==null)requiresBackup=true;
  if(stay){
   if(raw!==null)canonicalStay(stayKey(stay.tripId),raw);
   otherChanges.push(value===null?'Accommodation for a removed trip would be removed':raw===null?'Add accommodation and day-route choices':'Replace accommodation or day-route choices');
  }else if(key===itineraryKey&&value!==null){
   rows.push(compareRows('Trips',raw===null?[]:JSON.parse(clean(key,raw)),JSON.parse(value)));
  }else if(key===STORAGE&&value!==null){
   const before=sanitizeTrip(raw===null?null:JSON.parse(clean(key,raw))),after=sanitizeTrip(JSON.parse(value));
   rows.push(compareRows('Favorites',before.saved,after.saved),compareRows('Expenses',before.expenses,after.expenses));
   if(JSON.stringify(before.days)!==JSON.stringify(after.days))otherChanges.push('Saved day assignments');
   if(before.currency!==after.currency||before.currencyManual!==after.currencyManual)otherChanges.push('Currency preference');
   if(before.budget!==after.budget||JSON.stringify(before.budgets)!==JSON.stringify(after.budgets))otherChanges.push('Spending limits');
  }else if(value!==null&&(raw===null||clean(key,raw)!==value)){
   const id=key.slice(lifecycleKeyPrefix.length);
   // Use names only from local/validated travel copies; never send them to logs.
   const copies=JSON.parse(backup.entries[itineraryKey]??'[]') as Identified[];
   const plan=copies.find(p=>p.id===id);
   otherChanges.push(id===unlinkedNotesId?'Notes without a linked trip':'Trip progress, visits and notes'+(plan?.name?' for '+plan.name:''));
  }
 }
 let capacityError='';
 try{assertActiveJourneyTransition(storage,journeyStorageWithChanges(storage,backupTargets(storage,backup,ownerId)));}catch{capacityError=activeJourneyLimitMessage()+' Your existing trips are unchanged.';}
 return {rows:rows.filter(r=>r.changes.length),otherEntries:otherChanges.length,otherChanges,requiresBackup,capacityError,
  // Kept only in memory so a write cannot proceed after a different tab edits the reviewed records.
  snapshot:JSON.stringify([source,snapshots])};
}
