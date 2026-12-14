import assert from 'node:assert/strict';
import {test} from 'node:test';
import {discoverEvents} from '../server/events/index.mts';
import {planEventSources,validateEvents} from '../server/events/providers.mts';
import {thimphuSnapshot,thimphuSnapshotName} from '../server/events/thimphu.mts';
import {searchEventCities} from '../src/utils/eventCities.mjs';
import {linkedLocalCalendar} from '../src/utils/regionalEventCalendars.ts';
import {eventOccursOn} from '../src/utils/tripPlan.mjs';

const query={city:'Thimphu, Bhutan',country:'BT',zone:'Asia/Thimphu',
 lat:27.4728,lng:89.6393,from:'2026-12-01',to:'2026-12-31'};
const range=validateEvents(query);
test('Thimphu works offline in the city picker and links to the official Bhutan festival schedule',async()=>{
 const cities=await searchEventCities('廷布',undefined,async()=>{throw new Error('Unexpected external geocoder');});
 assert.deepEqual(cities.map(c=>[c.name,c.country,c.zone]),[['Thimphu','BT','Asia/Thimphu']]);
 assert.equal(linkedLocalCalendar(cities[0])?.url,'https://bhutan.travel/travel-trade');
});
test('A one-day verified celebration is independent of national-holiday generation',async()=>{
 const result=await thimphuSnapshot(range);
 assert.ok(result.limitedScope&&!result.partial);
 assert.equal(result.events.length,1);
 const [e]=result.events;
 assert.equal(e.venue,'Changlimithang Stadium, Thimphu');
 assert.equal(e.url,'https://www.bbs.bt/249484/');
 assert.equal(e.image,null);
 assert.equal(e.cost,'unknown');
 assert.equal(eventOccursOn(e,'2026-12-16'),false);
 assert.equal(eventOccursOn(e,'2026-12-17'),true);
 assert.equal(eventOccursOn(e,'2026-12-18'),false);
 for(const mismatch of [{city:'Paro'},{country:'IN'},{zone:'Asia/Kolkata'},
   {point:{lat:28.5,lng:89.64}},{from:'2027-12-01',to:'2027-12-31'}]){
  const r={...range,...mismatch};
  assert.deepEqual((await thimphuSnapshot(r)).events,[]);
  assert.equal(planEventSources(r,{}).some(s=>s.name===thimphuSnapshotName),false);
 }
});
test('gateway keeps the curated celebration if Ticket Fairy is blocked',async t=>{
 t.mock.method(globalThis,'fetch',async (input:RequestInfo|URL)=>{
  assert.equal(new URL(String(input)).hostname,'www.ticketfairy.com');
  return new Response('{}',{status:403});
 });
 const result=await discoverEvents(query);
 assert.deepEqual(result.sources,[thimphuSnapshotName]);
 assert.ok(result.partial&&result.limitedScope);
 assert.equal(result.events.length,1);
});
