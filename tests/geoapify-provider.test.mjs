import test from 'node:test';
import assert from 'node:assert/strict';
import {geoapifyCredits,geoapifyWaypoints,queryGeoapify} from '../server/geoapify-provider.mjs';

const sample={origin:[47.612,-122.33],waypoints:[[47.617,-122.324]],destination:[47.619,-122.319],
 date:'2026-12-21',time:'23:58',mode:'walk'};
const key='mock-test-key';
const paths=[[[-122.33,47.612],[-122.329,47.613],[-122.324,47.617]],
 [[-122.324,47.617],[-122.32,47.618],[-122.319,47.619]]];
const shape=()=>({
 type:'FeatureCollection',
 features:[{type:'Feature',properties:{mode:'walk',distance_units:'meters',distance:1290,time:500,
  legs:[{distance:760,time:300},{distance:530,time:200}]},
 geometry:{type:'MultiLineString',coordinates:structuredClone(paths)}}]
});

function decode(s) {
 const points=[]; let i=0,lat=0,lon=0;
 function value() {
  let num=0,shift=0;
  while(i<s.length){
   const b=s.charCodeAt(i++)-63;
   num |= (b&31)<<shift;
   if(b<32)return (num&1)?~(num>>>1):num>>>1;
   shift+=5;
  }
  throw Error('Bad polyline');
 }
 while(i<s.length){lat+=value();lon+=value();points.push([lon/1e5,lat/1e5]);}
 return points;
}

test('converts ordered native walk GeoJSON to canonical street evidence, with only requested coordinates sent upstream', async()=>{
 const result=await queryGeoapify({...sample,person:'not sent'}, {apiKey:key,fetcher:async(url,options)=>{
  assert.equal(url.origin,'https://api.geoapify.com');
  assert.equal(url.pathname,'/v1/routing');
  assert.deepEqual(Object.fromEntries(url.searchParams),{
   waypoints:'47.612,-122.33|47.617,-122.324|47.619,-122.319',
   mode:'walk',units:'metric',format:'geojson',apiKey:key
  });
  assert.equal(options.redirect,'error'); assert.equal(options.cache,'no-store');
  return Response.json(shape());
 }});
 const {result:evidence,actualCredits,upstreamStatus}=result;
 assert.equal(actualCredits,2);
 assert.equal(upstreamStatus,200);
 assert.equal(evidence.status,'ok'); assert.equal(evidence.region,'geoapify');
 assert.equal(evidence.coverage,'network'); assert.equal(evidence.realtime,false);
 assert.equal(evidence.routes[0].totalSeconds,500);
 assert.equal(evidence.routes[0].totalDistanceMeters,1290);
 assert.equal(evidence.routes[0].arriveAt,'2026-12-22T00:06:20');
 for(const [i, leg] of evidence.routes[0].legs.entries()){
  assert.equal(leg.mode,'WALK');
  assert.equal(leg.geometrySource,'street_network');
  assert.deepEqual(decode(leg.legGeometry.points),paths[i]);
 }
 assert.equal(evidence.routes[0].legs[0].distance,760);
 assert.equal(evidence.routes[0].legs[1].start.scheduledTime,'2026-12-22T00:03:00');
 assert.ok(!JSON.stringify(result).includes(key));
});

test('uses drive mode and actual credits use hops plus every completed 500 km',async()=>{
 const value=shape();const properties=value.features[0].properties;
 properties.mode='drive';properties.distance=1_026_033;
 properties.legs[0].distance=600_000;properties.legs[1].distance=426_033;
 const {result,actualCredits}=await queryGeoapify({...sample,mode:'car'},{
  apiKey:key,fetcher:async(url)=>{assert.equal(url.searchParams.get('mode'),'drive');return Response.json(value)}
 });
 assert.equal(actualCredits,4); assert.equal(result.routes[0].legs[0].mode,'CAR');
 assert.deepEqual([499_999,500_000,999_999,1_000_000].map(n=>geoapifyCredits(2,n)),[2,3,3,4]);
 assert.equal(geoapifyCredits(0,1),null);assert.equal(geoapifyCredits(1,Infinity),null);
});

test('rejects unsupported transit, surplus stops, invalid coordinates and time without calling upstream', async()=>{
 const bad=[{mode:'transit'},{waypoints:Array(9).fill(sample.origin)},{waypoints:null},{origin:[90,181]},{date:'2026-02-30'}];
 for(const patch of bad){
  const result=await queryGeoapify({...sample,...patch},{apiKey:key,fetcher:async()=>assert.fail('disallowed request')});
  assert.equal(result.result.status,'unavailable'); assert.equal(result.actualCredits,null); assert.equal(result.upstreamStatus,null);
 }
 assert.deepEqual(geoapifyWaypoints({...sample,waypoints:undefined}),[sample.origin,sample.destination]);
});

test('rejects missing, reordered, distant, malformed, degenerate or inconsistent path data',async()=>{
 const broken=[
  v=>v.features.length=0,
  v=>v.features[0].geometry.coordinates.reverse(),
  v=>v.features[0].geometry.coordinates[0][0]=[-124,47],
  v=>v.features[0].geometry.coordinates[1][1]=[1],
  v=>v.features[0].geometry.coordinates[0]=[paths[0][0],paths[0][0]],
  v=>v.features[0].properties.mode='drive',
  v=>v.features[0].properties.legs[0].distance=0,
  v=>v.features[0].properties.legs[1].time=10,
  v=>v.features[0].properties.distance_units='miles'
 ];
 for(const [index,change] of broken.entries()){
  const value=shape(); change(value);
  const result=await queryGeoapify(sample,{apiKey:key,fetcher:async()=>Response.json(value)});
  assert.deepEqual(result,{result:{status:'no_verified_route',routes:[]},actualCredits:[1,2,3,4,7].includes(index)?2:null,upstreamStatus:200});
 }
});

test('429, large payload, and thrown errors expose no secret and cannot refund uncertain credits',async()=>{
 for(const fetcher of [
  async()=>new Response(key,{status:429}),
  async()=>new Response('x'.repeat(451_000)),
  async()=>{throw Error('request to https://api.geoapify.com/?apiKey='+key)}
 ]){
  const result=await queryGeoapify(sample,{apiKey:key,fetcher});
  assert.equal(result.actualCredits,null);assert.deepEqual(result.result.routes,[]);
  assert.ok(!JSON.stringify(result).includes(key));
 }
});

test('official transit profile requires boarding evidence; returns a provider path without invented schedules',async()=>{
 const value=shape(),props=value.features[0].properties;
 props.mode='transit';props.distance=760;props.time=300;
 props.legs=[{distance:760,time:300,steps:[{from_index:0,to_index:2,instruction:{type:'Transit',text:'Take the train'}}]}];
 value.features[0].geometry.coordinates=[paths[0]];
 const input={...sample,waypoints:undefined,destination:sample.waypoints[0],mode:'transit'};
 const fetcher=async url=>{
  assert.equal(url.searchParams.get('mode'),'transit');
  assert.equal(url.searchParams.get('details'),'instruction_details');
  assert.equal(url.searchParams.has('departure_time'),false);
  return Response.json(value);
 };
 const {result,actualCredits}=await queryGeoapify(input,{apiKey:key,fetcher});
 assert.equal(result.status,'ok');assert.equal(actualCredits,1);
 assert.equal(result.scheduleBased,false);
 const route=result.routes[0];
 assert.equal(route.arriveAt,undefined);assert.equal(route.leaveAt,undefined);
 assert.equal(route.legs[0].start,undefined);
 assert.equal(route.transferCount,undefined);
 assert.equal(route.legs[0].geometrySource,'transit_provider');
 assert.deepEqual(route.legs[0].transitInstructions,['Take the train']);
 props.legs[0].steps[0].instruction.type='Straight';
 const rejected=await queryGeoapify(input,{apiKey:key,fetcher});
 assert.equal(rejected.result.status,'no_verified_route');assert.equal(rejected.actualCredits,1);
});
