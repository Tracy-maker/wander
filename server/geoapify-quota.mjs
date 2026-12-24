import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import {boundedRedisReceipt} from './request-security.mjs';

export const GEOAPIFY_DAILY_CREDIT_LIMIT = 2850;
// Retain the legacy argument/export for compatible callers; it no longer applies a separate 90% gate.
export const GEOAPIFY_CONSERVATIVE_CREDIT_LIMIT = GEOAPIFY_DAILY_CREDIT_LIMIT;
// Local conservative risk debit for an unmeasured, dispatched Free-plan request.
// This is not a supplier receipt or a guaranteed bound on supplier usage.
export const GEOAPIFY_UNCERTAIN_RISK_CREDITS = 50;
const PERMIT_WINDOW_MS = 400;
export const GEOAPIFY_DAILY_LIMIT = Symbol('geoapify-daily-limit');
export const GEOAPIFY_ROUTE_REJECTED = Symbol('geoapify-route-rejected');
const RATE_SPACING_MS = 500; // Allow headroom below the supplier's 5 requests/second.
const REST_TIMEOUT_MS = 950;
const KEY_TTL_SECONDS = 172800;
const DEDUP_SECONDS = 30;

// All keys in a transaction share a Redis cluster hash tag. The state hash must be
// provisioned explicitly (see approval below), on a durable no-eviction primary.
// Never recreate/reset it automatically: its loss could conceal already billed use.
const QUOTA_SCRIPT = `
local state, ticket, flight = KEYS[1], KEYS[2], KEYS[3]
local action, id = ARGV[1], ARGV[2]
local credits, limit, spacing = tonumber(ARGV[3]), tonumber(ARGV[4]), tonumber(ARGV[5])
local tokenTtl, flightTtl = tonumber(ARGV[6]), tonumber(ARGV[7])
local dedup = ARGV[8] == '1'
-- ARGV[9..10] retained for compatibility with existing callers and pilot diagnostics.
local pilot = ARGV[11] == '1'
local pilotStep = tonumber(ARGV[12])
local risk = tonumber(ARGV[13] or '0')
local uncertainty = ARGV[14] or ''
local maxSafe = 9007199254740991
local function integer(n) return n and n <= maxSafe and n == math.floor(n) end

local found = redis.call('HMGET',state,'approval','day','used','pending','last_ms','stopped','active_id','pilot_attempts','active_risk','cooldown_until_ms','uncertain_streak','last_uncertain_ms')
if found[1] ~= 'exclusive-free-v1' then return 0 end
local day, used, pending, last, stopped = tonumber(found[2]),tonumber(found[3]),tonumber(found[4]),tonumber(found[5]),tonumber(found[6])
local active = found[7] or ''
local pilotAttempts = tonumber(found[8] or '0')
local activeRisk=tonumber(found[9] or '0')
local cooldown=tonumber(found[10] or '0')
local streak=tonumber(found[11] or '0')
local lastUncertain=tonumber(found[12] or '0')
if not integer(day) or not integer(used) or not integer(pending) or not integer(last) or
   not integer(stopped) or day < 0 or used < 0 or (used > limit and stopped ~= 2) or pending < 0 or pending > used or
   last < 0 or stopped < 0 or stopped > 2 or
   (not integer(pilotAttempts) or pilotAttempts < 0 or pilotAttempts > 10) or
   (pending == 0 and active ~= '') or (pending > 0 and active == '') or
   not integer(activeRisk) or (activeRisk~=0 and activeRisk~=50) or (pending==0 and activeRisk~=0) or
   not integer(cooldown) or cooldown<0 or not integer(streak) or streak<0 or streak>3 or
   not integer(lastUncertain) or lastUncertain<0 or (stopped==1 and (pending~=0 or cooldown==0 or streak==0 or lastUncertain==0)) then return 0 end
local clock = redis.call('TIME')
local seconds = tonumber(clock[1])
local ms = seconds * 1000 + math.floor(tonumber(clock[2]) / 1000)
local today = math.floor(seconds / 86400)
local timeOfDay = seconds % 86400
if today < day or ms < last or ms < lastUncertain or stopped == 2 and today > day then return 0 end
-- The old deployment also rejects stopped=1 during this UTC day. The new
-- deployment may release only its own valid bounded cooldown, never stopped=2.
if stopped==1 and (cooldown>(day+1)*86400000 or cooldown<lastUncertain or
   math.floor(lastUncertain/86400000)~=day) then return 0 end
if stopped==0 and cooldown>ms then return 0 end

-- An unresolved outcome can still have been billed. Do not carry a guessed debit
-- into a new admission window or reactivate after a rest day.
if today > day and pending == 0 then
  used, day, stopped = 0, today, 0
  cooldown, streak, lastUncertain=0,0,0
  redis.call('HSET',state,'used',0,'day',day,'stopped',0,'active_risk',0,'cooldown_until_ms',0,'uncertain_streak',0,'last_uncertain_ms',0)
end

local function release()
  redis.call('DEL',ticket)
  if dedup and redis.call('GET',flight) == id then redis.call('DEL',flight) end
end

if action == 'reserve' then
  if today ~= day or not integer(credits) or credits < 1 or
     not integer(risk) or (risk~=0 and risk~=50) or (pilot and risk~=0) or uncertainty~='' or
     timeOfDay < 30 or timeOfDay >= 86370 then return 0 end
  if stopped==1 then
    if ms<cooldown then return 0 end
    stopped,cooldown=0,0
    redis.call('HSET',state,'stopped',0,'cooldown_until_ms',0)
  end
  if redis.call('EXISTS',ticket) ~= 0 then return 0 end
  if dedup then
    local previous=redis.call('GET',flight)
    if previous=='route-rejected' then return not pilot and risk==50 and 6 or 0 end
    if previous then return 0 end
  end
  -- One account-wide ceiling. Pending credit is included in used, not counted twice.
  -- Only a genuinely insufficient settled budget gets a daily-allowance notice;
  -- a busy reservation may finish and free credits, so it is handled separately.
  if stopped ~= 0 then return 0 end
  if used - pending + credits + risk > limit then return 3 end
  -- Admit just one supplier call account-wide. A briefly busy permit can use the
  -- existing bounded rate retry, but an unresolved old permit fails closed.
  if pending ~= 0 then
    if ms - last < 5500 then return 2 end
    return 0
  end
  if used + credits + risk > limit then return 3 end
  if pilot and (not integer(pilotStep) or pilotStep ~= pilotAttempts + 1 or pilotStep > 10) then return 0 end
  if ms - last < spacing then return 2 end
  -- Debit before creating the receipt/permit. An ambiguous write never grants a permit.
  redis.call('HSET',state,'used',used+credits,'pending',credits,'last_ms',ms,'active_id',id,'active_risk',risk,'pilot_attempts',pilot and pilotStep or pilotAttempts)
  redis.call('SET',ticket,day..':'..credits,'EX',tokenTtl)
  if dedup then redis.call('SET',flight,id,'EX',flightTtl) end
  return 1
end

if stopped ~= 0 or pending < 1 or active ~= id then return 0 end
local raw = redis.call('GET',ticket)
if not raw then return 0 end
local ticketDay, maximum = string.match(raw,'^(%d+):(%d+)$')
ticketDay, maximum = tonumber(ticketDay),tonumber(maximum)
if ticketDay ~= day or maximum ~= pending then return 0 end

if action == 'settle-uncertain' then
  -- A valid owner receipt and the exact previously admitted risk allowance
  -- are required. The unknown vendor debit stays booked in full; it is
  -- never refunded or represented as an actual measured charge.
  if pilot or risk~=50 or activeRisk~=risk or credits~=maximum+risk or
     (uncertainty~='temporary' and uncertainty~='daily' and uncertainty~='route-rejected') or
     not integer(used+risk) or used+risk>limit then return 0 end
  if today~=day then
    -- Billing day cannot be attributed. Preserve pending ownership and
    -- risk charge for explicit historical reconciliation.
    redis.call('HSET',state,'used',used+risk,'stopped',2)
    release()
    return 4
  end
  if uncertainty=='route-rejected' then
    -- A documented path rejection is specific to this exact road mode and
    -- ordered points, not proof of an account outage. Retain the entire
    -- estimated debit AND risk allowance; do not claim measured usage.
    -- Set the expiring marker before clearing ownership: an unexpected
    -- Redis write error leaves the existing unresolved permit fail-closed.
    if not dedup then return 0 end
    local owner=redis.call('GET',flight)
    if owner and owner~=id then return 0 end
    redis.call('SET',flight,'route-rejected','EX',120)
    redis.call('HSET',state,'used',used+risk,'pending',0,'active_id','','active_risk',0,'stopped',0)
    redis.call('DEL',ticket)
    return 6
  end
  local recent=lastUncertain>0 and ms-lastUncertain<=600000 and math.floor(lastUncertain/86400000)==day
  streak=recent and math.min(3,streak+1) or 1
  local waits={30000,120000,600000}
  local untilMs=uncertainty=='daily' and (day+1)*86400000 or math.min(ms+waits[streak],(day+1)*86400000)
  redis.call('HSET',state,'used',used+risk,'pending',0,'active_id','','active_risk',0,'stopped',1,
   'cooldown_until_ms',untilMs,'uncertain_streak',streak,'last_uncertain_ms',ms)
  release()
  return 5
end
if action == 'suspend' then
  redis.call('HSET',state,'stopped',2)
  release()
  return 1
end
if action == 'cancel-unsent' then
  -- The owning caller invokes this only before dispatch. Never use it to
  -- refund an uncertain vendor outcome, timeout, invalid fare or refusal.
  redis.call('HSET',state,'used',used-maximum,'pending',0,'active_id','','active_risk',0)
  release()
  return 1
end
if (action ~= 'settle' and action ~= 'settle-pause') or not integer(credits) or credits < 1 then return 0 end
local total = used - maximum + credits
if not integer(total) then
  redis.call('HSET',state,'stopped',2)
  release()
  return 0
end
-- Book measured credits even when unexpectedly over reserve, then persist
-- the stop for reconciliation. A cross-UTC response is conservatively stopped
-- as well, since supplier billing attribution is no longer known.
local safety = (action == 'settle-pause' or credits > maximum or today ~= day) and 2 or 0
-- Clear active ownership in the same atomic state write as the debit. Even a
-- receipt cleanup failure cannot replay the settlement against a new permit.
redis.call('HSET',state,'used',total,'pending',0,'active_id','','active_risk',0,'stopped',safety)
release()
if safety ~= 0 then return 4 end
return 1
`;

function configuration(env) {
 const account = env.GEOAPIFY_QUOTA_ACCOUNT;
 const secret = env.GEOAPIFY_QUOTA_REDIS_TOKEN;
 if(env.GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT!=='true' ||
    typeof account!=='string' || !/^[a-z0-9][a-z0-9_-]{1,47}$/.test(account) ||
    typeof secret!=='string' || !/^[\x21-\x7e]{16,1024}$/.test(secret))return null;
 try{
  const url = new URL(env.GEOAPIFY_QUOTA_REDIS_URL);
  if(url.protocol!=='https:' || !/^[a-z0-9-]+\.upstash\.io$/.test(url.hostname) ||
     url.username || url.password || url.port || url.pathname!=='/' || url.search || url.hash)return null;
  return {url:url.href,secret,prefix:`{wanderwhiz:geoapify:${account}}:`};
 }catch{return null;}
}

/**
 * Dedicated account only: no other projects/keys/clients on the same Geoapify
 * account, and the same Redis primary/account slug for every deployment using it.
 * Before enabling, verify the Free plan, no payment/upgrade and zero usage for
 * the current UTC day. Never seed over an existing account. The controlled
 * build-only pilot can promote a verified empty, pending ledger once.
 * Never restore a stale snapshot, change the account slug, or reset a live day
 * to repair configuration. Do not set TTL on state:v1 or allow Redis eviction.
 */
export function createGeoapifyQuota({env=process.env,fetchImpl=fetch,monotonicNow=()=>performance.now(),wait=sleep}={}) {
 const cfg = configuration(env);
 if(!cfg || typeof fetchImpl!=='function')return null;
 const permits = new WeakSet();
 async function command(action,{id,fingerprint,risk=0},credits,conservativeEligible=false,pilot=false,pilotStep=0,uncertainty='') {
  try{
   const res = await fetchImpl(cfg.url,{
    method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(REST_TIMEOUT_MS),
    headers:{Authorization:`Bearer ${cfg.secret}`,'Content-Type':'application/json'},
    body:JSON.stringify([
     'EVAL',QUOTA_SCRIPT,3,cfg.prefix+'state:v1',cfg.prefix+'r:'+id,cfg.prefix+'d:'+(fingerprint||id),
     action,id,credits,GEOAPIFY_DAILY_CREDIT_LIMIT,RATE_SPACING_MS,KEY_TTL_SECONDS,DEDUP_SECONDS,fingerprint?'1':'0',
     GEOAPIFY_CONSERVATIVE_CREDIT_LIMIT,conservativeEligible?'1':'0',pilot?'1':'0',pilotStep,risk,uncertainty
    ])
   });
   if(!res.ok)return null;
   return await boundedRedisReceipt(res,[0,1,2,3,4,5,6]);
  }catch{return null;}
 }
 // A transport/acknowledgement failure is not a Redis denial. Never retry
 // admission on this ambiguity. For an already-owned receipt only, one
 // bounded exact-id completion retry can close a permit after a transient
 // connection error. Lua checks active ownership and deletes the receipt in
 // the same transaction as accounting, so it cannot book a charge twice.
 // If the first transaction committed but its reply was lost, a rejected
 // retry must not be interpreted as confirmation.
 async function finish(...args) {
  const decision=await command(...args);
  return decision===null?command(...args):decision;
 }
 function isFresh(permit) {
  if(!permit || !permits.has(permit))return false;
  const elapsed = monotonicNow()-permit.start;
  return elapsed>=0 && elapsed<PERMIT_WINDOW_MS;
 }
 async function cancelUnsent(permit) {
  if(!permit || !permits.has(permit))return false;
  permits.delete(permit);
  return (await finish('cancel-unsent',permit,permit.credits))===1;
 }
 return {
  async reserve(credits,fingerprint,{retryRate=false,reportDailyLimit=false,conservativeEligible=false,pilot=false,pilotStep,uncertainRiskCredits=0}={}) {
   if((pilot!==true && (pilot!==false || pilotStep!==undefined)) ||
      (pilot===true && (!Number.isSafeInteger(pilotStep)||pilotStep<1||pilotStep>10)) ||
      !Number.isSafeInteger(credits)||credits<1||credits>GEOAPIFY_DAILY_CREDIT_LIMIT ||
      ![0,GEOAPIFY_UNCERTAIN_RISK_CREDITS].includes(uncertainRiskCredits)||(pilot&&uncertainRiskCredits!==0)||
      (fingerprint!==undefined && (typeof fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(fingerprint))))return null;
   const maxAttempts=retryRate?3:1;
   for(let attempt=0;attempt<maxAttempts;attempt++){
    const permit=Object.freeze({id:randomUUID(),fingerprint,credits,risk:uncertainRiskCredits,start:monotonicNow()});
    const decision=await command('reserve',permit,credits,conservativeEligible===true,pilot,pilotStep??0);
    if(decision===3)return reportDailyLimit?GEOAPIFY_DAILY_LIMIT:null;
    if(decision===6)return !pilot&&uncertainRiskCredits===GEOAPIFY_UNCERTAIN_RISK_CREDITS&&fingerprint?GEOAPIFY_ROUTE_REJECTED:null;
    if(decision===1){
     permits.add(permit);
     if(isFresh(permit))return permit;
     await cancelUnsent(permit); // stale before any upstream dispatch
     break;
    }
    if(decision!==2 || attempt===maxAttempts-1)break;
    await wait(RATE_SPACING_MS+25);
   }
   return null;
  },
  isFresh,
  cancelUnsent,
  async settle(permit,actualCredits) {
   if(!permit || !permits.has(permit) || !Number.isSafeInteger(actualCredits)||actualCredits<1)return false;
   permits.delete(permit);
   return (await finish('settle',permit,actualCredits))===1;
  },
  async settleAndPause(permit,actualCredits) {
   if(!permit || !permits.has(permit) || !Number.isSafeInteger(actualCredits)||actualCredits<1)return false;
   permits.delete(permit);
   return (await finish('settle-pause',permit,actualCredits))===4;
  },
  async settleUncertain(permit,kind) {
   if(!permit||!permits.has(permit)||permit.risk!==GEOAPIFY_UNCERTAIN_RISK_CREDITS||
      !['temporary','daily','route-rejected'].includes(kind)||(kind==='route-rejected'&&!permit.fingerprint))return null;
   permits.delete(permit);
   const decision=await finish('settle-uncertain',permit,permit.credits+permit.risk,false,false,0,kind);
   return decision===5?'cooldown':decision===4?'paused':decision===6&&kind==='route-rejected'?'route-rejected':null;
  },
  async suspend(permit) {
   if(!permit || !permits.has(permit))return false;
   permits.delete(permit);
   return (await finish('suspend',permit,permit.credits))===1;
  }
 };
}
