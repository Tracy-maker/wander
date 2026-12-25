import {isAccountErasureMarker,travelWorkspaceDataKey,scopedTravelRecord} from './deviceWorkspaceScope.ts';
import {STORAGE} from './tripPlan.mjs';
import {itineraryKey} from './pipItinerary.mjs';
import {lifecycleKeyPrefix} from './tripLifecycle.mjs';
import {pipDraftPrefix} from './pipDraftReview.ts';
import {isTripStaysStorageKey} from './stayStorage.ts';

type TravelStorage=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>;
const dayPrefix='wander.trip.explore-day.v1.';
const mapCityPrefix='wander.trip.map-city.v1.';
const isKey=(key:string,prefix:string)=>key.startsWith(prefix)&&/^[A-Za-z0-9_:%-]{1,150}$/.test(key.slice(prefix.length));

export function clearDeviceTravel(local:TravelStorage,session:TravelStorage){
 const entries=(storage:TravelStorage,owns:(key:string)=>boolean)=>{
  const undo:{storage:TravelStorage;key:string;value:string}[]=[];
  for(let i=0;i<storage.length;i++){
   const key=storage.key(i);
   if(key===null||!owns(key))continue;
   const value=storage.getItem(key);
   if(value!==null)undo.push({storage,key,value});
  }
  return undo;
 };
 const changes=[...entries(local,key=>isAccountErasureMarker(key)||travelWorkspaceDataKey(key)||scopedTravelRecord(key)||key===STORAGE||key===itineraryKey||isKey(key,lifecycleKeyPrefix)||isKey(key,dayPrefix)||isKey(key,mapCityPrefix)||isKey(key,pipDraftPrefix)||isTripStaysStorageKey(key)),
  ...entries(session,key=>travelWorkspaceDataKey(key)||scopedTravelRecord(key)||isKey(key,dayPrefix)||isKey(key,mapCityPrefix))];
 const removed:typeof changes=[];
 try{
  for(const entry of changes){entry.storage.removeItem(entry.key);removed.push(entry);}
 }catch{
  for(const entry of removed){try{entry.storage.setItem(entry.key,entry.value);}catch{/* Browser storage is unavailable. */}}
  throw Error('Browser storage could not be cleared.');
 }
}
