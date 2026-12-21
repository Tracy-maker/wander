import {itineraryKey,itinerariesChanged} from './pipItinerary.mjs';
import {tripStaysStorageKey,tripStaysChanged} from './stayStorage.ts';

type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;

/** Delete the selected local itinerary and only its currently scoped lodging.
 * Never change spending, backups, cloud data or another account's stay.
 * If either storage write fails, restore the first write before reporting it.
 */
export function deleteTripWithStays(storage:Store,id:string,ownerId:string|null){
 const key=tripStaysStorageKey(id,ownerId);
 if(!key)throw Error('Could not delete this trip.');
 const beforeTrip=storage.getItem(itineraryKey),beforeStay=storage.getItem(key);
 let rows:unknown;
 try{rows=JSON.parse(beforeTrip??'[]');}catch{throw Error('Could not read saved trips. Nothing was deleted.');}
 if(!Array.isArray(rows))throw Error('Could not read saved trips. Nothing was deleted.');
 const next=rows.filter(row=>row===null||typeof row!=='object'||row.id!==id);
 if(next.length===rows.length)throw Error('This trip has already changed. Nothing was deleted.');
 // Write only after all targeted records can be read. Delete accommodation
 // first, so failed accommodation removal cannot leave an orphaned record.
 try{
  if(storage.getItem(itineraryKey)!==beforeTrip||storage.getItem(key)!==beforeStay)
   throw Error('A copy changed.');
  if(beforeStay!==null)storage.removeItem(key);
  try{storage.setItem(itineraryKey,JSON.stringify(next));}
  catch(error){
   if(beforeStay!==null){
    try{storage.setItem(key,beforeStay);}
    catch{throw Error('Could not finish deleting this trip. Keep a downloaded device copy before trying again.');}
   }
   throw error;
  }
 }catch(error){
  if(error instanceof Error&&error.message.startsWith('Could not finish'))throw error;
  throw Error('Could not delete this trip. The trip and accommodation were kept.');
 }
 if(typeof window!=='undefined'){
  window.dispatchEvent(new Event(itinerariesChanged));
  window.dispatchEvent(new Event(tripStaysChanged));
 }
}
