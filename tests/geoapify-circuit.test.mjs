import test from 'node:test';
import assert from 'node:assert/strict';
import {createGeoapifyQuota} from '../server/geoapify-quota.mjs';
import {fallbackViaGeoapify} from '../server/geoapify-fallback.mjs';

test('normal unknown supplier response yields no fabricated route, no second dispatch, and valid risk command; next city stays blocked until backend admits',async()=>{
 const ledger=[],vendor=[];
 const choices=[1,5,0,1,1];
 const env={GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'true',GEOAPIFY_QUOTA_ACCOUNT:'fixture',GEOAPIFY_QUOTA_REDIS_URL:'https://example.upstash.io',GEOAPIFY_QUOTA_REDIS_TOKEN:'fixture-token-not-real'};
 const quota=createGeoapifyQuota({env,fetchImpl:async(_url,init)=>{ledger.push(JSON.parse(init.body));return Response.json({result:choices.shift()});}});
 const cfg={apiKey:'synthetic-not-real',account:'fixture-recovery',pilot:false,quota};
 const body={origin:[1.3,103.8],destination:[1.31,103.81],date:'2026-12-23',time:'09:00',mode:'walk'};
 const unavailable=async()=>{vendor.push('unknown');return new Response('',{status:400});};
 const deadline=()=>performance.now()+20000;
 assert.equal(await fallbackViaGeoapify(cfg,body,deadline(),unavailable),null);
 const second={...body,origin:[48.85,2.35],destination:[48.86,2.36]};
 assert.equal(await fallbackViaGeoapify(cfg,second,deadline(),()=>assert.fail('cooldown must not dispatch')),null);
 const response=await fallbackViaGeoapify(cfg,second,deadline(),async()=>{
  vendor.push('verified');
  return Response.json({type:'FeatureCollection',features:[{type:'Feature',
   properties:{mode:'walk',distance_units:'meters',distance:1100,time:600,legs:[{distance:1100,time:600}]},
   geometry:{type:'MultiLineString',coordinates:[[[2.35,48.85],[2.36,48.86]]]}}]});
 });
 assert.equal(response.status,'ok');
 assert.deepEqual(vendor,['unknown','verified']);
 assert.deepEqual(ledger.map(c=>[c[6],c[8]]),[['reserve',2],['settle-uncertain',52],['reserve',2],['reserve',2],['settle',1]]);
 assert.doesNotMatch(JSON.stringify(response),/synthetic|credits|diagnostic|upstreamStatus/i);
});

test('six cities and two different callers use one shared accounting key; cached evidence survives the daily stop',async()=>{
 const ledger=[],supplier=[];
 let used=2700, pending=0, decision=1;
 const env={GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'true',GEOAPIFY_QUOTA_ACCOUNT:'six-cities-fixture',GEOAPIFY_QUOTA_REDIS_URL:'https://example.upstash.io',GEOAPIFY_QUOTA_REDIS_TOKEN:'fixture-token-not-real'};
 const fetchLedger=async(_url,init)=>{
  const c=JSON.parse(init.body);ledger.push(c);
  if(c[6]==='reserve'){
   assert.equal(c[9],2850);assert.equal(c[14],2850);
   if(decision===3||used+c[8]+c[18]>c[9])return Response.json({result:3});
   assert.equal(pending,0);
   pending=c[8];used+=pending;return Response.json({result:1});
  }
  assert.equal(c[6],'settle');used+=c[8]-pending;pending=0;return Response.json({result:1});
 };
 const locations=[[-37.815,144.965],[35.68,139.76],[41.90,12.49],[38.91,121.62],[1.29,103.85],[-6.81,39.28]];
 const cfg=()=>({apiKey:'synthetic-six-cities',account:'six-cities-fixture',pilot:false,quota:createGeoapifyQuota({env,fetchImpl:fetchLedger})});
 const bodies=locations.map((origin,i)=>({origin,destination:[origin[0]+0.025,origin[1]+0.025],mode:i%2?'car':'walk',date:'2027-01-03',time:'09:00'}));
 const vendor=async(url)=>{
  const u=new URL(url),points=u.searchParams.get('waypoints').split('|').map(p=>p.split(',').map(Number).reverse());
  supplier.push(u.searchParams.get('mode'));
  return Response.json({type:'FeatureCollection',features:[{type:'Feature',properties:{mode:u.searchParams.get('mode'),distance_units:'meters',distance:4100,time:900,legs:[{distance:4100,time:900}]},geometry:{type:'MultiLineString',coordinates:[points]}}]});
 };
 for(const body of bodies){
  const r=await fallbackViaGeoapify(cfg(),body,performance.now()+20000,vendor);
  assert.equal(r?.status,'ok');
 }
 assert.equal(used,2706);
 assert.equal(supplier.length,6);
 assert.equal(new Set(ledger.map(c=>c[3])).size,1,'one exact account hash across cities and callers');
 decision=3;
 const cached=await fallbackViaGeoapify(cfg(),bodies[0],performance.now()+20000,()=>assert.fail('cached result must not hit vendor or reserve again'));
 assert.equal(cached.status,'ok');assert.equal(ledger.length,12);
 const denied=await fallbackViaGeoapify(cfg(),{...bodies[0],time:'10:00'},performance.now()+20000,()=>assert.fail('daily denial must never hit supplier'));
 assert.equal(typeof denied,'symbol');
 assert.equal(supplier.length,6);
});
