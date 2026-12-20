import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { createGeoapifyQuota, GEOAPIFY_CONSERVATIVE_CREDIT_LIMIT, GEOAPIFY_DAILY_LIMIT, GEOAPIFY_DAILY_CREDIT_LIMIT } from '../server/geoapify-quota.mjs';

const env=process.env;
// Build-only maintenance. Never run this in Production, local CI, or for a different branch.
if (env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='quality/unified-remediation' &&
    env.GEOAPIFY_REDIS_PREVIEW_CHECK==='revised-quota-2026-12-v1' &&
    env.GEOAPIFY_PREVIEW_ROUTING_ENABLED!=='true') {
  await verify();
}

async function verify() {
  let stage='config', transport='unavailable';
  const temporary = new Set();
  let command;
  const ensure=(test)=>{ if (!test) throw new Error('quota audit check'); };
  try {
    const url=new URL(env.GEOAPIFY_QUOTA_REDIS_URL);
    const token=env.GEOAPIFY_QUOTA_REDIS_TOKEN;
    ensure(url.protocol==='https:' && /^[a-z0-9-]+\.upstash\.io$/.test(url.hostname) &&
      !url.username && !url.password && !url.port && url.pathname==='/' && !url.search && !url.hash &&
      typeof token==='string' && /^[\x21-\x7e]{16,1024}$/.test(token));
    command=async (...args)=>{
      const res=await fetch(url,{method:'POST',redirect:'error',cache:'no-store',
        signal:AbortSignal.timeout(4500),
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify(args)
      });
      if(!res.ok){ transport='http-'+res.status; throw new Error('redis request rejected'); }
      const output=await res.json();
      if(output?.error){ transport='redis-command-error'; throw new Error('redis command rejected'); }
      transport='ok';
      return output.result;
    };
    stage='read';
    ensure(await command('PING')==='PONG');
    const parts=await command('TIME');
    const now=Number(parts?.[0]);
    ensure(Number.isSafeInteger(now) && now>0);
    stage='midnight-guard';
    ensure(now%86400>45 && now%86400<86355);
    const slug='probe-'+randomUUID();
    const prefix='{wanderwhiz:geoapify:'+slug+'}:';
    const state=prefix+'state:v1';
    temporary.add(state);
    stage='fixture';
    const seeded=await command('EVAL',[
      "if redis.call('EXISTS',KEYS[1]) ~= 0 then return 0 end",
      "redis.call('HSET',KEYS[1],'approval','exclusive-free-v1','day',ARGV[1],'used',ARGV[2],'pending',0,'last_ms',0,'stopped',0)",
      "redis.call('EXPIRE',KEYS[1],300)",
      "return 1"
    ].join('\n'),1,state,Math.floor(now/86400),GEOAPIFY_CONSERVATIVE_CREDIT_LIMIT);
    ensure(seeded===1);
    const fetchImpl=(input,options)=>{
      for(const key of JSON.parse(options.body).slice(3,6)) {
        ensure(typeof key==='string' && key.startsWith(prefix));
        temporary.add(key);
      }
      return fetch(input,options);
    };
    const fixture={...env,GEOAPIFY_QUOTA_ACCOUNT:slug,GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'true'};
    const first=createGeoapifyQuota({env:fixture,fetchImpl});
    const second=createGeoapifyQuota({env:fixture,fetchImpl});
    stage='conservative-band';
    ensure(await first.reserve(1,'e'.repeat(64))===null);
    const shortPermit=await second.reserve(1,'f'.repeat(64),{conservativeEligible:true});
    ensure(shortPermit && await second.cancelUnsent(shortPermit));
    // Reset only this never-funded disposable fixture between assertions.
    await command('HSET',state,'used',GEOAPIFY_DAILY_CREDIT_LIMIT-2,'last_ms',0);
    stage='concurrent-reserve';
    const results=await Promise.all([first.reserve(2,'a'.repeat(64),{conservativeEligible:true}),second.reserve(2,'b'.repeat(64),{conservativeEligible:true})]);
    ensure(results.filter(Boolean).length===1);
    const winner=results[0] ? first : second;
    stage='verify-reserve';
    const listen=async()=> (await command('HMGET',state,'used','pending')).map(Number);
    const booked=await listen();
    ensure(booked[0]===GEOAPIFY_DAILY_CREDIT_LIMIT && booked[1]===2);
    stage='settle';
    const permit=results.find(Boolean);
    ensure(await winner.settle(permit,1));
    ensure(!await winner.settle(permit,1));
    const settled=await listen();
    ensure(settled[0]===GEOAPIFY_DAILY_CREDIT_LIMIT-1 && settled[1]===0);
    await wait(535);
    const final=await second.reserve(1,'c'.repeat(64),{conservativeEligible:true});
    ensure(final && await second.settle(final,1));
    stage='daily-stop';
    ensure(await first.reserve(1,'d'.repeat(64),{reportDailyLimit:true})===GEOAPIFY_DAILY_LIMIT);
    stage='actual-overrun';
    await command('HSET',state,'used',GEOAPIFY_DAILY_CREDIT_LIMIT-2,'last_ms',0);
    const overrun=await first.reserve(2,'0'.repeat(64),{conservativeEligible:true,pilot:true,pilotStep:1});
    ensure(overrun && await first.settleAndPause(overrun,3));
    const persisted=(await command('HMGET',state,'used','pending','stopped','pilot_attempts')).map(Number);
    ensure(persisted[0]===GEOAPIFY_DAILY_CREDIT_LIMIT+1 && persisted[1]===0 &&
      persisted[2]===2 && persisted[3]===1);
    stage='clean-fixture';
    await command('DEL',...temporary);
    temporary.clear();
    stage='seed-locked';
    // Provision only, never approve or reset an already-existing account ledger.
    const boot=await command('EVAL',[
      "if redis.call('EXISTS',KEYS[1]) ~= 0 then",
      "  if redis.call('HGET',KEYS[1],'approval') == 'pending-verification-v1' then return 2 end",
      "  return 0 end",
      "redis.call('HSET',KEYS[1],'approval','pending-verification-v1','day',0,'used',0,'pending',0,'last_ms',0,'stopped',0)",
      "return 1"
    ].join('\n'),1,'{wanderwhiz:geoapify:wanderwhiz-quota}:state:v1');
    ensure(boot===1 || boot===2);
    console.info('WANDER_GEO_REDIS_PREVIEW PASS ping conservative-band measured-overrun atomic-reserve settle replay-rejected daily-stop locked-seed-'+(boot===1?'created':'retained'));
  } catch {
    // Never print values, full exceptions, endpoint URLs, upstream bodies or keys.
    console.info('WANDER_GEO_REDIS_PREVIEW BLOCKED '+stage+' '+transport);
  } finally {
    if (command && temporary.size) {
      try { await command('DEL',...temporary); } catch { /* Bounded expiry, no real ledger changes. */ }
    }
  }
}
