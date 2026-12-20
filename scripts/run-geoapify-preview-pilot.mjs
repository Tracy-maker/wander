import {pathToFileURL} from 'node:url';
import {fallbackViaGeoapify,geoapifyConfig} from '../server/geoapify-fallback.mjs';

const branch='quality/unified-remediation';
const account='wanderwhiz-quota';
const cities=['sydney','brisbane','osaka','london','paris'];

export function pilotOptions(env){
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==branch||
    env.GEOAPIFY_PREVIEW_PILOT_ENABLED!=='true'||env.GEOAPIFY_PREVIEW_ROUTING_ENABLED==='true'||
    env.GEOAPIFY_FREE_ACCOUNT_CONFIRMED!=='true'||env.GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT!=='true'||
    env.GEOAPIFY_QUOTA_ACCOUNT!==account||
    !/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA??'')||
    env.VERCEL_GIT_COMMIT_SHA!==env.GEOAPIFY_PILOT_BUILD_SHA)return null;
 const step=Number(env.GEOAPIFY_PILOT_STEP);
 const observed=Number(env.GEOAPIFY_PILOT_OBSERVED_CREDITS);
 const date=env.GEOAPIFY_PILOT_UTC_DATE;
 if(!/^(?:[1-9]|10)$/.test(env.GEOAPIFY_PILOT_STEP??'')||
    !/^\d{1,4}$/.test(env.GEOAPIFY_PILOT_OBSERVED_CREDITS??'')||
    observed>2700||(step===1 && observed>1)||
    !/^20\d\d-\d\d-\d\d$/.test(date??''))return null;
 const utc=Date.parse(date+'T00:00:00Z');
 if(!Number.isFinite(utc)||new Date(utc).toISOString().slice(0,10)!==date)return null;
 try {
  const points=JSON.parse(env.GEOAPIFY_PILOT_PUBLIC_PINS??'');
  if(!Array.isArray(points)||points.length!==2||
     !points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&
      Math.abs(p[0])<=90&&Math.abs(p[1])<=180))return null;
  const [[a,b],[c,d]]=points;
  const rad=Math.PI/180;
  const h=Math.sin((a-c)*rad/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((b-d)*rad/2)**2;
  const meters=12742000*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
  if(!(meters>1 && meters<=2000))return null;
  return {step,observed,date,utcDay:utc/86400000,city:cities[Math.floor((step-1)/2)],
   body:{origin:points[0],destination:points[1],mode:step%2?'walk':'car',date,time:'12:00'}};
 } catch {return null;}
}

const qualify=`
local key=KEYS[1]
local step, cents, today=tonumber(ARGV[1]),tonumber(ARGV[2]),tonumber(ARGV[3])
local time=redis.call('TIME')
local now=tonumber(time[1])
if math.floor(now/86400)~=today or now%86400<45 or now%86400>=86355 then return 0 end
local v=redis.call('HMGET',key,'approval','day','used','pending','stopped','pilot_attempts')
if tonumber(v[4])~=0 or tonumber(v[5])~=0 or tonumber(v[6] or 0)~=step-1 then return 0 end
-- The owner approved treating one observed pre-pilot geocoding credit as a
-- baseline. Never edit used on an already active ledger or accept later drift.
if step==1 and (cents==0 or cents==1) and v[1]=='pending-verification-v1' and
   tonumber(v[2])==0 and tonumber(v[3])==0 then
 redis.call('HSET',key,'approval','exclusive-free-v1','day',today,'used',cents,'pilot_baseline_credits',cents)
 return 1
end
if v[1]=='exclusive-free-v1' and tonumber(v[2])==today and tonumber(v[3])==cents then return 1 end
return 0
`;

export async function runPilot(env=process.env, transport=fetch, emit=console.info){
 const input=pilotOptions(env);
 if(!input)return;
 let stage='configuration';
 try {
  const url=new URL(env.GEOAPIFY_QUOTA_REDIS_URL);
  const token=env.GEOAPIFY_QUOTA_REDIS_TOKEN;
  if(url.protocol!=='https:'||!(/^[a-z0-9-]+\.upstash\.io$/).test(url.hostname)||
     url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash||
     typeof token!=='string'||!(/^[\x21-\x7e]{16,1024}$/).test(token))return;
  const cfg=geoapifyConfig(env,transport,{pilot:true});
  if(!cfg)return;
  stage='dashboard-reconciliation';
  const proof=await transport(url,{method:'POST',redirect:'error',cache:'no-store',
   signal:AbortSignal.timeout(3000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify(['EVAL',qualify,1,'{wanderwhiz:geoapify:wanderwhiz-quota}:state:v1',
    input.step,input.observed,input.utcDay])});
  if(!proof.ok||(await proof.json())?.result!==1)throw new Error('gate');
  stage='controlled-route';
  let metering;
  cfg.onPilotOutcome=(safe)=>{metering=safe;};
  const route=await fallbackViaGeoapify(cfg,input.body,performance.now()+9000,transport);
  const km=route?.status==='ok' ? Math.round((route.routes?.[0]?.totalDistanceMeters??0)/10)/100:null;
  const actual=Number.isSafeInteger(metering?.actualCredits)?metering.actualCredits:null;
  // Fixed labels and numeric observations only; no raw responses, URLs, pins or credentials.
  emit('WANDER_GEO_PILOT '+JSON.stringify({step:input.step,city:input.city,mode:input.body.mode,
    route:route?.status==='ok'?'verified':'unavailable',km,actual,
    settled:metering?.settled===true,outcome:metering?.outcome??'no-receipt'}));
 } catch {
  emit('WANDER_GEO_PILOT blocked '+stage);
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await runPilot();
