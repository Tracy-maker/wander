import test from 'node:test';
import assert from 'node:assert/strict';
import {pilotOptions,runPilot} from '../scripts/run-geoapify-preview-pilot.mjs';

const sha='a'.repeat(40);
const env={
 VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation',VERCEL_GIT_COMMIT_SHA:sha,
 GEOAPIFY_PILOT_BUILD_SHA:sha,GEOAPIFY_PREVIEW_PILOT_ENABLED:'true',
 GEOAPIFY_FREE_ACCOUNT_CONFIRMED:'true',GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'true',
 GEOAPIFY_QUOTA_ACCOUNT:'wanderwhiz-quota',GEOAPIFY_PILOT_STEP:'1',GEOAPIFY_PILOT_OBSERVED_CREDITS:'0',
 GEOAPIFY_PILOT_UTC_DATE:'2026-12-20',GEOAPIFY_PILOT_PUBLIC_PINS:'[[-33.87,151.20],[-33.875,151.205]]',
 GEOAPIFY_QUOTA_REDIS_URL:'https://example.upstash.io',GEOAPIFY_QUOTA_REDIS_TOKEN:'synthetic-value-never-real',
 GEOAPIFY_API_KEY:'synthetic-route-key',
};

test('build-only pilot is inactive without exact named Preview commit, no-card approval, and a short pair',async()=>{
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_GIT_COMMIT_REF:'another'},
  {VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'false'},
  {GEOAPIFY_FREE_ACCOUNT_CONFIRMED:'false'},{GEOAPIFY_PILOT_STEP:'11'},
  {GEOAPIFY_PILOT_OBSERVED_CREDITS:'2'},{GEOAPIFY_PILOT_UTC_DATE:'2026-02-30'},
  {GEOAPIFY_PREVIEW_ROUTING_ENABLED:'true'},
  {GEOAPIFY_PILOT_PUBLIC_PINS:'[[-33.87,151.20],[-36,151.20]]'}]){
  assert.equal(pilotOptions({...env,...patch}),null);
  await runPilot({...env,...patch},async()=>assert.fail('inactive build accessed network'));
 }
 assert.equal(pilotOptions(env)?.body.mode,'walk');
 assert.equal(pilotOptions({...env,GEOAPIFY_PILOT_OBSERVED_CREDITS:'1'})?.observed,1);
 const second=pilotOptions({...env,GEOAPIFY_PILOT_STEP:'2',GEOAPIFY_PILOT_OBSERVED_CREDITS:'1'});
 assert.deepEqual([second?.city,second?.body.mode],['sydney','car']);
});

test('dashboard mismatch prevents provider traffic',async()=>{
 const calls=[], logs=[];
 await runPilot(env,async(url,{body})=>{
  calls.push([new URL(url).hostname,JSON.parse(body).at(-2)]);
  return Response.json({result:0});
 },line=>logs.push(line));
 assert.deepEqual(calls,[['example.upstash.io',0]]);
 assert.deepEqual(logs,['WANDER_GEO_PILOT blocked dashboard-reconciliation']);
});

test('qualified pilot admits only the requested numbered permit and reports safe settlement',async()=>{
 const calls=[], logs=[];
 const body=pilotOptions(env).body;
 await runPilot(env,async(url,opts)=>{
  const u=new URL(url);
  if(u.hostname==='example.upstash.io'){
   const argv=JSON.parse(opts.body);
   calls.push(argv[2]===1?'reconcile':argv[6]);
   if(argv[6]==='reserve')assert.deepEqual(argv.slice(-4),['1',1,0,'']);
   return Response.json({result:1});
  }
  assert.equal(u.hostname,'api.geoapify.com');
  calls.push('one-route');
  return Response.json({type:'FeatureCollection',features:[{type:'Feature',
    properties:{mode:'walk',distance_units:'meters',distance:800,time:500,legs:[{distance:800,time:500}]},
    geometry:{type:'MultiLineString',coordinates:[[body.origin.slice().reverse(),body.destination.slice().reverse()]]}}]});
 },line=>logs.push(line));
 assert.deepEqual(calls,['reconcile','reserve','one-route','settle']);
 assert.equal(logs.length,1);
 assert.doesNotMatch(logs[0],/synthetic|upstash|151\.20/);
 assert.deepEqual(JSON.parse(logs[0].slice('WANDER_GEO_PILOT '.length)),{
  step:1,city:'sydney',mode:'walk',route:'verified',km:0.8,actual:1,settled:true,outcome:'verified'});
});
