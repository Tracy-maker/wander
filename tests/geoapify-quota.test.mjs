import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeoapifyQuota, GEOAPIFY_DAILY_CREDIT_LIMIT } from '../server/geoapify-quota.mjs';

const env = {
 GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'true',
 GEOAPIFY_QUOTA_ACCOUNT:'preview-qa',
 GEOAPIFY_QUOTA_REDIS_URL:'https://example.upstash.io',
 GEOAPIFY_QUOTA_REDIS_TOKEN:'test-token-never-real'
};
const ok = (result=1) => new Response(JSON.stringify({result}));
const fingerprint = 'c'.repeat(64);

test('require dedicated account and allow only a bare HTTPS Upstash REST origin',()=>{
 for(const patch of [{GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'false'},{GEOAPIFY_QUOTA_ACCOUNT:''},
  {GEOAPIFY_QUOTA_REDIS_TOKEN:'short'},{GEOAPIFY_QUOTA_REDIS_URL:'https://example.com'},
  {GEOAPIFY_QUOTA_REDIS_URL:'http://example.upstash.io'},{GEOAPIFY_QUOTA_REDIS_URL:'https://example.upstash.io/capture'}]){
  assert.equal(createGeoapifyQuota({env:{...env,...patch}}),null);
 }
 assert.ok(createGeoapifyQuota({env}));
});

test('reserve actual upper-bound credits, deduplicate by digest, settle once and never include credentials in commands',async()=>{
 const calls=[];
 const guard=createGeoapifyQuota({env,fetchImpl:async (url,opts)=>{
  calls.push([url,opts,JSON.parse(opts.body)]);
  return ok();
 }});
 assert.equal(await guard.reserve(0),null);
 assert.equal(await guard.reserve(2851),null);
 assert.equal(await guard.reserve(2,'lat,lon'),null);
 const permit=await guard.reserve(10,fingerprint);
 assert.ok(permit && guard.isFresh(permit));
 assert.ok(await guard.settle(permit,4));
 assert.equal(await guard.settle(permit,4),false);
 assert.equal(guard.isFresh(permit),false);
 assert.equal(calls.length,2);
 for(const [url,opts,command] of calls){
  assert.equal(url,'https://example.upstash.io/');
  assert.equal(opts.cache,'no-store');
  assert.equal(opts.redirect,'error');
  assert.equal(opts.headers.Authorization,'Bearer test-token-never-real');
  assert.ok(!opts.body.includes(env.GEOAPIFY_QUOTA_REDIS_TOKEN));
  assert.deepEqual(command.slice(0,1),['EVAL']);
  assert.equal(command[3],'{wanderwhiz:geoapify:preview-qa}:state:v1');
  assert.equal(command[5],'{wanderwhiz:geoapify:preview-qa}:d:'+fingerprint);
  assert.equal(command[9],GEOAPIFY_DAILY_CREDIT_LIMIT);
  assert.equal(command[10],500);
 }
 assert.equal(calls[0][2][6],'reserve');
 assert.equal(calls[0][2][8],10);
 assert.equal(calls[1][2][6],'settle');
 assert.equal(calls[1][2][8],4);
 assert.equal(calls[0][2][4],calls[1][2][4]);
});

test('fail closed on backend rejection, timeout, invalid acknowledgement and stale permits',async()=>{
 for(const fetchImpl of [
  async()=>ok(0),async()=>ok('1'),async()=>new Response('{}',{status:429}),async()=>new Response('oops'),
  async()=>new Response('{"result":1,"error":"wrong"}'),async()=>{throw new Error('simulated timeout');}
 ]){
  const guard=createGeoapifyQuota({env,fetchImpl});
  assert.equal(await guard.reserve(1),null);
 }
 let now=0;
 const guard=createGeoapifyQuota({env,monotonicNow:()=>now,fetchImpl:async()=>{now+=401;return ok();}});
 assert.equal(await guard.reserve(1),null);
});

test('the quota backend mediates separate instances; an ambiguity is never a refund',async()=>{
 let issued=0;
 const fakeAtomicStore=async (_url,opts)=>{
  const [, , , , , , action,,credits,limit]=JSON.parse(opts.body);
  const allowed=action==='reserve' && issued+credits<=limit;
  if(allowed)issued+=credits;
  return ok(Number(allowed));
 };
 const instances=Array.from({length:50},()=>createGeoapifyQuota({env,fetchImpl:fakeAtomicStore}));
 const results=await Promise.all(instances.map(instance=>instance.reserve(60)));
 assert.equal(results.filter(Boolean).length,47);
 assert.equal(issued,2820);
 assert.equal(await instances[0].reserve(31),null);
});

test('suspend forwards a shared daily stop and cannot recycle the same permit',async()=>{
 const actions=[];
 const guard=createGeoapifyQuota({env,fetchImpl:async (_url,opts)=>{
  actions.push(JSON.parse(opts.body)[6]);
  return ok();
 }});
 const permit=await guard.reserve(1);
 assert.ok(await guard.suspend(permit));
 assert.equal(await guard.suspend(permit),false);
 assert.equal(await guard.settle(permit,1),false);
 assert.deepEqual(actions,['reserve','suspend']);
});

test('only an explicit rate-only denial permits bounded opt-in preflight retries',async()=>{
 async function attempt(decisions,retryRate) {
  const waits=[];
  let calls=0;
  const guard=createGeoapifyQuota({env,wait:async ms=>{waits.push(ms);},fetchImpl:async()=>ok(decisions[calls++])});
  return {permit:Boolean(await guard.reserve(1,undefined,{retryRate})),waits,calls};
 }
 assert.deepEqual(await attempt([2,1],true),{permit:true,waits:[525],calls:2});
 assert.deepEqual(await attempt([2,2,1],true),{permit:true,waits:[525,525],calls:3});
 assert.deepEqual(await attempt([2,2,2,1],true),{permit:false,waits:[525,525],calls:3});
 assert.deepEqual(await attempt([2,1],false),{permit:false,waits:[],calls:1});
 assert.deepEqual(await attempt([0,1],true),{permit:false,waits:[],calls:1});
 assert.deepEqual(await attempt(['2',1],true),{permit:false,waits:[],calls:1});
});

test('three simultaneous What If checks get separately paced permits with bounded wait',async()=>{
 const start=performance.now();
 const reservationTimes=[];
 const fetchImpl=async()=>{
  const now=performance.now();
  if(now-(reservationTimes.at(-1)??-Infinity)<500)return ok(2);
  reservationTimes.push(now);
  return ok();
 };
 const guards=Array.from({length:3},()=>createGeoapifyQuota({env,fetchImpl}));
 const permits=await Promise.all(guards.map((x,i)=>x.reserve(3,String(i).repeat(64),{retryRate:true})));
 assert.ok(permits.every(Boolean));
 assert.ok(reservationTimes.at(-1)-start<1550);
 assert.ok(reservationTimes[1]-reservationTimes[0]>=500);
 assert.ok(reservationTimes[2]-reservationTimes[1]>=500);
});
