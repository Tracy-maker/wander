import assert from 'node:assert/strict';
import {test} from 'node:test';
import {discoverEvents} from '../server/events/index.mts';
import {planEventSources,validateEvents} from '../server/events/providers.mts';
import {kupangSnapshot,kupangSnapshotName} from '../server/events/kupang.mts';
import {normalizeEventCity,searchEventCities} from '../src/utils/eventCities.mjs';
import {eventOccursOn} from '../src/utils/tripPlan.mjs';

const query={city:'Kupang, West Timor, Indonesia',country:'ID',zone:'Asia/Makassar',
 lat:-10.1772,lng:123.6070,from:'2026-12-01',to:'2026-12-31'};
const range=validateEvents(query);

test('a search for Timor disambiguates two cities in their correct countries and zones',async()=>{
 const offline=async()=>{throw Error('No geocoder needed');};
 const rows=await searchEventCities('Timor',undefined,offline);
 assert.deepEqual(rows.map(r=>[r.name,r.country,r.zone]),[
  ['Kupang, West Timor, Indonesia','ID','Asia/Makassar'],['Dili, Timor-Leste','TL','Asia/Dili'],
 ]);
 assert.equal((await searchEventCities('Timor, East Nusa Tenggara, Indonesia',undefined,offline))[0]?.country,'ID');
 assert.equal((await searchEventCities('East Timor',undefined,offline))[0]?.country,'TL');
 const old={name:'Timor, East Nusa Tenggara, Indonesia',lat:-9.65,lng:124.42,zone:'Asia/Dili',country:'ID'};
 const corrected=normalizeEventCity(old);
 assert.equal(corrected?.zone,'Asia/Makassar');
 assert.deepEqual([corrected?.name,corrected?.lat,corrected?.lng],[old.name,old.lat,old.lng]);
 assert.equal(normalizeEventCity({name:'Dili, Timor-Leste',lat:-8.5569,lng:125.5603,zone:'Asia/Dili',country:'TL'})?.zone,'Asia/Dili');
});
test('the organiser-reported Kupang festival marks only verified dates, never Dili or the whole island',async()=>{
 const result=await kupangSnapshot(range);
 assert.equal(result.limitedScope,true);
 const [festival,weaving]=result.events;
 assert.deepEqual([weaving.title,weaving.start,weaving.end],['NTT Bertenun 2026','2026-12-18','2026-12-18']);
 assert.equal(festival.venue,'Alun-Alun Kota Kupang');
 assert.equal(festival.url,'https://distankp.nttprov.go.id/dinas-pertanian-pamerkan-deroma/');
 assert.deepEqual(['11','12','15','19','20'].map(day=>eventOccursOn(festival,'2026-12-'+day)),[false,true,true,true,false]);
 for(const patch of [{city:'Timor, Indonesia'},{city:'Dili',country:'TL',zone:'Asia/Dili',point:{lat:-8.5569,lng:125.5603}},
  {point:{lat:-8.5569,lng:125.5603}},{from:'2026-12-20'}]){
  const r={...range,...patch};
  assert.deepEqual((await kupangSnapshot(r)).events,[]);
  assert.ok(!planEventSources(r,{}).some(source=>source.name===kupangSnapshotName));
 }
});
test('gateway supplies the Kupang festival even without Ticket Fairy events',async t=>{
 t.mock.method(globalThis,'fetch',async (input:RequestInfo|URL)=>{
  assert.equal(new URL(String(input)).hostname,'www.ticketfairy.com');
  return new Response('{}',{status:403});
 });
 const result=await discoverEvents(query);
 assert.deepEqual(result.sources,[kupangSnapshotName]);
 assert.ok(result.partial&&result.limitedScope);
 assert.equal(result.events.length,2);
});
