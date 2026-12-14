import assert from 'node:assert/strict';
import {test} from 'node:test';
import {discoverEvents} from '../server/events/index.mts';
import {planEventSources,validateEvents} from '../server/events/providers.mts';
import {jakartaSnapshot,jakartaSnapshotName} from '../server/events/jakarta.mts';
import {eventOccursOn} from '../src/utils/tripPlan.mjs';

const query={city:'Jakarta, Jakarta Special Capital Region, Indonesia',country:'ID',zone:'Asia/Jakarta',
 lat:-6.2088,lng:106.8456,from:'2026-12-01',to:'2026-12-31'};
const range=validateEvents(query);

test('Jakarta pilot registers only where the official curated events overlap the local request',()=>{
 const sources=(overrides:Partial<typeof range>)=>planEventSources({...range,...overrides},{}).map(s=>s.name);
 assert.deepEqual(sources({}),['Ticket Fairy',jakartaSnapshotName]);
 assert.deepEqual(sources({from:'2027-01-04',to:'2027-01-31'}),['Ticket Fairy']);
 assert.deepEqual(sources({city:'Solo',point:{lat:-7.56,lng:110.83}}),['Ticket Fairy']);
 assert.deepEqual(sources({country:'MY'}),['Ticket Fairy']);
 assert.deepEqual(sources({city:'Jakarta',point:{lat:-6.92,lng:107.61}}),['Ticket Fairy']);
});

test('December, January and expiry agree with real calendar cell interval matching', async()=>{
 const {events,limitedScope,partial}=await jakartaSnapshot(range);
 assert.equal(events.length,3);
 assert.equal(limitedScope,true);
 assert.equal(partial,false);
 assert.deepEqual(events.filter(e=>eventOccursOn(e,'2026-12-15')).map(e=>e.title),['Christmas Market']);
 assert.deepEqual(events.filter(e=>eventOccursOn(e,'2026-12-19')).map(e=>e.title),['Christmas Market','Festival Melawai Ceria']);
 assert.deepEqual(events.filter(e=>eventOccursOn(e,'2026-12-20')).map(e=>e.title),['Christmas Market','Festival Melawai Ceria','Isekai Run Vol.4']);
 assert.deepEqual(events.filter(e=>eventOccursOn(e,'2026-12-21')).map(e=>e.title),['Christmas Market']);
 const january=await jakartaSnapshot({...range,from:'2027-01-01',to:'2027-01-31'});
 const [market]=january.events;
 assert.equal(january.events.length,1);
 assert.equal(eventOccursOn(market,'2027-01-02'),true);
 assert.equal(eventOccursOn(market,'2027-01-03'),true);
 assert.equal(eventOccursOn(market,'2027-01-04'),false);
 assert.ok(events.every(e=>e.image===null&&e.cost==='unknown'&&e.source===jakartaSnapshotName&&e.caution.includes('not a live feed')));
});

test('the existing Events gateway returns scoped Jakarta items even when the live source is offline',async t=>{
 t.mock.method(globalThis,'fetch',async (input:RequestInfo|URL)=>{
  assert.equal(new URL(String(input)).hostname,'www.ticketfairy.com');
  return new Response('{}',{status:403});
 });
 const result=await discoverEvents({...query,from:'2026-12-15',to:'2026-12-20'});
 assert.deepEqual(result.sources,[jakartaSnapshotName]);
 assert.ok(result.partial&&result.limitedScope);
 assert.equal(result.events.length,3);
 assert.ok(result.events.every(e=>e.source===jakartaSnapshotName));
});
