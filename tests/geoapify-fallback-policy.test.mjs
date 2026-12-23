import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateGeoapifyReservation, fallbackViaGeoapify, geoapifyCapability, geoapifyConfig} from '../server/geoapify-fallback.mjs';

const body={origin:[47.612,-122.33],destination:[47.617,-122.324],date:'2026-12-21',time:'09:00',mode:'walk'};
const mock=(overrides={})=>{
 const calls=[];
 const quota={
  reserve:async(...args)=>{calls.push(['reserve',...args]);return {}},
  isFresh:()=>true,
  settle:async(_permit,actual)=>{calls.push(['settle',actual]);return true},
  settleAndPause:async(_permit,actual)=>{calls.push(['settle-pause',actual]);return true},
  suspend:async()=>{calls.push(['suspend']);return true},
  settleUncertain:async(_permit,kind)=>{calls.push(['settle-uncertain',kind]);return 'cooldown'},
  ...overrides
 };
 return {calls,config:{pilot:false,apiKey:'fake',account:'test-'+Math.random(),quota}};
};
const result=(metres=760)=>Response.json({
 type:'FeatureCollection',features:[{type:'Feature',properties:{mode:'walk',distance_units:'meters',distance:metres,time:300,legs:[{distance:metres,time:300}]},
 geometry:{type:'MultiLineString',coordinates:[[[-122.33,47.612],[-122.324,47.617]]]}}]
});
const soon=()=>performance.now()+10_000;

test('reservation is an estimate; short-pair eligibility is kept for the controlled pilot',()=>{
 assert.deepEqual(estimateGeoapifyReservation([body.origin,body.destination]),{credits:2,conservativeEligible:true});
 const distant=estimateGeoapifyReservation([body.origin,[35.6,139.7]]);
 assert.equal(distant.conservativeEligible,false);assert.ok(distant.credits>2);
 assert.equal(estimateGeoapifyReservation([body.origin,body.destination,body.origin]).conservativeEligible,false);
 assert.equal(estimateGeoapifyReservation([body.origin,body.origin]).conservativeEligible,false);
});

test('pilot is never advertised and normal traffic needs explicit checked configuration',()=>{
 assert.equal(geoapifyCapability({pilot:true}),undefined);
 assert.deepEqual(geoapifyCapability({pilot:false}),{maxWaypoints:10});
 assert.equal(geoapifyConfig({VERCEL_ENV:'production',GEOAPIFY_API_KEY:'secret'}),null);
 assert.equal(geoapifyConfig({VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation',
  GEOAPIFY_API_KEY:'secret',GEOAPIFY_PREVIEW_ROUTING_ENABLED:'true',GEOAPIFY_FREE_ACCOUNT_CONFIRMED:'true'}),null);
});

test('operator pilot rejects distant and multi-stop calls and settles its actual credits once',async()=>{
 const {calls,config}=mock();config.pilot=true;config.pilotStep=1;let reported;config.onPilotOutcome=value=>{reported=value;};
 const never=async()=>assert.fail('governor must not contact vendor');
 for(const patch of [{destination:[35.6,139.7]},{waypoints:[body.destination]}])
  assert.equal(await fallbackViaGeoapify(config,{...body,...patch},soon(),never),null);
 assert.deepEqual(calls,[]);
 const ok=await fallbackViaGeoapify(config,body,soon(),async()=>result());
 assert.equal(ok?.status,'ok');assert.deepEqual(reported,{outcome:'verified',reserved:2,actualCredits:1,settled:true});
 assert.equal(calls[0][1],2);
 assert.deepEqual(calls[0][3],{retryRate:false,reportDailyLimit:true,conservativeEligible:true,pilot:true,pilotStep:1});
 assert.deepEqual(calls[1],['settle',1]);
});

test('verified overrun is metered rather than refunded, and no overrun geometry is published',async()=>{
 const {calls,config}=mock();
 assert.equal(await fallbackViaGeoapify(config,body,soon(),async()=>result(1_000_001)),null);
 assert.equal(calls[0][1],2);
 assert.deepEqual(calls[1],['settle-pause',3]);
});

test('unknown dispatched road charges use bounded circuit; credential/payment errors remain hard-stopped',async()=>{
 for(const [fetcher,expected] of [[async()=>Response.json({fake:true}),['settle-uncertain','temporary']],
  [async()=>new Response('',{status:402}),['suspend']],
  [async()=>new Response('',{status:401}),['suspend']],
  [async()=>new Response('',{status:403}),['suspend']],
  [async()=>new Response('',{status:404}),['suspend']],
  [async()=>Response.json({statusCode:403,message:'never print'}),['suspend']],
  [async()=>new Response('',{status:400}),['settle-uncertain','temporary']],
  [async()=>new Response('',{status:429}),['settle-uncertain','temporary']],
  [async()=>{throw Error('unavailable')},['settle-uncertain','temporary']]]){
  const {calls,config}=mock();
  assert.equal(await fallbackViaGeoapify(config,body,soon(),fetcher),null);
  assert.equal(calls[0][3].uncertainRiskCredits,50);
  assert.deepEqual(calls[1],expected);
 }
});

test('one-credit but exceptional pilot detours pause the next numbered call',async()=>{
 const {calls,config}=mock();
 config.pilot=true;config.pilotStep=1;let reported;config.onPilotOutcome=info=>{reported=info;};
 assert.equal(await fallbackViaGeoapify(config,body,soon(),async()=>result(21_000)),null);
 assert.deepEqual(calls[1],['settle-pause',1]);
 assert.equal(reported?.outcome,'pilot-anomaly-paused');
});

test('metered road geometry gap uses full reservation without stopping other routes; unknown/overrun still stop',async()=>{
 const {calls,config}=mock();
 const badShape=await result().json();
 badShape.features[0].geometry.coordinates[0][1]=[-123,48];
 const gap=await fallbackViaGeoapify(config,body,soon(),async()=>Response.json(badShape));
 assert.deepEqual(gap,{status:'no_verified_route',routes:[]});
 assert.deepEqual(calls.map(row=>row[0]),['reserve','settle']);
 assert.deepEqual(calls[1],['settle',2],'no credit refund for a rejected shape');
 const safe=await fallbackViaGeoapify(config,{...body,destination:[47.618,-122.324]},soon(),async()=>result());
 assert.equal(safe?.status,'ok');
 assert.equal(calls.at(-1)[0],'settle');
});
