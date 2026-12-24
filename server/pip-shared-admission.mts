import {createHmac,randomUUID} from 'node:crypto';
import {boundedRedisReceipt} from './request-security.mjs';

type Decision={status:'allow';release:()=>Promise<void>}|{status:'limited'|'unavailable'};
type Config={url:string; secret:string; prefix:string; dayLimit:number};
// One bounded transaction on admission and one best-effort release.
// Redis TIME (not client timestamps) sets windows and expiring leases. No
// raw addresses or questions are persisted. No GEOAPIFY state keys are touched.
const admitScript=`
local now=redis.call('TIME')
local seconds=tonumber(now[1])
local ms=seconds*1000+math.floor(tonumber(now[2])/1000)
local minute=math.floor(seconds/60)
local day=math.floor(seconds/86400)
local function nonnegative(n) return n and n>=0 and n==math.floor(n) end
-- Read all service counters in a single command. Once the overall service is
-- limited, stop before touching a new address key or the lease sorted set.
local service=redis.call('HMGET',KEYS[1],'day','daily','minute','count')
local currentDay,dailyCount,currentMinute,minuteCount=tonumber(service[1]),tonumber(service[2]),tonumber(service[3]),tonumber(service[4])
if service[1] or service[2] or service[3] or service[4] then
 if not nonnegative(currentDay) or not nonnegative(dailyCount) or not nonnegative(currentMinute) or not nonnegative(minuteCount) or currentDay>day or currentMinute>minute then return -1 end
end
local daily=currentDay==day and dailyCount or 0
local perMinute=currentMinute==minute and minuteCount or 0
if daily>=tonumber(ARGV[1]) or perMinute>=12 then return 0 end
local address=redis.call('HMGET',KEYS[2],'minute','count')
local addressMinute,addressCount=tonumber(address[1]),tonumber(address[2])
if address[1] or address[2] then
 if not nonnegative(addressMinute) or not nonnegative(addressCount) or addressMinute>minute then return -1 end
end
local perAddress=addressMinute==minute and addressCount or 0
if perAddress>=3 then return 0 end
redis.call('ZREMRANGEBYSCORE',KEYS[3],'-inf',ms)
if redis.call('ZCARD',KEYS[3])>=3 then return 0 end
redis.call('HSET',KEYS[1],'day',day,'daily',daily+1,'minute',minute,'count',perMinute+1)
redis.call('EXPIRE',KEYS[1],172800)
redis.call('HSET',KEYS[2],'minute',minute,'count',perAddress+1)
redis.call('EXPIRE',KEYS[2],120)
redis.call('ZADD',KEYS[3],ms+40000,ARGV[2])
redis.call('EXPIRE',KEYS[3],60)
return 1
`;
const releaseScript=`redis.call('ZREM',KEYS[1],ARGV[1]); return 1`;
function configuration(env:NodeJS.ProcessEnv):Config|null{
 if(env.PIP_SHARED_ADMISSION_ENABLED!=='true'||env.PIP_SHARED_ADMISSION_FREE_CAPACITY_CONFIRMED!=='true')return null;
 const secret=env.GEOAPIFY_QUOTA_REDIS_TOKEN;
 const dayLimit=Number(env.PIP_SHARED_ADMISSION_DAILY_LIMIT??'100');
 if(!secret||!/^[\x21-\x7e]{16,1024}$/.test(secret)||!Number.isInteger(dayLimit)||dayLimit<1||dayLimit>300)return null;
 try{
  const url=new URL(env.GEOAPIFY_QUOTA_REDIS_URL??'');
  if(url.protocol!=='https:'||!/^[a-z0-9-]+\.upstash\.io$/.test(url.hostname)||url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return null;
  if(env.VERCEL_ENV!=='production'&&env.VERCEL_ENV!=='preview')return null;
  // All approved deployments that share this Redis instance also share admission.
  return {url:url.href,secret,prefix:'{wanderwhiz:pip-admission}:',dayLimit};
 }catch{return null;}
}
export function createPipSharedAdmission({env=process.env,fetchImpl=fetch}: {env?:NodeJS.ProcessEnv;fetchImpl?:typeof fetch}={}){
 const required=env.PIP_SHARED_ADMISSION_ENABLED==='true';
 const cfg=configuration(env);
 async function command(args:unknown[]){
  if(!cfg)return null;
  try{
   const res=await fetchImpl(cfg.url,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(1200),
    headers:{Authorization:'Bearer '+cfg.secret,'Content-Type':'application/json'},body:JSON.stringify(args)});
   if(!res.ok)return null;
   return await boundedRedisReceipt(res,[0,1]);
  }catch{return null;}
 }
 // A switch enabled without a verified configuration fails closed; neither an
 // outage nor ambiguous acknowledgement may start an unmetered provider call.
 return {required,async admit(address:string):Promise<Decision>{
  if(!required)return {status:'allow',release:async()=>{}};
  if(!cfg)return {status:'unavailable'};
  const id=randomUUID(),ip=createHmac('sha256',cfg.secret).update(address).digest('hex');
  const flight=cfg.prefix+'leases';
  const result=await command(['EVAL',admitScript,3,cfg.prefix+'service',cfg.prefix+'ip:'+ip,flight,cfg.dayLimit,id]);
  if(result!==1)return {status:result===0?'limited':'unavailable'};
  let released=false;
  return {status:'allow',release:async()=>{
   if(released)return;released=true;
   // A failed or lost acknowledgement is not retried; the 40s lease recovers.
   await command(['EVAL',releaseScript,1,flight,id]);
  }};
 }};
}
