import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildStarterItinerary,saveItinerary,updateItinerary,itineraryKey} from '../src/utils/pipItinerary.ts';
import {lifecycleKey,startOrReopenTrip,readTripLifecycleForWrite,writeTripLifecycle} from '../src/utils/tripLifecycle.ts';
test('archived and unreadable lifecycle records block stale itinerary edits at the storage boundary',()=>{
 const data=new Map<string,string>(),store={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)};
 const plan=saveItinerary(store,buildStarterItinerary({destination:'Tokyo, Japan',startDate:'2027-01-01',days:1,currency:'AUD',budget:500}));
 const statusKey=lifecycleKey(plan.id),original=data.get(itineraryKey);
 store.setItem(statusKey,JSON.stringify({stage:'finished',visits:[],reviewedDates:[],notes:[],finishedOn:'2027-01-02',report:{from:'2027-01-01',to:'2027-01-01',days:1,planned:0,unconfirmed:0}}));
 assert.throws(()=>updateItinerary(store,plan.id,{budget:999}),/archived.+Reopen/);
 assert.equal(data.get(itineraryKey),original);
 // Explicitly reopen, then edits work again.
 writeTripLifecycle(plan.id,startOrReopenTrip(readTripLifecycleForWrite(plan.id,store)),store);
 assert.equal(updateItinerary(store,plan.id,{budget:999}).budget,999);
 const reopened=data.get(itineraryKey);
 store.setItem(statusKey,JSON.stringify({stage:'finished',visits:[],notes:[],reviewedDates:[]}));
 assert.throws(()=>updateItinerary(store,plan.id,{budget:123}),/could not be read/);
 assert.equal(data.get(itineraryKey),reopened);
});
