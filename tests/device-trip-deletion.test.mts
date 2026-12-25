import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deleteTripWithStays,snapshotTripDeletion} from '../src/utils/deviceTripDeletion.ts';
import {itineraryKey,deleteItinerary,updateItinerary,copyItineraryToDevice,buildStarterItinerary} from '../src/utils/pipItinerary.mjs';
import {lifecycleKey} from '../src/utils/tripLifecycle.mjs';
import {tripStaysStorageKey} from '../src/utils/stayStorage.ts';
const owner='owner',id='which-trip',stayKey=tripStaysStorageKey(id,owner)!,otherKey=tripStaysStorageKey(id,'other')!,guestKey=tripStaysStorageKey(id)!;
const progress=lifecycleKey(id),otherProgress=lifecycleKey('keep-me');
const ledger='wanderwhiz.trip.v1';
const before='[{"id":"which-trip","accommodation":"legacy note"},{"id":"keep-me","extra":"do not rewrite"}]';
function storage(failure?:'stay-remove'|'progress-remove'|'trip-write'){
 const map=new Map([[itineraryKey,before],[stayKey,'owner-stay'],[otherKey,'other-stay'],[guestKey,'guest-stay'],[ledger,'actual spending'],[progress,'raw historical progress'],[otherProgress,'keep progress']]);
 return {
  getItem:(key:string)=>map.get(key)??null,
  setItem:(key:string,value:string)=>{if(failure==='trip-write'&&key===itineraryKey)throw Error('quota');map.set(key,value);},
  removeItem:(key:string)=>{if((failure==='stay-remove'&&key===stayKey)||(failure==='progress-remove'&&key===progress))throw Error('storage failure');map.delete(key);}
 };
}
test('deleting a trip removes only its active owner accommodation and preserves actual spending',()=>{
 const data=storage();deleteTripWithStays(data,id,owner);
 assert.equal(data.getItem(itineraryKey),'[{"id":"keep-me","extra":"do not rewrite"}]');
 assert.equal(data.getItem(stayKey),null);assert.equal(data.getItem(progress),null);assert.equal(data.getItem(otherProgress),'keep progress');assert.equal(data.getItem(otherKey),'other-stay');
 assert.equal(data.getItem(guestKey),'guest-stay');assert.equal(data.getItem(ledger),'actual spending');
});
test('a failed accommodation removal or itinerary write keeps both records',()=>{
 for(const failure of ['stay-remove','progress-remove','trip-write'] as const){
  const data=storage(failure);assert.throws(()=>deleteTripWithStays(data,id,owner),/were kept/);
  assert.equal(data.getItem(itineraryKey),before);assert.equal(data.getItem(stayKey),'owner-stay');
  assert.equal(data.getItem(otherKey),'other-stay');assert.equal(data.getItem(ledger),'actual spending');assert.equal(data.getItem(progress),'raw historical progress');
 }
});
test('a missing or corrupt trip cannot remove lodging',()=>{
 const data=storage();data.setItem(itineraryKey,'[]');
 assert.throws(()=>deleteTripWithStays(data,id,owner),/changed/);
 data.setItem(itineraryKey,'[');
 assert.throws(()=>deleteTripWithStays(data,id,owner),/read saved trips/);
 assert.equal(data.getItem(stayKey),'owner-stay');
});

test('duplicate raw trip IDs reject deletion without editing any raw record or linkage',()=>{
 const data=storage(),raw='[{"id":"which-trip","name":"visible"},{"id":"which-trip","name":"hidden"},{"id":"keep-me","unreadable":true}]';
 data.setItem(itineraryKey,raw);
 assert.throws(()=>deleteTripWithStays(data,id,owner),/multiple saved records/);
 assert.equal(data.getItem(itineraryKey),raw);assert.equal(data.getItem(stayKey),'owner-stay');assert.equal(data.getItem(progress),'raw historical progress');
});
test('a changed record after confirmation is never removed',()=>{
 const data=storage(),reviewed=snapshotTripDeletion(data,id,owner);
 data.setItem(progress,'new concurrent progress');
 assert.throws(()=>deleteTripWithStays(data,id,owner,reviewed),/changed after review/);
 assert.equal(data.getItem(itineraryKey),before);assert.equal(data.getItem(stayKey),'owner-stay');assert.equal(data.getItem(progress),'new concurrent progress');
});
test('standalone update, delete and cloud copy also reject duplicate raw identity',()=>{
 const data=storage();
 const plan={...buildStarterItinerary({destination:'Tokyo',startDate:'2027-01-01',days:1,currency:'JPY',budget:2000,travelerCount:1}),id,createdAt:'2026-12-25T00:00:00Z'};
 const raw=JSON.stringify([plan,{...plan,destination:'Osaka'}]);data.setItem(itineraryKey,raw);
 assert.throws(()=>updateItinerary(data,id,{name:'new'}),/unreadable copy/);
 assert.throws(()=>deleteItinerary(data,id),/unreadable copy/);
 assert.throws(()=>copyItineraryToDevice(data,plan),/unreadable copy/);
 assert.equal(data.getItem(itineraryKey),raw);
});
test('a non-cooperating writer changing progress mid-deletion aborts and restores previous lodging',()=>{
 const data=storage(),remove=data.removeItem;
 data.removeItem=(key:string)=>{remove(key);if(key===stayKey)data.setItem(progress,'new concurrent progress');};
 assert.throws(()=>deleteTripWithStays(data,id,owner),/were kept/);
 assert.equal(data.getItem(itineraryKey),before);assert.equal(data.getItem(stayKey),'owner-stay');
 assert.equal(data.getItem(progress),'new concurrent progress');assert.equal(data.getItem(ledger),'actual spending');
});
test('rollback refusal is never reported as a successful deletion or complete recovery',()=>{
 const data=storage('trip-write'),set=data.setItem;
 data.setItem=(key:string,value:string)=>{if(key===progress)throw Error('quota during rollback');set(key,value);};
 assert.throws(()=>deleteTripWithStays(data,id,owner),/restore every record/);
 assert.equal(data.getItem(itineraryKey),before);assert.equal(data.getItem(stayKey),'owner-stay');assert.equal(data.getItem(ledger),'actual spending');
});
