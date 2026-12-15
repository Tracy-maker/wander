import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stageEstoniaEvents,estoniaCatalogue,estoniaLicense} from '../server/events/estonia-open-spec.mts';
import {fetchOpenEventCatalogue} from '../server/events/open-event-catalogue.mts';
import {estoniaCheckedOn,estoniaOpenEvents} from '../server/events/estonia-open.mts';
import {searchEventCities,addDays} from '../src/utils/eventCities.mjs';
import {eventOccursOn} from '../src/utils/tripPlan.mjs';

const sample=[
 {'Turismiobjekti nimi':'Tallinna Jõuluturg','Ürituse toimumisaeg':'20.11.2026-06.01.2027','Kategooria':'Üritused',
  'Objekti aadress':'Raekoja plats, Kesklinna linnaosa, Tallinn, Harju maakond','Turismiobjekti koduleht':'http://christmasmarket.ee/',
  'Turismiobjektii e-post':'example@example.invalid','Turismiobjekti kirjeldus':'Not redistributed'},
 {'Turismiobjekti nimi':'Tartu jõululinn','Ürituse toimumisaeg':'29.11.2026-10.01.2027','Kategooria':'Üritused',
  'Objekti aadress':'Raekoja plats 1a, Tartu linn, Tartu linn, Tartu maakond','Turismiobjekti koduleht':'https://tartukorraldab.ee/joululinn/uldinfo/'},
];
const valid={country:'EE',zone:'Europe/Tallinn',city:'Tallinn, Estonia',point:{lat:59.437,lng:24.7536},from:'2026-12-01',to:'2026-12-31'};
const checked=new Date(estoniaCheckedOn+'T12:00:00Z');
test('bounded staging normalises and credits reviewed city + exact source dates without contacts',()=>{
 const staged=stageEstoniaEvents([...sample,...sample]);
 assert.equal(staged.sourceRows,4);
 assert.deepEqual(staged.candidateCities,{Tallinn:1,Tartu:1});
 assert.equal(staged.events.length,2);
 assert.equal(staged.license,estoniaLicense);
 assert.doesNotMatch(JSON.stringify(staged),/example\.invalid|Not redistributed/);
 const bad={...sample[0],'Ürituse toimumisaeg':'31.02.2026-06.01.2027'};
 assert.throws(()=>stageEstoniaEvents([bad,sample[1]]),/missing or changed/);
 const mismatched={...sample[0],'Objekti aadress':'Tallinna tänav, Paide linn, Järva maakond','Ettevõtte aadress':'Tallinn'};
 assert.throws(()=>stageEstoniaEvents([mismatched,sample[1]]),/missing or changed/);
});
test('collector pins HTTPS, disallows redirects, and rejects partial or oversized bodies',async()=>{
 const json=(data:unknown)=>Response.json(data);
 const rows=await fetchOpenEventCatalogue(estoniaCatalogue,async (url,req)=>{
  assert.equal(String(url),estoniaCatalogue.endpoint);
  assert.equal(req?.redirect,'error');
  assert.ok(req?.signal);
  return json({data:sample,metadata:{total:2}});
 });
 assert.equal(rows.length,2);
 await assert.rejects(fetchOpenEventCatalogue(estoniaCatalogue,async()=>json({data:sample,metadata:{total:3}})),/incomplete/);
 await assert.rejects(fetchOpenEventCatalogue({...estoniaCatalogue,maxBytes:20},async()=>json({data:sample,metadata:{total:2}})),/byte limit/);
});
test('one artifact supplies two distinct cities, ranges/expiry and no cross-city adoption',async()=>{
 const r=await estoniaOpenEvents(valid,checked);
 assert.ok(r.limitedScope&&!r.partial);
 assert.deepEqual(r.events.map(e=>e.title),['Tallinna Jõuluturg']);
 assert.equal(eventOccursOn(r.events[0],'2027-01-06'),true);
 assert.equal(eventOccursOn(r.events[0],'2027-01-07'),false);
 const t=await estoniaOpenEvents({...valid,city:'Tartu, Estonia',point:{lat:58.378,lng:26.729}},checked);
 assert.deepEqual(t.events.map(e=>e.title),['Tartu jõululinn']);
 assert.deepEqual((await estoniaOpenEvents({...valid,country:'FI'},checked)).events,[]);
 assert.deepEqual((await estoniaOpenEvents({...valid,city:'Tartu'},checked)).events,[]);
 assert.deepEqual((await estoniaOpenEvents(valid,new Date(addDays(estoniaCheckedOn,36)+'T12:00:00Z'))).events,[]);
 const search=await searchEventCities('塔林',undefined,async()=>{throw Error('No geocoder needed');});
 assert.deepEqual(search.map(c=>[c.name,c.country,c.zone]),[['Tallinn','EE','Europe/Tallinn']]);
});
