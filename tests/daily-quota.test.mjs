import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDailyQuota,guardedCompletion,DAILY_QUESTIONS,DAILY_MODEL_CALLS} from '../server/daily-quota.mjs';
test('shared reservations enforce per-visitor and global daily caps across instances',async()=>{
 const store=new Map();let now=Date.parse('2026-12-06T23:55:00Z');
 const env={UPSTASH_REDIS_REST_URL:'https://quota.upstash.io',UPSTASH_REDIS_REST_TOKEN:'fake'};
 const fetchImpl=async(url,opts)=>{const a=JSON.parse(opts.body);if(a[0]==='SET'){store.set(a[1],1);return Response.json({result:'OK'});}assert.equal(a[0],'EVAL');const key=a[3],block=a[4],n=store.get(key)||0;if(store.has(block)||n>=Number(a[5]))return Response.json({result:0});store.set(key,n+1);return Response.json({result:1});};
 const a=createDailyQuota({env,fetchImpl,now:()=>now}),b=createDailyQuota({env,fetchImpl,now:()=>now});
 for(let i=0;i<DAILY_QUESTIONS;i++)await (i%2?a:b).reserveQuestion('one');
 await assert.rejects(a.reserveQuestion('one'),e=>e.code==='DAILY_LIMIT');await b.reserveQuestion('two');
 for(let i=0;i<DAILY_MODEL_CALLS;i++)await (i%2?a:b).reserveModel();
 await assert.rejects(b.reserveModel(),e=>e.code==='DAILY_LIMIT');now+=3600000;await a.reserveModel();await a.reserveQuestion('one');
 await a.block();await assert.rejects(b.reserveModel(),e=>e.code==='DAILY_LIMIT');await assert.rejects(b.reserveQuestion('new'),e=>e.code==='DAILY_LIMIT');
});
test('missing or broken quota storage prevents any model call',async()=>{let n=0;const complete=async()=>{n++;};const quota=createDailyQuota({env:{},fetchImpl:async()=>{throw Error('no');}});await assert.rejects(guardedCompletion(complete,quota)(),e=>e.code==='QUOTA_UNAVAILABLE');assert.equal(n,0);});
test('provider exhaustion blocks until next UTC day without retries',async()=>{let calls=0,blocked=false;const quota={reserveModel:async()=>{if(blocked)throw Object.assign(Error('limit'),{code:'DAILY_LIMIT'});},block:async()=>{blocked=true;}};const complete=guardedCompletion(async()=>{calls++;throw Object.assign(Error('provider limit'),{code:'PROVIDER_LIMIT'});},quota);await assert.rejects(complete(),e=>e.code==='DAILY_LIMIT');await assert.rejects(complete(),e=>e.code==='DAILY_LIMIT');assert.equal(calls,1);});
