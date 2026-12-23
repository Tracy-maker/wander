import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fetchWeather} from '../src/utils/travelWeather.mjs';
// Use default demo providers in tests, regardless of the developer's local configuration.
delete process.env.REACT_APP_MAP_RAPIDAPI_KEY;
delete process.env.REACT_APP_MAP_OVERPASS_URL;
delete process.env.REACT_APP_MAP_GEOCODER_URL;
delete process.env.REACT_APP_GEO_API_URL;
delete process.env.REACT_APP_WEATHER_URL;
const {searchPlaces,searchCities}=await import('../src/utils/mapProviders.mjs');
test('key-free places provider queries the selected bounds and caches the result',async t=>{let count=0;t.mock.method(globalThis,'fetch',async url=>{count++;assert.equal(new URL(url).hostname,'overpass.private.coffee');assert.match(new URL(url).searchParams.get('data'),/restaurant.*name/);return Response.json({elements:[{type:'node',id:7,lat:10.1234,lon:20.2345,tags:{name:'QA Cafe',amenity:'cafe'}}]});});const p={lat:10.1234,lng:20.2345};const a=await searchPlaces('restaurants',p);assert.equal(a[0].name,'QA Cafe');assert.equal(a[0].rating,null);assert.equal((await searchPlaces('restaurants',p))[0].id,a[0].id);assert.equal(count,1);});
test('places service rate limit and incomplete results are surfaced',async t=>{const f=t.mock.method(globalThis,'fetch',async()=>new Response('{}',{status:429}));await assert.rejects(searchPlaces('hotels',{lat:10.1234,lng:20.2345}),/rate limited/);f.mock.mockImplementation(async()=>Response.json({remark:'runtime error',elements:[]}));await assert.rejects(searchPlaces('attractions',{lat:10.1234,lng:20.2345}),/could not complete/);});
test('remote city lookup uses real coordinates and local catalogue remains available when offline',async t=>{
 let count=0;
 t.mock.method(globalThis,'fetch',async url=>{count++;if(new URL(url).searchParams.get('name')==='Melbourne')throw Error('offline');return Response.json({results:[{name:'Rome',country:'Italy',latitude:41.9,longitude:12.5}]});});
 assert.equal((await searchCities('Rome'))[0].lat,41.9);
 const [offline]=await searchCities('Melbourne');assert.equal(offline.lng,144.9631);assert.equal(offline.label,'Melbourne, Australia');
 assert.equal(count,2);
});
test('forecast requests match selected coordinates and request local time zone',async t=>{t.mock.method(globalThis,'fetch',async url=>{const p=new URL(url).searchParams;assert.equal(p.get('latitude'),'41.9');assert.equal(p.get('longitude'),'12.5');assert.equal(p.get('timezone'),'auto');assert.equal(p.get('forecast_days'),'7');return Response.json({timezone:'Europe/Rome',current:{temperature_2m:12},daily:{time:['2026-12-06']}});});const w=await fetchWeather({lat:41.9,lng:12.5});assert.equal(w.timezone,'Europe/Rome');assert.equal(w.current.temperature,12);await assert.rejects(fetchWeather({lat:200,lng:0}),/valid location/);});

test('Melbourne census fallback supplies clearly marked historical places when live provider fails',async t=>{let count=0;t.mock.method(globalThis,'fetch',async url=>{count++;const u=new URL(url);if(u.hostname==='overpass.private.coffee')return new Response('unavailable',{status:503});assert.equal(u.hostname,'data.melbourne.vic.gov.au');assert.match(u.searchParams.get('where'),/year\(census_year\)=2024/);return Response.json({results:[{trading_name:'Census fixture cafe',business_address:'QA Street',latitude:-37.814,longitude:144.964}]});});const a=await searchPlaces('restaurants',{lat:-37.814,lng:144.964});assert.equal(count,2);assert.equal(a[0].historical,true);assert.match(a[0].source,/2024 census/);assert.equal(a[0].rating,null);});

test('a small Melbourne typo suggests the Australian city before unrelated matches',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({results:[{name:'Melborne',admin1:'Alabama',country:'United States',latitude:33.3,longitude:-86.7}]}));
 const result=await searchCities('melborne');
 assert.equal(result[0].label,'Melbourne, Australia');
 assert.equal(result[0].suggestion,true);
 assert.match(result[1].label,/United States/);
});

test('an empty city response does not pin later retries to the empty cache',async t=>{
 const f=t.mock.method(globalThis,'fetch',async()=>Response.json({results:[]}));
 const signal=new AbortController().signal;
 assert.deepEqual(await searchCities('Quelimane',signal),[]);
 f.mock.mockImplementation(async()=>Response.json({results:[{name:'Quelimane',country:'Mozambique',latitude:-17.88,longitude:36.89}]}));
 assert.equal((await searchCities('Quelimane',signal))[0].label,'Quelimane, Mozambique');
 assert.equal((await searchCities('Quelimane',signal))[0].label,'Quelimane, Mozambique');
 assert.equal(f.mock.callCount(),2);
});
