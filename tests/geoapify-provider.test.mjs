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

test('invalid paths never become a complete route; preserve only individually checked billable positions',async()=>{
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
  const single=[2,3,4].includes(index);
  assert.equal(result.actualCredits,[1,2,3,4,7].includes(index)?2:null);
  assert.equal(result.upstreamStatus,200);
  assert.equal(result.result.status,single?'partial':'no_verified_route');
  assert.deepEqual(result.result.routes,[]);
  if(single){
   const failing=index===3?1:0;
   const segments=result.result.segments;
   assert.deepEqual(segments[failing],{index:failing,status:'no_verified_route'});
   assert.equal(segments[1-failing].index,1-failing);
   assert.deepEqual(decode(segments[1-failing].route.legs[0].legGeometry.points),paths[1-failing]);
  }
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


test('native Singapore seven-stop driving returns independently snapped real segments and full reconciled credits',async()=>{
 const sg=Array.from({length:7},(_,i)=>[1.29+i*.002,103.85+i*.002]);
 const coords=sg.slice(1).map(([lat,lon],i)=>[
  [sg[i][1],sg[i][0]],[sg[i][1]+.001,lat-.00025],[lon,lat]
 ]);
 const input={origin:sg[0],waypoints:sg.slice(1,6),destination:sg[6],date:'2026-12-22',time:'09:00',mode:'car'};
 const value={type:'FeatureCollection',features:[{type:'Feature',
  properties:{mode:'drive',distance_units:'meters',distance:1800,time:360,legs:Array.from({length:6},()=>({time:60,distance:300}))},
  geometry:{type:'MultiLineString',coordinates:coords.map((line,i)=>i===3?null:line)}
 }]};
 const fetcher=async url=>{assert.equal(url.searchParams.get('mode'),'drive');return Response.json(value)};
 const {result,actualCredits}=await queryGeoapify(input,{apiKey:key,fetcher});
 assert.equal(actualCredits,6);
 assert.equal(result.status,'partial');
 assert.equal(result.region,'geoapify');
 assert.deepEqual(result.routes,[]);
 assert.equal(result.totalSeconds,undefined);
 assert.equal(result.totalDistanceMeters,undefined);
 for(const [i,row] of result.segments.entries()){
  assert.equal(row.index,i);
  if(i===3)assert.deepEqual(row,{index:i,status:'no_verified_route'});
  else{
   assert.equal(row.status,'ok');
   assert.equal(row.region,'geoapify');
   assert.equal(row.route.totalSeconds,60);
   assert.equal(row.route.arriveAt,undefined);
   assert.equal(row.route.legs[0].start,undefined);
   assert.equal(row.route.legs[0].mode,'CAR');
   assert.equal(row.route.legs[0].geometrySource,'street_network');
   assert.deepEqual(decode(row.route.legs[0].legGeometry.points),coords[i].map(point=>point.map(n=>Number(n.toFixed(5)))));
  }
 }
 // A missing indexed member loses proof of correspondence, unlike an
 // explicit null placeholder. Invalid full billing metadata never publishes.
 value.features[0].geometry.coordinates.splice(3,1);
 let invalid=await queryGeoapify(input,{apiKey:key,fetcher});
 assert.deepEqual(invalid.result,{status:'no_verified_route',routes:[]});
 assert.equal(invalid.actualCredits,6);
 value.features[0].geometry.coordinates.splice(3,0,null);
 value.features[0].properties.distance=7000;
 invalid=await queryGeoapify(input,{apiKey:key,fetcher});
 assert.equal(invalid.actualCredits,null);
 assert.deepEqual(invalid.result,{status:'no_verified_route',routes:[]});
});

test('a wrapped authorization or payment/config error remains explicitly distinguishable and unmetered',async()=>{
 const response=await queryGeoapify(sample,{apiKey:key,fetcher:async()=>Response.json({statusCode:403,message:key})});
 assert.equal(response.upstreamStatus,200);
 assert.equal(response.actualCredits,null);
 assert.equal(response.diagnostic.reason,'provider_auth_or_config');
 assert.doesNotMatch(JSON.stringify(response),/mock-test-key/);
});

test('documented supplier HTTP 400 categories are distinguished globally without disclosing payload or claiming a charge',async()=>{
 const messages=[
  ['No suitable edges near location. Please check waypoint coordinate order (lat/lon).','provider_no_nearby_edge','no_verified_route'],
  ['No path could be found for input','provider_no_connection','no_verified_route'],
  ['Locations are in unconnected regions. Please check waypoint coordinate order (lat/lon).','provider_no_connection','no_verified_route'],
  ['Too long distance between locations. Distance should not exceed 300000 meters','provider_distance_limit','no_verified_route'],
  ['Failed to parse location','provider_rejected_input','unavailable'],
  ['"waypoints[0]" does not match any of the allowed types','provider_rejected_input','unavailable'],
  ['some undocumented supplier error','http_error','unavailable']
 ];
 for(const [message,reason,status] of messages){
  let called=0;
  const result=await queryGeoapify(sample,{apiKey:key,fetcher:async()=>{
   called++;
   return Response.json({statusCode:400,error:'Bad Request',message:message+' '+key},{status:400});
  }});
  assert.equal(called,1);
  assert.equal(result.upstreamStatus,400);
  assert.equal(result.actualCredits,null);
  assert.equal(result.diagnostic.reason,reason);
  assert.deepEqual(result.result,{status,routes:[]});
  assert.ok(!JSON.stringify(result).includes(key));
  assert.ok(!JSON.stringify(result).includes(message));
 }
 const invalidEnvelope=await queryGeoapify(sample,{apiKey:key,fetcher:async()=>Response.json({
  statusCode:429,message:'No path could be found for input'
 },{status:400})});
 assert.equal(invalidEnvelope.diagnostic.reason,'http_error');
});
