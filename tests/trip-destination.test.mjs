import test from 'node:test';
import assert from 'node:assert/strict';
import {DESTINATION_TOOLS,destinationForTool,readTripDestination,writeTripDestination} from '../src/utils/tripDestination.mjs';

const tokyo={name:'Tokyo',lat:35.6762,lng:139.6503,zone:'Asia/Tokyo',country:'JP'};
const fromTrip={source:'my-trip',tripDestination:tokyo};
test('ordinary visits and unrelated tools do not inherit the trip city',()=>{
 for(const {to} of DESTINATION_TOOLS)assert.equal(destinationForTool(to,null),null);
 for(const path of ['/','/time','/trip'])assert.equal(destinationForTool(path,fromTrip),null);
 assert.equal(destinationForTool('/weather',{tripDestination:tokyo}),null);
});
test('an opted-in route receives the validated city without setting any other route',()=>{
 assert.deepEqual(destinationForTool('/weather',fromTrip),tokyo);
 assert.equal(destinationForTool('/maps',null),null);
 assert.equal(destinationForTool('/events',{...fromTrip,tripDestination:{...tokyo,zone:'invalid'}}),null);
});
test('remembering or clearing the My Trip choice never makes it a global default',()=>{
 const m=new Map();const storage={setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k),removeItem:k=>m.delete(k)};
 writeTripDestination(storage,tokyo);
 assert.deepEqual(readTripDestination(storage),tokyo);
 assert.equal(destinationForTool('/maps',null),null);
 writeTripDestination(storage,null);
 assert.equal(readTripDestination(storage),null);
});
