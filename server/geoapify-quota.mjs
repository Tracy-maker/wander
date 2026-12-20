import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

export const GEOAPIFY_DAILY_CREDIT_LIMIT = 2850;
const PERMIT_WINDOW_MS = 400;
export const GEOAPIFY_DAILY_LIMIT = Symbol('geoapify-daily-limit');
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
local function integer(n) return n and n == math.floor(n) end

local found = redis.call('HMGET',state,'approval','day','used','pending','last_ms','stopped')
if found[1] ~= 'exclusive-free-v1' then return 0 end
local day, used, pending, last, stopped = tonumber(found[2]),tonumber(found[3]),tonumber(found[4]),tonumber(found[5]),tonumber(found[6])
if not integer(day) or not integer(used) or not integer(pending) or not integer(last) or
   not integer(stopped) or day < 0 or used < 0 or used > limit or pending < 0 or pending > used or
   last < 0 or stopped < 0 or stopped > 2 then return 0 end
local clock = redis.call('TIME')
local seconds = tonumber(clock[1])
local ms = seconds * 1000 + math.floor(tonumber(clock[2]) / 1000)
local today = math.floor(seconds / 86400)
local timeOfDay = seconds % 86400
if today < day or ms < last then return 0 end

if today > day then
  if stopped == 2 then return 0 end
  -- A timed-out response can have been billed. Conservatively carry the full
  -- unsettled amount forward at an adjacent UTC boundary; do not refund it later.
  used = (today == day + 1) and pending or 0
  pending, day, stopped = 0, today, 0
  redis.call('HSET',state,'used',used,'pending',pending,'day',day,'stopped',stopped)
end

local function release()
  redis.call('DEL',ticket)
  if dedup and redis.call('GET',flight) == id then redis.call('DEL',flight) end
end

if action == 'reserve' then
  if stopped ~= 0 or not integer(credits) or credits < 1 or
     timeOfDay < 30 or timeOfDay >= 86370 then return 0 end
  if redis.call('EXISTS',ticket) ~= 0 or (dedup and redis.call('EXISTS',flight) ~= 0) then return 0 end
  -- Booked credits exclude outstanding reservations on this UTC day.
  if used - pending >= limit then return 3 end
  if used + credits > limit then return 0 end
  if ms - last < spacing then return 2 end
  -- Write the charge first. If any later write fails, the permit isn't returned,
  -- and we retain the debit rather than risk an unaccounted supplier request.
  redis.call('HSET',state,'used',used+credits,'pending',pending+credits,'last_ms',ms)
  redis.call('SET',ticket,day..':'..credits,'EX',tokenTtl)
  if dedup then redis.call('SET',flight,id,'EX',flightTtl) end
  return 1
end

local raw = redis.call('GET',ticket)
if not raw then return 0 end
local ticketDay, maximum = string.match(raw,'^(%d+):(%d+)$')
ticketDay, maximum = tonumber(ticketDay),tonumber(maximum)
if not maximum or ticketDay > day then return 0 end

if action == 'suspend' then
  if stopped < 1 then redis.call('HSET',state,'stopped',1) end
  release()
  return 1
end
if action ~= 'settle' or not integer(credits) or credits < 1 then return 0 end
if credits > maximum then
  -- Our metering assumptions no longer hold. An operator must investigate and
  -- reconcile with the Geoapify dashboard before rearming this account.
  redis.call('HSET',state,'stopped',2)
  release()
  return 0
end
if ticketDay ~= day then release(); return 1 end
if pending < maximum or used < maximum then return 0 end
-- Consume the permit before refunding, so ambiguous retries cannot double-refund.
release()
redis.call('HSET',state,'used',used-maximum+credits,'pending',pending-maximum)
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
 * the current UTC day; seed the state hash exactly once, out of band:
 * HSET {wanderwhiz:geoapify:ACCOUNT}:state:v1 approval exclusive-free-v1 day 0 used 0 pending 0 last_ms 0 stopped 0
 * Never restore a stale snapshot, change the account slug, or reset a live day
 * to repair configuration. Do not set TTL on state:v1 or allow Redis eviction.
 */
export function createGeoapifyQuota({env=process.env,fetchImpl=fetch,monotonicNow=()=>performance.now(),wait=sleep}={}) {
 const cfg = configuration(env);
 if(!cfg || typeof fetchImpl!=='function')return null;
 const permits = new WeakSet();
 async function command(action,{id,fingerprint},credits) {
  try{
   const res = await fetchImpl(cfg.url,{
    method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(REST_TIMEOUT_MS),
    headers:{Authorization:`Bearer ${cfg.secret}`,'Content-Type':'application/json'},
    body:JSON.stringify([
     'EVAL',QUOTA_SCRIPT,3,cfg.prefix+'state:v1',cfg.prefix+'r:'+id,cfg.prefix+'d:'+(fingerprint||id),
     action,id,credits,GEOAPIFY_DAILY_CREDIT_LIMIT,RATE_SPACING_MS,KEY_TTL_SECONDS,DEDUP_SECONDS,fingerprint?'1':'0'
    ])
   });
   if(!res.ok)return 0;
   const value=await res.json();
   return !value?.error && [1,2,3].includes(value?.result)?value.result:0;
  }catch{return 0;}
 }
 function isFresh(permit) {
  if(!permit || !permits.has(permit))return false;
  const elapsed = monotonicNow()-permit.start;
  return elapsed>=0 && elapsed<PERMIT_WINDOW_MS;
 }
 return {
  async reserve(credits,fingerprint,{retryRate=false,reportDailyLimit=false}={}) {
   if(!Number.isSafeInteger(credits)||credits<1||credits>GEOAPIFY_DAILY_CREDIT_LIMIT ||
      (fingerprint!==undefined && (typeof fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(fingerprint))))return null;
   const maxAttempts=retryRate?3:1;
   for(let attempt=0;attempt<maxAttempts;attempt++){
    const permit=Object.freeze({id:randomUUID(),fingerprint,credits,start:monotonicNow()});
    const decision=await command('reserve',permit,credits);
    if(decision===3)return reportDailyLimit?GEOAPIFY_DAILY_LIMIT:null;
    if(decision===1){
     permits.add(permit);
     if(isFresh(permit))return permit;
     break;
    }
    if(decision!==2 || attempt===maxAttempts-1)break;
    await wait(RATE_SPACING_MS+25);
   }
   return null;
  },
  isFresh,
  async settle(permit,actualCredits) {
   if(!permit || !permits.has(permit) || !Number.isSafeInteger(actualCredits)||actualCredits<1)return false;
   permits.delete(permit);
   return (await command('settle',permit,actualCredits))===1;
  },
  async suspend(permit) {
   if(!permit || !permits.has(permit))return false;
   permits.delete(permit);
   return (await command('suspend',permit,permit.credits))===1;
  }
 };
}
