import {itineraryKey,validateEditableItinerary} from './pipItinerary.mjs';
import {STORAGE,sanitizeTrip} from './tripPlan.mjs';
import {lifecycleKeyPrefix,normalizeTripLifecycle} from './tripLifecycle.mjs';
import {CITY_STORAGE} from './cityPreferences.mjs';
import {EVENT_STORAGE} from './eventCities.mjs';

const SETTINGS=['wander.tracker-currency-by-day.v1','wanderwhiz.pip.v2','wanderwhiz.pip.greetings',CITY_STORAGE,EVENT_STORAGE];
const KEY_PREFIXES=[lifecycleKeyPrefix,'wander.trip.explore-day.v1.'];
const MAX_BYTES=700_000;
type DeviceStorage=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>;
export type DeviceBackup={schema:1;entries:Record<string,string>};
function owned(key:string){
 return key===STORAGE||key===itineraryKey||SETTINGS.includes(key)||KEY_PREFIXES.some(prefix=>key.startsWith(prefix)&&/^[A-Za-z0-9_:%-]{1,150}$/.test(key.slice(prefix.length)));
}
const bad=()=>Error('A saved record could not be read. Nothing was changed.');
function clean(key:string,raw:string):string{
 if(key==='wanderwhiz.pip.greetings')return raw==='off'?'off':'on';
 if(key.startsWith('wander.trip.explore-day.v1.')){if(!/^[A-Za-z0-9_:-]{1,100}$/.test(raw))throw bad();return raw;}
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
 if(key===STORAGE)return JSON.stringify(sanitizeTrip(v));
 if(key.startsWith(lifecycleKeyPrefix))return JSON.stringify(normalizeTripLifecycle(v));
 return JSON.stringify(v);
}
export function encodeDeviceBackup(backup:DeviceBackup){
 const payload=JSON.stringify(backup);
 if(new TextEncoder().encode(payload).length>MAX_BYTES)throw Error('This backup is too large to save in one cloud copy. Your device data is unchanged.');
 return payload;
}
export function parseDeviceBackup(payload:string):DeviceBackup{
 if(typeof payload!=='string'||new TextEncoder().encode(payload).length>MAX_BYTES)throw bad();
 let data;try{data=JSON.parse(payload);}catch{throw bad();}
 if(data?.schema!==1||!data.entries||typeof data.entries!=='object'||Array.isArray(data.entries))throw bad();
 const entries:Record<string,string>=Object.create(null);
 for(const [key,raw] of Object.entries(data.entries)){
  if(!owned(key)||typeof raw!=='string')throw bad();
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
