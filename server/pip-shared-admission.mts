import {createHmac,randomUUID} from 'node:crypto';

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
local currentDay=tonumber(redis.call('HGET',KEYS[1],'day'))
local currentMinute=tonumber(redis.call('HGET',KEYS[1],'minute'))
local daily=currentDay==day and tonumber(redis.call('HGET',KEYS[1],'daily')) or 0
local perMinute=currentMinute==minute and tonumber(redis.call('HGET',KEYS[1],'count')) or 0
local addressMinute=tonumber(redis.call('HGET',KEYS[2],'minute'))
local perAddress=addressMinute==minute and tonumber(redis.call('HGET',KEYS[2],'count')) or 0
redis.call('ZREMRANGEBYSCORE',KEYS[3],'-inf',ms)
if daily>=tonumber(ARGV[1]) or perMinute>=12 or perAddress>=3 or redis.call('ZCARD',KEYS[3])>=3 then return 0 end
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
   const data=await res.json();
   return !data?.error&&[0,1].includes(data?.result)?data.result:null;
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
