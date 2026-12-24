import {randomUUID} from 'node:crypto';
import {ProviderHttpFailure} from '../provider-reliability.mjs';
import {boundedRedisReceipt} from '../request-security.mjs';

// Optional provider: deployment configuration alone must never silently enable
// traffic against an unverified allowance. Confirm one exclusive Free account,
// hard no-overage behaviour, quota and Redis capacity before provisioning.
// Explicit durable approval state is never created or reset by a request.
export const TICKETMASTER_ADMISSION_SCRIPT=`
local state, usage = KEYS[1], KEYS[2]
local ceiling, nonce = tonumber(ARGV[1]), ARGV[2]
local fields=redis.call('HMGET',state,'approval','ceiling','last_ms','usage_count')
if fields[1]~='exclusive-free-v1' or tonumber(fields[2])~=ceiling then return 0 end
local last, expected=tonumber(fields[3]),tonumber(fields[4])
if not last or not expected or expected<0 or expected~=math.floor(expected) or last<0 or
 redis.call('ZCARD',usage)~=expected then return 0 end
local clock=redis.call('TIME')
local now=tonumber(clock[1])*1000+math.floor(tonumber(clock[2])/1000)
if now<last then return 0 end
-- Rolling 25h avoids an assumed supplier reset timezone and covers an
-- ordinary DST extension. Verified supplier hard-cap semantics are still
-- independently required; this estimate is not a supplier usage receipt.
redis.call('ZREMRANGEBYSCORE',usage,'-inf',now-90000000)
local used=redis.call('ZCARD',usage)
redis.call('HSET',state,'usage_count',used)
if used>=ceiling then return 3 end
if now-last<1000 then return 2 end
-- Consume the request before calling the provider; never refund on unknown
-- network outcomes or retry the upstream. No TTL/automatic ledger recreation.
if redis.call('ZADD',usage,'NX',now,nonce)~=1 then return 0 end
redis.call('HSET',state,'usage_count',used+1,'last_ms',now)
return 1
`;

type Reservation=()=>Promise<void>;
export function createTicketmasterAdmission(env:NodeJS.ProcessEnv,fetchImpl:typeof fetch=fetch):Reservation|null{
 const account=env.TICKETMASTER_QUOTA_ACCOUNT, secret=env.GEOAPIFY_QUOTA_REDIS_TOKEN;
 const daily=Number(env.TICKETMASTER_VERIFIED_FREE_DAILY_REQUESTS);
 const redisBudget=Number(env.TICKETMASTER_VERIFIED_REDIS_DAILY_COMMAND_BUDGET);
 // Supplier default historically 5,000/day but entitlement must be verified.
 // Limit configurable below that; shared Redis operations are separately capped.
 if(env.TICKETMASTER_QUOTA_EXCLUSIVE_FREE_CONFIRMED!=='true'||!account||!/^[a-z0-9][a-z0-9_-]{1,47}$/.test(account)||
 !secret||!/^[\x21-\x7e]{16,1024}$/.test(secret)||!Number.isSafeInteger(daily)||daily<2||daily>5000||!Number.isSafeInteger(redisBudget)||redisBudget<18||redisBudget>1000)return null;
 let url:URL;
 try{url=new URL(env.GEOAPIFY_QUOTA_REDIS_URL||'');}catch{return null;}
 if(url.protocol!=='https:'||!/^[a-z0-9-]+\.upstash\.io$/.test(url.hostname)||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash)return null;
 // Upstash counts EVAL plus each internal Redis command (max nine on the
 // accepted path). Reserve half of the separately reviewed 1000-command/day
 // maximum for denials and monitoring; this is not a hard denial-volume cap.
 const ceiling=Math.min(Math.floor(daily*.95),Math.floor(redisBudget/18)),prefix='{wanderwhiz:ticketmaster:'+account+'}:';
 return async()=>{
  let state:number;
  try{
   const res=await fetchImpl(url.href,{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
    body:JSON.stringify(['EVAL',TICKETMASTER_ADMISSION_SCRIPT,2,prefix+'state:v1',prefix+'requests:v1',String(ceiling),randomUUID()]),
    signal:AbortSignal.timeout(950),redirect:'error'});
   if(!res.ok)throw Error();
   state=(await boundedRedisReceipt(res,[0,1,2,3]))??0;
  }catch{throw new ProviderHttpFailure(503,null);}
  if(state===3)throw new ProviderHttpFailure(429,null,true);
  if(state!==1)throw new ProviderHttpFailure(state===2?429:503,null);
 };
}
