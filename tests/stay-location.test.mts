import test from 'node:test';
import assert from 'node:assert/strict';
import {stayLocationResults,searchStayLocations} from '../src/utils/stayLocation.ts';
import type {EventCity} from '../src/utils/eventCities.mjs';
const cities=[
 {name:'Perth, Australia',country:'AU',zone:'Australia/Perth',lat:-31.95,lng:115.86,street:'Hay Street',countryName:'Australia'},
 {name:'Tokyo, Japan',country:'JP',zone:'Asia/Tokyo',lat:35.67,lng:139.76,street:'丸の内',countryName:'日本'},
 {name:'Paris, France',country:'FR',zone:'Europe/Paris',lat:48.85,lng:2.35,street:'Rue de Rivoli',countryName:'France'},
 {name:'Cape Town, South Africa',country:'ZA',zone:'Africa/Johannesburg',lat:-33.92,lng:18.42,street:'Long Street',countryName:'South Africa'},
];
const hotel=(city:typeof cities[number],osm_id:number,overrides:Record<string,unknown>={},lat=city.lat,lng=city.lng)=>({geometry:{type:'Point',coordinates:[lng,lat]},properties:{osm_type:'N',osm_id,osm_key:'tourism',osm_value:'hotel',name:'Same Name Hotel',countrycode:city.country,housenumber:'12',street:city.street,city:city.name.split(',')[0],country:city.countryName,...overrides}});
test('hotel search preserves same-name branches, deduplicates repeat features, and rejects wrong city/country or unverified types across sample regions',()=>{
 for(const c of cities){
  const first=hotel(c,1),second=hotel(c,2,{housenumber:'15'},c.lat+.01),samePoint=hotel(c,3),foreign=hotel(c,4,{countrycode:c.country==='US'?'AU':'US'}),distant=hotel(c,5,{},c.lat+1),untyped=hotel(c,6,{osm_key:'amenity',osm_value:'cafe'}),missingCountry=hotel(c,7,{countrycode:undefined});
  const result=stayLocationResults({features:[first,first,samePoint,second,foreign,distant,untyped,missingCountry]},c,'hotel');
  assert.deepEqual(result.map(r=>r.id),['stay-photon:N:1','stay-photon:N:2'],c.name);
  assert.ok(result.every(r=>r.name==='Same Name Hotel'&&r.address.includes(c.street)));
 }
});
test('address lookup accepts points with house number and street but not road, city or postcode centroids, requires valid OSM identity and country',()=>{
 const c=cities[1];
 const good=hotel(c,1,{osm_key:'place',osm_value:'house',name:undefined}),road=hotel(c,2,{osm_key:'highway',osm_value:'residential',housenumber:undefined}),noNumber=hotel(c,3,{housenumber:''}),wrongCountry=hotel(c,4,{countrycode:'AU'}),malformed=hotel(c,5,{osm_id:'javascript:bad'});
 const result=stayLocationResults({features:[good,road,noNumber,wrongCountry,malformed]},c,'address');
 assert.equal(result.length,1);assert.equal(result[0].name,undefined);assert.deepEqual(result[0].point,{lat:c.lat,lng:c.lng});assert.match(result[0].address,/12 丸の内/);
});
test('single explicit lookup reuses Photon with trip-city bias; sends no booking data; provider failure remains a failure',async()=>{
 const c=cities[2] as EventCity,signal=new AbortController().signal;let requests=0;
 const fake:typeof fetch=async(url,options)=>{requests++;const p=new URL(String(url));assert.equal(p.hostname,'photon.komoot.io');assert.equal(p.searchParams.get('q'),'12 Rue de Rivoli Paris');assert.equal(p.searchParams.get('lat'),String(c.lat));assert.equal(options?.signal,signal);return Response.json({features:[hotel(cities[2],1)]});};
 const r=await searchStayLocations('12 Rue de Rivoli',c,'address',signal,fake);assert.equal(r.length,1);assert.equal(requests,1);
 assert.deepEqual(await searchStayLocations('  ',c,'hotel',signal,fake),[]);assert.equal(requests,1);
 await assert.rejects(searchStayLocations('Hotel',c,'hotel',signal,async()=>new Response('',{status:503})),/unavailable/);
 assert.throws(()=>stayLocationResults({},c,'hotel'),/invalid data/);
});

test('an accommodation-specific search scope is independent of the journey and rejects conflicting country metadata',async()=>{
 const {validatedStaySearchScope,staySearchScopeLabel}=await import('../src/utils/stayLocation.ts');
 const france=cities[2],japan=cities[1];
 assert.equal(validatedStaySearchScope({...france,country:'JP'}),null);
 assert.equal(validatedStaySearchScope({...france,lat:NaN}),null);
 const scope=validatedStaySearchScope({name:'Tokyo',country:'JP',lat:japan.lat,lng:japan.lng})!;
 assert.equal(staySearchScopeLabel(scope),'Tokyo, Japan');
 const fixture=await searchStayLocations('Same Name Hotel',scope,'hotel',new AbortController().signal,async url=>{
  const p=new URL(String(url));assert.equal(p.searchParams.get('q'),'Same Name Hotel Tokyo');assert.equal(p.searchParams.get('lat'),String(japan.lat));
  return Response.json({features:[hotel(france,1),hotel(japan,2)]});
 });
 assert.deepEqual(fixture.map(x=>x.id),['stay-photon:N:2']);
});
