import test from 'node:test';
import assert from 'node:assert/strict';
import {createGeoapifyQuota,GEOAPIFY_DAILY_LIMIT} from '../server/geoapify-quota.mjs';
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

test('a documented road rejection is scoped, conservatively debited, and cached across clocks, while other roads still resolve',async()=>{
 const ledger=[],vendor=[];
 const rejected=new Set();
 let used=100,pending=0;
 const env={GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'true',GEOAPIFY_QUOTA_ACCOUNT:'route-rejected-fixture',GEOAPIFY_QUOTA_REDIS_URL:'https://example.upstash.io',GEOAPIFY_QUOTA_REDIS_TOKEN:'fixture-token-not-real'};
 const fetchLedger=async(_url,init)=>{
  const c=JSON.parse(init.body);ledger.push(c);
  assert.equal(c[9],2850);
  if(c[6]==='reserve'){
   if(rejected.has(c[5]))return Response.json({result:6});
   if(used+c[8]+c[18]>c[9])return Response.json({result:3});
   assert.equal(pending,0);pending=c[8];used+=pending;return Response.json({result:1});
  }
  if(c[6]==='settle-uncertain'){
   assert.equal(c[19],'route-rejected');assert.equal(c[8],pending+50);
   used+=50;pending=0;rejected.add(c[5]);return Response.json({result:6});
  }
  assert.equal(c[6],'settle');used+=c[8]-pending;pending=0;return Response.json({result:1});
 };
 const cfg=()=>({apiKey:'synthetic-not-real',account:'route-rejected-fixture',pilot:false,quota:createGeoapifyQuota({env,fetchImpl:fetchLedger})});
 const deadline=()=>performance.now()+20000;
 const stops=Array.from({length:7},(_,i)=>[1.28+i*.001,103.85+i*.001]);
 const body={origin:stops[0],destination:stops.at(-1),waypoints:stops.slice(1,-1),date:'2027-03-20',time:'09:00',mode:'car'};
 const reject=async()=>{vendor.push('rejected');return Response.json({statusCode:400,message:'No suitable edges near location. Fixture only'}, {status:400})};
 const known=await fallbackViaGeoapify(cfg(),body,deadline(),reject);
 assert.deepEqual(known,{status:'no_verified_route',routes:[]});
 assert.equal(used,162,'all 12 reserved credits plus 50 remain debited, not measured');
 assert.equal(ledger.length,2);
 let result=await fallbackViaGeoapify(cfg(),body,deadline(),()=>assert.fail('same exact memo must not reserve or dispatch'));
 assert.deepEqual(result,known);assert.equal(ledger.length,2);
 result=await fallbackViaGeoapify(cfg(),{...body,time:'11:00'},deadline(),()=>assert.fail('shared road fingerprint must not dispatch for departure-time changes'));
 assert.deepEqual(result,known);assert.equal(ledger.length,3);
 const verify=async(url)=>{
  const u=new URL(url),points=u.searchParams.get('waypoints').split('|').map(p=>p.split(',').map(Number).reverse()),hops=points.length-1;
  vendor.push(u.searchParams.get('mode'));
  return Response.json({type:'FeatureCollection',features:[{type:'Feature',properties:{mode:u.searchParams.get('mode'),distance_units:'meters',distance:hops*300,time:hops*60,legs:Array.from({length:hops},()=>({distance:300,time:60}))},geometry:{type:'MultiLineString',coordinates:points.slice(1).map((p,i)=>[points[i],p])}}]});
 };
 assert.equal((await fallbackViaGeoapify(cfg(),{...body,mode:'walk'},deadline(),verify)).status,'ok');
 assert.equal((await fallbackViaGeoapify(cfg(),{...body,destination:[1.29,103.86]},deadline(),verify)).status,'ok');
 assert.equal((await fallbackViaGeoapify(cfg(),{...body,origin:[48.85,2.35],destination:[48.86,2.36],waypoints:undefined},deadline(),verify)).status,'ok');
 assert.deepEqual(vendor,['rejected','walk','drive','drive']);
 used=2849;
 assert.equal(await fallbackViaGeoapify(cfg(),{...body,time:'12:00',destination:[1.3,103.87]},deadline(),()=>assert.fail('daily limit cannot dispatch')),GEOAPIFY_DAILY_LIMIT);
 assert.doesNotMatch(JSON.stringify(known),/credits|diagnostic|upstreamStatus|Fixture/i);
});

test('documented rejection without an affirmative scoped settlement remains unavailable',async()=>{
 const env={GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'true',GEOAPIFY_QUOTA_ACCOUNT:'fixture-reject-paused',GEOAPIFY_QUOTA_REDIS_URL:'https://example.upstash.io',GEOAPIFY_QUOTA_REDIS_TOKEN:'fixture-token-not-real'};
 const body={origin:[1.3,103.8],destination:[1.31,103.81],date:'2027-03-20',time:'09:00',mode:'car'};
 for(const decision of [0,4,null]){
  const commands=[];
  const quota=createGeoapifyQuota({env,fetchImpl:async(_url,init)=>{const c=JSON.parse(init.body);commands.push(c);return decision===null&&c[6]!=='reserve'?new Response('',{status:503}):Response.json({result:c[6]==='reserve'?1:decision});}});
  const result=await fallbackViaGeoapify({apiKey:'synthetic',account:'fixture-reject-'+String(decision),pilot:false,quota},body,performance.now()+20000,async()=>Response.json({statusCode:400,message:'No suitable edges near location'},{status:400}));
  assert.equal(result,null,'no negative evidence without durable acknowledgement');
  assert.equal(commands[1][19],'route-rejected');assert.equal(commands[1][8],52);
  if(decision===null)assert.deepEqual(commands[1],commands[2],'retry only exact owned settlement');
 }
});
