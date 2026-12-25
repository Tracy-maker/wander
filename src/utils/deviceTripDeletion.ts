import {itineraryKey,itinerariesChanged} from './pipItinerary.mjs';
import {tripStaysStorageKey,tripStaysChanged} from './stayStorage.ts';
import {lifecycleKey,lifecycleEvent} from './tripLifecycle.mjs';

type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
type Snapshot={trip:string;stay:string|null;progress:string|null};
const matching=(row:unknown,id:string)=>row!==null&&typeof row==='object'&&'id' in row&&row.id===id;

/** Only an unambiguous raw trip can authorize removal of its linked records.
 * Unrelated damaged legacy rows are left intact rather than normalized away.
 */
export function snapshotTripDeletion(storage:Store,id:string,ownerId:string|null):Snapshot{
 const key=tripStaysStorageKey(id,ownerId);
 if(!key)throw Error('Could not delete this trip.');
 const raw=storage.getItem(itineraryKey);
 let rows:unknown;
 try{rows=JSON.parse(raw??'[]');}catch{throw Error('Could not read saved trips. Nothing was deleted.');}
 if(!Array.isArray(rows))throw Error('Could not read saved trips. Nothing was deleted.');
 const matches=rows.filter(row=>matching(row,id));
 if(matches.length>1)throw Error('This device has multiple saved records with the same trip ID. Nothing was deleted. Keep a device copy and review the records before trying again.');
 if(matches.length===0||raw===null)throw Error('This trip has already changed. Nothing was deleted.');
 return {trip:raw,stay:storage.getItem(key),progress:storage.getItem(lifecycleKey(id))};
}

/** Delete one local trip, scoped lodging and lifecycle together, rolling
 * back completed writes on failure. Never touch the ledger, backups, cloud,
 * or any other account's lodging. The caller holds the workspace lock.
 * Browser storage is not a transactional database: an unrecoverable
 * storage failure or an uncooperative writer is reported explicitly.
 */
export function deleteTripWithStays(storage:Store,id:string,ownerId:string|null,reviewed?:Snapshot){
 const stayKey=tripStaysStorageKey(id,ownerId);
 if(!stayKey)throw Error('Could not delete this trip.');
 const progressKey=lifecycleKey(id),before=snapshotTripDeletion(storage,id,ownerId);
 if(reviewed&&(before.trip!==reviewed.trip||before.stay!==reviewed.stay||before.progress!==reviewed.progress))
  throw Error('This trip or its linked records changed after review. Nothing was deleted.');
 const next=JSON.stringify((JSON.parse(before.trip) as unknown[]).filter(row=>!matching(row,id)));
 const expected=new Map([[itineraryKey,before.trip],[stayKey,before.stay],[progressKey,before.progress]]);
 const applied:{key:string;old:string|null;value:string|null}[]=[];
 const check=()=>{for(const [key,value] of expected)if(storage.getItem(key)!==value)throw Error('A copy changed.');};
 function write(key:string,value:string|null){
  check();
  const old=expected.get(key)!;
  if(old===value)return;
  if(value===null)storage.removeItem(key);else storage.setItem(key,value);
  applied.push({key,old,value});expected.set(key,value);
 }
 try{
  write(stayKey,null);write(progressKey,null);write(itineraryKey,next);check();
 }catch{
  let restored=true;
  for(const {key,old,value} of applied.reverse()){
   try{
    // Do not overwrite a newer value from another writer.
    if(storage.getItem(key)!==value){restored=false;continue;}
    if(old===null)storage.removeItem(key);else storage.setItem(key,old);
   }catch{restored=false;}
  }
  if(!restored)throw Error('Could not safely finish deleting this trip or restore every record. Do not retry until the device records have been reviewed.');
  throw Error('Could not delete this trip. The trip, accommodation and progress were kept.');
 }
 if(typeof window!=='undefined'){
  window.dispatchEvent(new Event(itinerariesChanged));
  window.dispatchEvent(new Event(tripStaysChanged));
  window.dispatchEvent(new Event(lifecycleEvent));
 }
}
