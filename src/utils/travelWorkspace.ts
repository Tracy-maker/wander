import {DEVICE_TRIP_LIMIT,itineraryKey} from './pipItinerary.mjs';
import {assertActiveJourneyTransition,journeyStorageWithChanges} from './journeyCapacity.ts';
import {CURRENCIES,emptyTrip,sanitizeTrip,STORAGE,validDay} from './tripPlan.mjs';
import {lifecycleKey,lifecycleKeyPrefix,unlinkedNotesId} from './tripLifecycle.mjs';
import {encodeDeviceBackup,parseDeviceBackup,readDeviceBackup} from './deviceBackup.mjs';
import type {DeviceBackup} from './deviceBackup.mjs';
import {decodeTripStays,encodeTripStays,parseTripStaysKey,tripStaysStorageKey} from './stayStorage.ts';

export const WORKSPACE_SCHEMA=1;
export const workspaceApplied='wander-workspace-applied';
export const deviceTravelDataChanged='wander-device-travel-data-changed';
export const MAX_WORKSPACE_ROWS=350;
export const workspaceKinds=['trip','favorite','expense','budget','day','progress','stay'] as const;
export type WorkspaceKind=(typeof workspaceKinds)[number];
export type WorkspaceRow={id:string;kind:WorkspaceKind;key:string;value:Record<string,unknown>};
export type WorkspaceConflict={id:string;kind:WorkspaceKind;key:string;related?:string[]};
const denied=()=>Error('The cloud workspace contains an unsupported record. Nothing was changed.');
const isMap=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const order=(a:WorkspaceRow,b:WorkspaceRow)=>a.id.localeCompare(b.id);
const rowId=(kind:WorkspaceKind,key:string)=>kind+'_'+encodeURIComponent(key);
function record(kind:WorkspaceKind,key:unknown,value:unknown):WorkspaceRow {
 if(typeof key!=='string'||!key||key.length>300||!isMap(value))throw denied();
 const id=rowId(kind,key);
 if(new TextEncoder().encode(id).length>1400)throw denied();
 return {id,kind,key,value};
}
const stable=(v:unknown):string=>Array.isArray(v)?'['+v.map(stable).join(',')+']':
 isMap(v)?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v)??'null';
export const equalRows=(a:WorkspaceRow|undefined,b:WorkspaceRow|undefined)=>a===b||!!a&&!!b&&stable(a)===stable(b);
export function sameWorkspace(a:WorkspaceRow[],b:WorkspaceRow[]){
 if(a.length!==b.length)return false;
 const right=[...b].sort(order);return [...a].sort(order).every((r,i)=>equalRows(r,right[i]));
}
const cap=(rows:WorkspaceRow[])=>{
 if(rows.filter(r=>r.kind!=='stay').length>MAX_WORKSPACE_ROWS||rows.filter(r=>r.kind==='stay').length>DEVICE_TRIP_LIMIT)throw Error('This device has too many records for one cloud workspace update. Your files are unchanged; use a device backup instead.');
 return rows;
};

export function workspaceFromBackup(backup:DeviceBackup) {
 const rows:WorkspaceRow[]=[],source=parseDeviceBackup(encodeDeviceBackup(backup)).entries;
 if(source[itineraryKey])for(const trip of JSON.parse(source[itineraryKey]))rows.push(record('trip',trip.id,trip));
 if(source[STORAGE]){
  const ledger=sanitizeTrip(JSON.parse(source[STORAGE]));
  for(const item of ledger.saved)rows.push(record('favorite',item.id,item));
  for(const item of ledger.expenses)rows.push(record('expense',item.id,item));
  for(const [currency,amount] of Object.entries(ledger.budgets))rows.push(record('budget',currency,{currency,amount}));
  for(const [day,ids] of Object.entries(ledger.days))rows.push(record('day',day,{day,ids}));
 }
 for(const [key,value] of Object.entries(source)){
  if(key.startsWith(lifecycleKeyPrefix))rows.push(record('progress',key,JSON.parse(value)));
  else {const stay=parseTripStaysKey(key);if(stay?.ownerId===null)rows.push(record('stay',stay.tripId,JSON.parse(value)));}
 }
 return cap(rows).sort(order);
}
export function readWorkspaceRows(value:unknown):WorkspaceRow[]{
 if(!Array.isArray(value))throw denied();
 const ids=new Set<string>();
 return cap(value.map(raw=>{
  if(!isMap(raw)||typeof raw.kind!=='string'||!workspaceKinds.includes(raw.kind as WorkspaceKind))throw denied();
  const row=record(raw.kind as WorkspaceKind,raw.key,raw.value);
  if(row.kind==='stay'){
   const decoded=decodeTripStays(JSON.stringify(row.value),row.key);
   if(!decoded.ok)throw denied();
   // A schema-1 accommodation can be read from an older private workspace.
   // Normalize it before comparison, rather than rejecting the otherwise-valid
   // legacy record when backupFromWorkspace validates its round trip.
   if(row.value.schema===1){
    const supported=(value:unknown,allowed:string[])=>isMap(value)&&Object.keys(value).every(key=>allowed.includes(key));
    if(!supported(row.value,['schema','kind','tripId','stays'])||
     !(row.value.stays as unknown[]).every(stay=>supported(stay,['id','name','checkIn','checkOut','point','estimate','address','checkInTime','checkOutTime','notes','paymentIds'])&&
      isMap(stay)&&(stay.point==null||supported(stay.point,['name','latitude','longitude','confirmation']))&&
      (stay.estimate==null||supported(stay.estimate,['kind','amountMinor','currency','basis']))))throw denied();
    row.value=JSON.parse(encodeTripStays(row.key,decoded.stays,decoded.dayChoices));
   }
  }
  if(raw.id!==row.id||ids.has(row.id))throw denied();
  ids.add(row.id);
  return row;
 })).sort(order);
}

export function backupFromWorkspace(rows:WorkspaceRow[],deviceLedger?:unknown):DeviceBackup {
 const safe=readWorkspaceRows(rows),local=sanitizeTrip(deviceLedger??emptyTrip()),state=emptyTrip(),trips:unknown[]=[];
 // A travel currency selected on a device is not an account-wide preference.
 state.currency=local.currency;
 if(local.currencyManual)state.currencyManual=true;
 const entries:Record<string,string>=Object.create(null);
 for(const row of safe){
  if(row.kind==='trip'){
   if(row.value.id!==row.key)throw denied();
   trips.push(row.value);
  }else if(row.kind==='favorite'){
   if(row.value.id!==row.key)throw denied();
   state.saved.push(row.value as unknown as typeof state.saved[number]);
  }else if(row.kind==='expense'){
   if(row.value.id!==row.key)throw denied();
   state.expenses.push(row.value as unknown as typeof state.expenses[number]);
  }else if(row.kind==='budget'){
   if(row.value.currency!==row.key||!CURRENCIES.includes(row.key)||typeof row.value.amount!=='number')throw denied();
   state.budgets[row.key]=row.value.amount;
  }else if(row.kind==='day'){
   if(row.value.day!==row.key||!validDay(row.key)||!Array.isArray(row.value.ids))throw denied();
   state.days[row.key]=row.value.ids;
  }else if(row.kind==='stay'){
   const key=tripStaysStorageKey(row.key);
   if(!key||row.value.tripId!==row.key)throw denied();
   entries[key]=JSON.stringify(row.value);
  }else{
   if(!row.key.startsWith(lifecycleKeyPrefix))throw denied();
   entries[row.key]=JSON.stringify(row.value);
  }
 }
 if(trips.length>DEVICE_TRIP_LIMIT||state.saved.length>200||state.expenses.length>500||Object.keys(state.days).length>180)throw denied();
 trips.sort((a,b)=>String((b as {createdAt?:string}).createdAt??'').localeCompare(String((a as {createdAt?:string}).createdAt??'')));
 entries[itineraryKey]=JSON.stringify(trips);
 entries[STORAGE]=JSON.stringify(state);
 let decoded:DeviceBackup;
 try{decoded=parseDeviceBackup(encodeDeviceBackup({schema:1,entries}));}catch{throw denied();}
 if(!sameWorkspace(safe,workspaceFromBackup(decoded)))throw denied();
 return decoded;
}

/** Check a proposed account-wide merge before any database transaction. */
export function assertWorkspaceJourneyCapacity(previous:WorkspaceRow[],next:WorkspaceRow[],now=new Date()){
 const before=backupFromWorkspace(previous).entries,after=backupFromWorkspace(next).entries;
 assertActiveJourneyTransition({getItem:key=>before[key]??null},{getItem:key=>after[key]??null},now);
}

/**
 * Three-way merge per business record. Unrelated edits combine automatically.
 * For diverging edits, changes and deletions to the same ID are not guessed.
 * A null base denotes first import: the absence of a record on one device
 * cannot mean deletion when that device has never seen the other copy.
 */
export function mergeTravelWorkspaces(base:WorkspaceRow[]|null,local:WorkspaceRow[],remote:WorkspaceRow[]){
 const from=(input:WorkspaceRow[])=>new Map(readWorkspaceRows(input).map(row=>[row.id,row]));
 const b=from(base??[]),l=from(local),r=from(remote);
 const ids=new Set([...b.keys(),...l.keys(),...r.keys()]);
 const rows:WorkspaceRow[]=[],conflicts:WorkspaceConflict[]=[];
 for(const id of ids){
  const before=b.get(id),mine=l.get(id),theirs=r.get(id);
  let chosen:WorkspaceRow|undefined;
  if(equalRows(mine,theirs))chosen=mine;
  else if(!base&&(!mine||!theirs))chosen=mine||theirs;
  else if(equalRows(mine,before))chosen=theirs;
  else if(equalRows(theirs,before))chosen=mine;
  else{const member=mine??theirs??before!;conflicts.push({id,kind:member.kind,key:member.key});continue;}
  if(chosen)rows.push(chosen);
 }
 // A trip, accommodation and its recorded progress form one dependency
 // for a deletion conflict. A newer visit/note must not survive as an orphan
 // when its trip disappears. Independent spending/date notes stay separate.
 if(base)for(const [id,beforeTrip] of b){
  if(beforeTrip.kind!=='trip'||l.has(id)===r.has(id))continue;
  const survivor=l.has(id)?l:r;
  const related=[rowId('stay',beforeTrip.key),...(beforeTrip.key===unlinkedNotesId?[]:[rowId('progress',lifecycleKey(beforeTrip.key))])]
   .filter(dependency=>b.has(dependency)||survivor.has(dependency));
  if(!related.length)continue;
  if(equalRows(survivor.get(id),beforeTrip)&&related.every(dependency=>equalRows(survivor.get(dependency),b.get(dependency))))continue;
  // Choosing a version of the trip also chooses the corresponding version
  // of every associated accommodation/progress record involved.
  const group=new Set([id,...related]);
  for(let i=rows.length-1;i>=0;i--)if(group.has(rows[i].id))rows.splice(i,1);
  for(let i=conflicts.length-1;i>=0;i--)if(group.has(conflicts[i].id))conflicts.splice(i,1);
  conflicts.push({id,kind:'trip',key:beforeTrip.key,related});
 }
 return {rows:cap(rows).sort(order),conflicts};
}

export function replaceTravelWorkspace(storage:Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>,rows:WorkspaceRow[],ownerId:string|null=null,includeStays=true,knownCloud?:WorkspaceRow[]){
 // Validate everything independently before any write or remove. Only keys from
 // the curated backup namespace can change, and rollback on storage failure.
 const before:Record<string,string|null>=Object.create(null);
 let ledger:unknown;
 try{ledger=JSON.parse(storage.getItem(STORAGE)??'null');}catch{throw denied();}
 const next=backupFromWorkspace(rows,ledger).entries;
 for(const key of Object.keys(next)){
  const stay=parseTripStaysKey(key);
  if(!stay)continue;
  const value=next[key];delete next[key];
  if(includeStays)next[tripStaysStorageKey(stay.tripId,ownerId)!]=value;
 }
 // A workspace transfer excludes Pip conversation by design. Applying a
 // synced record must not delete the conversation that is on this device.
 // Preserve untouched plans as stored, rather than rewriting their local shape
 // because another plan, favorite or expense was synced.
 const previousPlans=storage.getItem(itineraryKey);
 if(previousPlans!==null){
  const canonical=workspaceFromBackup(readDeviceBackup(storage,ownerId,includeStays));
  const localById=new Map(canonical.filter(row=>row.kind==='trip').map(row=>[row.key,row]));
  const rawPlans:unknown=JSON.parse(previousPlans);
  if(!Array.isArray(rawPlans))throw denied();
  const rawById=new Map(rawPlans.filter(isMap).map(plan=>[plan.id,plan]));
  const incoming=JSON.parse(next[itineraryKey]) as Record<string,unknown>[];
  next[itineraryKey]=JSON.stringify(incoming.map(plan=>{
   const id=plan.id as string,previous=rawById.get(id);
   if(!previous)return plan;
   if(equalRows(localById.get(id),record('trip',id,plan)))return previous;
   return Object.hasOwn(previous,'conversation')?{...plan,conversation:previous.conversation}:plan;
  }));
 }
 const allowedKeys=new Set(Object.keys(next));
 for(let i=0;i<storage.length;i++){
  const key=storage.key(i);
  if(key&&key.startsWith(lifecycleKeyPrefix)&&/^[A-Za-z0-9_:%-]{1,150}$/.test(key.slice(lifecycleKeyPrefix.length)))allowedKeys.add(key);
  const stay=key?parseTripStaysKey(key):null;
  if(stay&&includeStays&&stay.ownerId===ownerId&&
   (JSON.parse(previousPlans??'[]') as {id:string}[]).some(p=>p.id===stay.tripId))allowedKeys.add(key!);
 }
 // A cloud snapshot can contain legacy excess journeys already held by
 // the same account. Replicating those IDs is not creation; a new active
 // union still has to pass the account-wide check before its transaction.
 const known=knownCloud?backupFromWorkspace(knownCloud).entries:undefined;
 if(knownCloud)assertWorkspaceJourneyCapacity(knownCloud,rows);
 const changes=new Map([...allowedKeys].map(key=>[key,next[key]??null]));
 assertActiveJourneyTransition(storage,journeyStorageWithChanges(storage,changes),new Date(),known?{getItem:key=>known[key]??null}:undefined);
 try{
  for(const key of allowedKeys){
   const raw=storage.getItem(key),target=next[key]??null;
   if(raw===target)continue;
   if(target===null)storage.removeItem(key);else storage.setItem(key,target);
   before[key]=raw;
  }
 }catch{
  let rolledBack=true;
  for(const [key,raw] of Object.entries(before).reverse())try{
   if(raw===null)storage.removeItem(key);else storage.setItem(key,raw);
  }catch{rolledBack=false;}
  throw Error(rolledBack?'Could not apply the cloud workspace. Local changes were rolled back.':'Could not finish applying the cloud workspace. Keep any downloaded backup and do not clear browser data.');
 }
}
