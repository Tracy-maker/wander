import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cityQueryParts,lookupPublicCityRows,matchingCityRows,normalizePublicCityRows,publicCityIdentity} from '../src/utils/globalCityLookup.ts';
import {searchCities} from '../src/utils/mapProviders.ts';
import {findClockCities} from '../src/utils/cityPreferences.ts';
import {globalClock} from '../src/utils/pipDirectTools.ts';
import {exactDestinationCity} from '../src/utils/itineraryDestination.ts';
import {searchEventCities} from '../src/utils/eventCities.ts';
const paris={id:4717560,name:'Paris',admin1:'Texas',country:'United States',country_code:'US',latitude:33.66,longitude:-95.55,timezone:'America/Chicago'};
const france={id:2988507,name:'Paris',admin1:'Île-de-France',country:'France',country_code:'FR',latitude:48.85,longitude:2.35,timezone:'Europe/Paris'};
const payload=()=>Response.json({results:[france,paris]});
test('qualified same-name cities use the same bounded public lookup across Weather/Explore, Clock and Agenda',async t=>{
 let calls=0;
 t.mock.method(globalThis,'fetch',async (url:RequestInfo|URL)=>{
  calls++;
  const p=new URL(String(url)).searchParams;
  assert.equal(p.get('name'),'Paris');assert.equal(p.get('countryCode'),'US');
  return payload();
 });
 const [map,clock,event]=await Promise.all([searchCities('Paris, Texas, US',new AbortController().signal),findClockCities('Paris, Texas, US'),searchEventCities('Paris, Texas, US',undefined)]);
 assert.equal(calls,1);
 assert.deepEqual(map.map(city=>city.lat),[paris.latitude]);
 assert.deepEqual(clock.map(city=>city.zone),['America/Chicago']);
 assert.deepEqual(event.map(city=>city.country),['US']);
 assert.equal(map[0].identity?.id,'geonames:4717560');
 assert.equal(map[0].identity?.currency,'USD');
 assert.deepEqual(await searchCities('Paris, California, US',new AbortController().signal),[]);
 assert.equal(calls,1,'same provider query, different qualifiers use separate result filtering');
});
test('country and region qualifier handles comma variants and does not mix candidate countries',()=>{
 assert.deepEqual(cityQueryParts('Paris，Texas，美国'),{name:'Paris',country:'US',regions:['Texas']});
 const rows=normalizePublicCityRows({results:[paris,france,null,{name:'invalid',latitude:999,longitude:0}]});
 assert.deepEqual(matchingCityRows(rows,'US',['Texas']).map(publicCityIdentity).map(c=>c.country),['US']);
 assert.deepEqual(matchingCityRows(rows,'FR',['Texas']),[]);
 assert.deepEqual(matchingCityRows(rows,'FR',['Ile-de-France']).map(c=>c.id),[france.id]);
 assert.throws(()=>normalizePublicCityRows({error:true}));
});
test('canceling one city lookup does not cancel the other consumer; canceled or empty responses remain retryable',async()=>{
 const requests:{url:string;signal?:AbortSignal|null;resolve:(r:Response)=>void}[]=[];
 const fake=((url,options)=>new Promise<Response>((resolve,reject)=>{
  requests.push({url:String(url),signal:options?.signal,resolve});
  options?.signal?.addEventListener('abort',()=>reject(options.signal?.reason),{once:true});
 })) as typeof fetch;
 const a=new AbortController(),b=new AbortController();
 const first=lookupPublicCityRows('Paris',null,a.signal,fake);
 const second=lookupPublicCityRows('Paris',null,b.signal,fake);
 await Promise.resolve();
 assert.equal(requests.length,1);
 a.abort('left page');await assert.rejects(first,reason=>reason==='left page');
 assert.equal(requests[0].signal?.aborted,false);
 requests[0].resolve(Response.json({results:[]}));assert.deepEqual(await second,[]);
 const next=lookupPublicCityRows('Paris',null,undefined,fake);
 await Promise.resolve();assert.equal(requests.length,2);
 requests[1].resolve(payload());
 assert.equal((await next).length,2);
 assert.equal((await lookupPublicCityRows('Paris',null,undefined,fake)).length,2);
 assert.equal(requests.length,2);
 const other=lookupPublicCityRows('Paris','US',undefined,fake);
 await Promise.resolve();assert.equal(requests.length,3);
 requests[2].resolve(payload());await other;
});


test('unqualified local Paris does not hide remote namesakes: four consumers share one cache',async t=>{
 const mock=t.mock.method(globalThis,'fetch',async()=>payload());
 const [map,clock,event,pip]=await Promise.all([searchCities('Paris',new AbortController().signal),findClockCities('Paris'),searchEventCities('Paris',undefined),globalClock('What time is it in Paris?')]);
 assert.equal(mock.mock.callCount(),1);
 assert.deepEqual(map.map(row=>row.identity?.country),['FR','US']);
 assert.deepEqual(clock.map(row=>row.zone),['Europe/Paris','America/Chicago']);
 assert.deepEqual(event.map(row=>row.country),['FR','US']);
 assert.match(pip!.text,/several places/);
});
test('Pip fully qualified city uses shared country/region and cannot silently choose its catalogue namesake',async t=>{
 const call=t.mock.method(globalThis,'fetch',async (url:RequestInfo|URL)=>{assert.equal(new URL(String(url)).searchParams.get('countryCode'),'US');return payload();});
 const date=new Date('2026-12-07T12:00:00Z');
 const [time,agenda]=await Promise.all([globalClock('What time is it in Paris, Texas, US?',{date}),searchEventCities('Paris, Texas, US',undefined)]);
 assert.equal(call.mock.callCount(),1);
 assert.match(time!.text,/6:00\s*am.*Texas, United States/i);
 assert.equal(agenda[0].country,'US');
 assert.equal(exactDestinationCity('Paris, Texas, France'),null);
 assert.equal(exactDestinationCity('Paris，Texas，France'),null);
});
test('qualified unknown region is never silently resolved using an offline starter city',async t=>{
 t.mock.method(globalThis,'fetch',async()=>{throw Error('offline');});
 const [map,clock,agenda]=await Promise.allSettled([searchCities('Paris, Texas, US',new AbortController().signal),findClockCities('Paris, Texas, US'),searchEventCities('Paris, Texas, US',undefined)]);
 assert.equal(map.status,'rejected');assert.equal(clock.status,'rejected');assert.equal(agenda.status,'rejected');
});

test('offline explicitly qualified known city is retained only for the matching country',async t=>{
 t.mock.method(globalThis,'fetch',async()=>{throw Error('offline');});
 const [map,clock,event,pip]=await Promise.all([searchCities('Paris, FR',new AbortController().signal),findClockCities('Paris, FR'),searchEventCities('Paris, FR',undefined),globalClock('What time is it in Paris, FR?')]);
 assert.equal(map[0].label,'Paris, France');assert.equal(clock[0].country,'FR');assert.equal(event[0].country,'FR');assert.match(pip!.text,/Paris, France/);
});

// An exact known city cannot be polluted by unrelated provider matches.
test('known city lookup preserves exact namesakes and rejects unrelated provider results',async t=>{
 const other={name:'Tokyo',country:'Japan',country_code:'JP',latitude:35.68,longitude:139.69,timezone:'Asia/Tokyo'};
 const mock=t.mock.method(globalThis,'fetch',async()=>Response.json({results:[other,france,paris]}));
 const [map,clock,agenda]=await Promise.all([searchCities('Paris',new AbortController().signal),findClockCities('Paris'),searchEventCities('Paris',undefined)]);
 assert.equal(mock.mock.callCount(),1);
 assert.ok([map,clock,agenda].every(rows=>rows.length===2));
 assert.ok(map.every(row=>row.label.startsWith('Paris, ')));
 assert.ok(clock.every(row=>row.name.startsWith('Paris')));
 assert.ok(agenda.every(row=>row.name.startsWith('Paris, ')));
});
