import {test} from 'node:test';
import assert from 'node:assert/strict';
import snapshot from '../server/events/data/australia-reviewed-events.json' with {type:'json'};
import {australiaReviewedBatch,australiaReviewedName,validateAustralianReviewedSnapshot} from '../server/events/australia-reviewed.mts';
import {createEventsService} from '../server/events/index.mts';
import {planEventSources,type EventRange} from '../server/events/providers.mts';
const now=new Date('2026-12-29T00:00:00Z');
const range=(city:typeof snapshot.cities[number]):EventRange=>({
 city:city.city+', Australia',country:'AU',admin:city.admin,zone:city.zone,
 point:{lat:city.centre[0],lng:city.centre[1]},from:'2026-12-29',to:'2027-01-05',
});
test('six Australian cities have reviewed 29 December listings without network',()=>{
 for(const city of snapshot.cities){
  const r=range(city);
  const batch=australiaReviewedBatch(r,now);
  assert.ok(batch.events.some(e=>e.listedDates?.includes('2026-12-29')),city.city);
  assert.equal(batch.limitedScope,true);
  for(const e of batch.events){
   assert.match(e.caution,/Listing checked 2026-12-29/);
   assert.equal(e.latitude,undefined);
   assert.ok(e.url.startsWith('https:'));
   assert.ok(e.listedDates?.every(day=>day>=r.from&&day<=r.to));
  }
  assert.ok(planEventSources(r,{},now).some(job=>job.name===australiaReviewedName));
 }
});
test('reviewed snapshot never invents events, crosses localities or outlives freshness',()=>{
 const r=range(snapshot.cities[0]);
 for(const q of [
  {...r,country:'US'},{...r,admin:'AU-WA'},{...r,point:{lat:0,lng:0}},
  {...r,city:'Newcastle'},{...r,from:'2027-01-03',to:'2027-01-05'},
 ])assert.equal(australiaReviewedBatch(q,now).events.length,0);
 assert.equal(australiaReviewedBatch(r,new Date('2027-01-06T00:00:00Z')).events.length,0);
 assert.equal(australiaReviewedBatch(r,new Date('2026-12-29T18:00:00Z')).events.some(e=>e.start==='2026-12-29'),false);
 const bad=structuredClone(snapshot);bad.cities[0].entries[0].url='https://example.invalid/events/x';
 assert.throws(()=>validateAustralianReviewedSnapshot(bad));
});
test('all six preserve real available listings when live providers fail',async()=>{
 for(const city of snapshot.cities){
  const r=range(city);
  const service=createEventsService({now:()=>now.getTime(),plan:(q,_env,date)=>[
   {name:'Offline upstream',run:async()=>{throw new Error('provider unavailable');}},
   ...planEventSources(q,{},date).filter(j=>j.name===australiaReviewedName),
  ]});
  const res=await service({...r,lat:r.point.lat,lng:r.point.lng,eventSubdivision:r.admin});
  assert.equal(res.sourceUnavailable,true);
  assert.equal(res.partial,true);
  assert.equal(res.limitedScope,true);
  assert.ok(res.events.length>0,city.city);
 }
});
test('all six official calendar links work with registered aliases even after expiry',async()=>{
 const {linkedLocalCalendar}=await import('../src/utils/regionalEventCalendars.ts');
 const expired=new Date('2027-01-06T00:00:00Z');
 const official=new Map([
  ['Sydney','https://whatson.cityofsydney.nsw.gov.au/events'],
  ['Perth','https://www.visitperth.com/events/'],
  ['Darwin','https://discover.darwin.nt.gov.au/local-events'],
  ['Melbourne','https://whatson.melbourne.vic.gov.au/things-to-do'],
  ['Adelaide','https://www.experienceadelaide.com.au/visit/whats-on'],
  ['Brisbane','https://www.brisbane.qld.gov.au/events-arts-and-culture/what-s-on-in-brisbane'],
 ]);
 for(const city of snapshot.cities){
  const r=range(city);
  assert.deepEqual(australiaReviewedBatch(r,expired).events,[]);
  assert.equal(planEventSources(r,{},expired).some(j=>j.name===australiaReviewedName),false);
  for(const name of [city.city,...city.aliases])assert.equal(linkedLocalCalendar({name:name+', Australia',country:'AU'})?.url,official.get(city.city));
 }
});
