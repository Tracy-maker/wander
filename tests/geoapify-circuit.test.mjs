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
