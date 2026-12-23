import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cityQueryParts,lookupPublicCityRows,matchingCityRows,normalizePublicCityRows,publicCityIdentity} from '../src/utils/globalCityLookup.ts';
import {searchCities} from '../src/utils/mapProviders.ts';
import {findClockCities} from '../src/utils/cityPreferences.ts';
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
