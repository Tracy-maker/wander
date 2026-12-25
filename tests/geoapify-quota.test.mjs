import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeoapifyQuota, GEOAPIFY_CONSERVATIVE_CREDIT_LIMIT, GEOAPIFY_DAILY_CREDIT_LIMIT, GEOAPIFY_DAILY_LIMIT, GEOAPIFY_ROUTE_REJECTED } from '../server/geoapify-quota.mjs';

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

test('reserve provisional credits, deduplicate by digest, settle once and never include credentials in commands',async()=>{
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
  assert.equal(command[14],GEOAPIFY_CONSERVATIVE_CREDIT_LIMIT);
  assert.equal(command[15],'0');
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
 let now=0;const actions=[];
 const guard=createGeoapifyQuota({env,monotonicNow:()=>now,fetchImpl:async (_u, opts)=>{
  now+=401;actions.push(JSON.parse(opts.body)[6]);return ok();
 }});
 assert.equal(await guard.reserve(1),null);
 assert.deepEqual(actions,['reserve','cancel-unsent']);
});

test('shared cap preserves its notice regardless of request shape',async()=>{
 const decisions=[0,1,3,3];
 const calls=[];
 const guard=createGeoapifyQuota({env,fetchImpl:async (_u, opts)=>{
  calls.push(JSON.parse(opts.body));
  return ok(decisions.shift());
 }});
 assert.equal(await guard.reserve(1,fingerprint),null);
 assert.ok(await guard.reserve(1,fingerprint,{conservativeEligible:true}));
 assert.equal(await guard.reserve(1,fingerprint,{reportDailyLimit:true}),GEOAPIFY_DAILY_LIMIT);
 assert.equal(await guard.reserve(1,fingerprint),null);
 assert.deepEqual(calls.map(args=>args.slice(14,16)),[[2850,'0'],[2850,'1'],[2850,'0'],[2850,'0']]);
});

test('known-unsent cancellation is explicit, owner-checked, and single use',async()=>{
 const actions=[];
 const fetchImpl=async (_u,opts)=>{actions.push(JSON.parse(opts.body)[6]);return ok();};
 const a=createGeoapifyQuota({env,fetchImpl}),b=createGeoapifyQuota({env,fetchImpl});
 const permit=await a.reserve(4,fingerprint);
 assert.ok(permit);
 assert.equal(await b.cancelUnsent(permit),false);
 assert.equal(await a.cancelUnsent(permit),true);
 assert.equal(await a.cancelUnsent(permit),false);
 assert.equal(await a.settle(permit,2),false);
 assert.deepEqual(actions,['reserve','cancel-unsent']);
});

test('suspend forwards a persistent shared stop and cannot recycle the same permit',async()=>{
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

test('controlled pilot rejects malformed steps and forwards exact operator-approved attempt number',async()=>{
 const args=[];
 const guard=createGeoapifyQuota({env,fetchImpl:async (_url, opts)=>{args.push(JSON.parse(opts.body));return ok();}});
 for(const options of [{pilot:true},{pilot:true,pilotStep:0},{pilot:true,pilotStep:11},
  {pilot:true,pilotStep:1.5},{pilot:true,pilotStep:'1'},{pilot:false,pilotStep:1},{pilot:'true',pilotStep:1}]){
  assert.equal(await guard.reserve(2,fingerprint,options),null);
 }
 assert.equal(args.length,0);
 assert.ok(await guard.reserve(2,fingerprint,{pilot:true,pilotStep:1}));
 assert.deepEqual(args[0].slice(16),['1',1,0,'']);
});

test('measured excess remains booked with an atomic safety pause receipt',async()=>{
 const calls=[];
 const guard=createGeoapifyQuota({env,fetchImpl:async(_url,{body})=>{
   const data=JSON.parse(body);
   calls.push([data[6],data[8]]);
   return ok(data[6]==='settle-pause'?4:1);
 }});
 const permit=await guard.reserve(2,fingerprint);
 assert.ok(await guard.settleAndPause(permit,9));
 assert.equal(await guard.settleAndPause(permit,9),false);
 assert.deepEqual(calls,[['reserve',2],['settle-pause',9]]);
});

test('unknown charge adds explicit risk only through the valid owner permit; replay and ambiguous acknowledgement never reopen automatically',async()=>{
 const calls=[],answers=[1,5,1,0,1,4];
 const g=createGeoapifyQuota({env,fetchImpl:async(_url,opts)=>{
  calls.push(JSON.parse(opts.body)); return ok(answers.shift());
 }});
 const options={uncertainRiskCredits:50};
 assert.equal(await g.reserve(2,fingerprint,{uncertainRiskCredits:49}),null);
 assert.equal(await g.reserve(2,fingerprint,{...options,pilot:true,pilotStep:1}),null);
 const first=await g.reserve(2,fingerprint,options);
 assert.ok(first);
 assert.equal(await g.settleUncertain(first,'temporary'),'cooldown');
 assert.equal(await g.settleUncertain(first,'temporary'),null);
 assert.deepEqual(calls.slice(0,2).map(c=>[c[6],c[8],c[18],c[19]]),[['reserve',2,50,''],['settle-uncertain',52,50,'temporary']]);
 const second=await g.reserve(2,fingerprint,options);
 assert.equal(await g.settleUncertain(second,'daily'),null);
 assert.equal(await g.settleUncertain(second,'daily'),null,'ambiguous acknowledgement cannot be replayed');
 const third=await g.reserve(2,fingerprint,options);
 assert.equal(await g.settleUncertain(third,'temporary'),'paused');
 assert.equal(calls.length,6);
});

test('a failed settlement transport retries just once using the exact owned ticket; never retries admission or a valid denial',async()=>{
 const transient=[new Response('',{status:503}),ok(1)];
 const calls=[];
 const g=createGeoapifyQuota({env,fetchImpl:async (_url,opts)=>{
  const c=JSON.parse(opts.body);calls.push(c);
  if(c[6]==='reserve')return ok(1);
  return transient.shift();
 }});
 const permit=await g.reserve(2,fingerprint);
 assert.ok(await g.settle(permit,1));
 assert.equal(calls.length,3);
 assert.deepEqual(calls[1],calls[2],'one identically scoped completion, not a new debit');
 assert.equal(await g.settle(permit,1),false);
 const admissions=[];
 const blocked=createGeoapifyQuota({env,fetchImpl:async (_url,opts)=>{admissions.push(JSON.parse(opts.body));throw new Error('unknown transport');}});
 assert.equal(await blocked.reserve(2,fingerprint,{retryRate:true}),null);
 assert.equal(admissions.length,1,'ambiguous admission must not dispatch or retry');
 const attempts=[];
 const uncertain=createGeoapifyQuota({env,fetchImpl:async (_url,opts)=>{
  const c=JSON.parse(opts.body);attempts.push(c);
  return c[6]==='reserve'?ok(1):attempts.length===2?new Response('',{status:503}):ok(0);
 }});
 const ownership=await uncertain.reserve(2,fingerprint);
 assert.equal(await uncertain.settle(ownership,1),false,'lost first acknowledgement plus valid second denial is not confirmation');
 assert.equal(attempts.length,3);
 assert.deepEqual(attempts[1],attempts[2]);
});

test('malformed and overlarge Redis receipts never reserve a Geoapify permit',async()=>{
 for(const value of [{result:1,error:'synthetic error'},{result:1,padding:'x'.repeat(8192)},{result:'1'}]){
  const guard=createGeoapifyQuota({env,fetchImpl:async()=>Response.json(value)});
  assert.equal(await guard.reserve(1,fingerprint),null);
 }
 assert.equal(GEOAPIFY_DAILY_CREDIT_LIMIT,2850);
});

test('documented road rejection receipt and shared exact marker are distinct from rate, daily and cooldown decisions',async()=>{
 const calls=[],answers=[1,6,6,6,1,4];
 const g=createGeoapifyQuota({env,fetchImpl:async(_url,opts)=>{calls.push(JSON.parse(opts.body));return ok(answers.shift());}});
 const risk={uncertainRiskCredits:50};
 const first=await g.reserve(12,fingerprint,risk);
 assert.ok(first);
 assert.equal(await g.settleUncertain(first,'route-rejected'),'route-rejected');
 assert.equal(await g.settleUncertain(first,'route-rejected'),null);
 assert.deepEqual(calls.slice(0,2).map(c=>[c[6],c[8],c[18],c[19]]),[['reserve',12,50,''],['settle-uncertain',62,50,'route-rejected']]);
 assert.equal(await g.reserve(12,fingerprint,risk),GEOAPIFY_ROUTE_REJECTED);
 assert.equal(await g.reserve(2,fingerprint),null,'non-road/pilot callers cannot treat marker as valid evidence');
 const crossing=await g.reserve(2,fingerprint,risk);
 assert.equal(await g.settleUncertain(crossing,'route-rejected'),'paused','cross-UTC stop remains effective');
});
