import {createHash} from 'node:crypto';
export const DAILY_QUESTIONS=10, DAILY_MODEL_CALLS=100;
export const quotaError=()=>Object.assign(Error('Pip’s free allowance is used up for today. Please come back tomorrow (UTC).'),{status:429,code:'DAILY_LIMIT'});
const unavailable=()=>Object.assign(Error('Free quota protection is unavailable. Pip’s AI is paused.'),{status:503,code:'QUOTA_UNAVAILABLE'});
// A single Redis script atomically checks and reserves each call across all serverless instances.
const RESERVE="if redis.call('EXISTS',KEYS[2])==1 then return 0 end; local n=tonumber(redis.call('GET',KEYS[1]) or '0'); if n>=tonumber(ARGV[1]) then return 0 end; redis.call('INCR',KEYS[1]); redis.call('EXPIRE',KEYS[1],ARGV[2]); return 1";
export function createDailyQuota({env=process.env,fetchImpl=fetch,now=Date.now}={}){
 let url;try{const u=new URL(env.UPSTASH_REDIS_REST_URL||'');if(u.protocol==='https:'&&u.hostname.endsWith('.upstash.io')&&!u.port&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash)url=u.origin;}catch{}
 const token=env.UPSTASH_REDIS_REST_TOKEN;
 async function command(args){if(!url||!token)throw unavailable();try{const r=await fetchImpl(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(3500),redirect:'error'});if(!r.ok)throw Error();const d=await r.json();if(d.error||d.result===undefined)throw Error();return d.result;}catch{throw unavailable();}}
 function keys(){const d=new Date(now()),day=d.toISOString().slice(0,10);return {prefix:'wander:pip:'+day,ttl:Math.max(1,Math.ceil((Date.parse(day+'T00:00:00Z')+86400000-d.getTime())/1000))};}
 async function reserve(kind,limit){const {prefix,ttl}=keys();const v=await command(['EVAL',RESERVE,'2',prefix+':'+kind,prefix+':blocked',String(limit),String(ttl)]);if(Number(v)!==1)throw quotaError();}
 return {reserveQuestion:ip=>reserve('visitor:'+createHash('sha256').update(String(ip)).digest('hex').slice(0,32),DAILY_QUESTIONS),reserveModel:()=>reserve('model',DAILY_MODEL_CALLS),block:async()=>{const {prefix,ttl}=keys();await command(['SET',prefix+':blocked','1','EX',String(ttl)]);}};
}
export function guardedCompletion(complete,quota){return async(...args)=>{await quota.reserveModel();try{return await complete(...args);}catch(e){if(e.code==='PROVIDER_LIMIT'){await quota.block();throw quotaError();}throw e;}};}
