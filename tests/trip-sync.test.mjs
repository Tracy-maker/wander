import test from 'node:test';
import assert from 'node:assert/strict';
import {itineraryKey,readItineraries} from '../src/utils/pipItinerary.mjs';
import {readCloudTrips,saveTripToDevice,setCloudTrip} from '../src/utils/tripSync.mjs';

const trip=id=>({id,createdAt:'2026-12-11T00:00:00Z',startDate:'2026-12-12',
 destination:'Tokyo',currency:'JPY',budget:1000,days:[{items:[{title:'Museum',time:'10:00'}]}]});
const memory=()=>{const m=new Map();return {getItem:key=>m.get(key)??null,setItem:(key,value)=>m.set(key,value)};};

test('round-trips two devices without transferring Pip history or unrelated data',()=>{
 const a=memory(),b=memory();
 const chat=[{role:'You',text:'Only on device A'}];
 a.setItem(itineraryKey,JSON.stringify([{...trip('one'),conversation:chat}]));
 a.setItem('spending','untouched');
 const items=setCloudTrip(readCloudTrips(undefined),readItineraries(a)[0]);
 assert.equal(Object.hasOwn(items[0],'conversation'),false);
 saveTripToDevice(b,readCloudTrips({schema:1,revision:1,trips:items}).trips[0]);
 assert.equal(readItineraries(b)[0].destination,'Tokyo');
 assert.deepEqual(readItineraries(b)[0].conversation,[]);
 saveTripToDevice(a,{...items[0],destination:'Kyoto'});
 assert.deepEqual(readItineraries(a)[0].conversation,chat);
 assert.equal(readItineraries(a)[0].destination,'Kyoto');
 assert.equal(a.getItem('spending'),'untouched');
});

test('rejects broken cloud snapshots and does not replace unrelated local trips',()=>{
 assert.throws(()=>readCloudTrips({schema:1,revision:1,trips:[trip('a'),trip('a')]}));
 assert.throws(()=>readCloudTrips({schema:1,revision:0,trips:[]}));
 const storage=memory();
 for(const id of ['a','b','c'])saveTripToDevice(storage,trip(id));
 saveTripToDevice(storage,trip('d'));
 assert.equal(readItineraries(storage).length,4);
 for(let i=0;i<8;i++)saveTripToDevice(storage,trip('extra-'+i));
 assert.throws(()=>saveTripToDevice(storage,trip('overflow')),/12 saved-trip limit/);
 assert.equal(readItineraries(storage).length,12);
 assert.throws(()=>setCloudTrip({revision:1,trips:[trip('a'),trip('b'),trip('c')]},trip('d')),/three synced trips/);
});