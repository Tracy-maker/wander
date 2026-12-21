import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deleteTripWithStays} from '../src/utils/deviceTripDeletion.ts';
import {itineraryKey} from '../src/utils/pipItinerary.mjs';
import {tripStaysStorageKey} from '../src/utils/stayStorage.ts';
const owner='owner',id='which-trip',stayKey=tripStaysStorageKey(id,owner)!,otherKey=tripStaysStorageKey(id,'other')!,guestKey=tripStaysStorageKey(id)!;
const ledger='wanderwhiz.trip.v1';
const before='[{"id":"which-trip","accommodation":"legacy note"},{"id":"keep-me","extra":"do not rewrite"}]';
function storage(failure?:'stay-remove'|'trip-write'){
 const map=new Map([[itineraryKey,before],[stayKey,'owner-stay'],[otherKey,'other-stay'],[guestKey,'guest-stay'],[ledger,'actual spending']]);
 return {
  getItem:(key:string)=>map.get(key)??null,
  setItem:(key:string,value:string)=>{if(failure==='trip-write'&&key===itineraryKey)throw Error('quota');map.set(key,value);},
  removeItem:(key:string)=>{if(failure==='stay-remove'&&key===stayKey)throw Error('storage failure');map.delete(key);}
 };
}
test('deleting a trip removes only its active owner accommodation and preserves actual spending',()=>{
 const data=storage();deleteTripWithStays(data,id,owner);
 assert.equal(data.getItem(itineraryKey),'[{"id":"keep-me","extra":"do not rewrite"}]');
 assert.equal(data.getItem(stayKey),null);assert.equal(data.getItem(otherKey),'other-stay');
 assert.equal(data.getItem(guestKey),'guest-stay');assert.equal(data.getItem(ledger),'actual spending');
});
test('a failed accommodation removal or itinerary write keeps both records',()=>{
 for(const failure of ['stay-remove','trip-write'] as const){
  const data=storage(failure);assert.throws(()=>deleteTripWithStays(data,id,owner),/were kept/);
  assert.equal(data.getItem(itineraryKey),before);assert.equal(data.getItem(stayKey),'owner-stay');
  assert.equal(data.getItem(otherKey),'other-stay');assert.equal(data.getItem(ledger),'actual spending');
 }
});
test('a missing or corrupt trip cannot remove lodging',()=>{
 const data=storage();data.setItem(itineraryKey,'[]');
 assert.throws(()=>deleteTripWithStays(data,id,owner),/changed/);
 data.setItem(itineraryKey,'[');
 assert.throws(()=>deleteTripWithStays(data,id,owner),/read saved trips/);
 assert.equal(data.getItem(stayKey),'owner-stay');
});
