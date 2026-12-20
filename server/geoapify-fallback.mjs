import {createHash} from 'node:crypto';
import {geoapifyCredits,geoapifyWaypoints,queryGeoapify} from './geoapify-provider.mjs';
import {createGeoapifyQuota,GEOAPIFY_DAILY_LIMIT} from './geoapify-quota.mjs';

const APP_MAX_STOPS=10;
const CACHE_TTL_MS=120_000;
const MAX_ENTRIES=48;
const routes=new Map();
const inFlight=new Map();

function positiveInteger(value){
 return /^\d{1,9}$/.test(value??'')&&Number(value)>0?Number(value):null;
}

export function geoapifyConfig(env,fetcher=fetch){
 // These limits must be vendor-confirmed upper bounds on returned roadway
 // distance PER LEG, not great-circle input limits or estimated detours.
 const walk=positiveInteger(env.GEOAPIFY_MAX_BILLABLE_WALK_LEG_METERS);
 const car=positiveInteger(env.GEOAPIFY_MAX_BILLABLE_DRIVE_LEG_METERS);
 const apiKey=env.GEOAPIFY_API_KEY?.trim();
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='quality/unified-remediation'||
  env.GEOAPIFY_PREVIEW_ROUTING_ENABLED!=='true'||!apiKey||!walk||!car)return null;
 const quota=createGeoapifyQuota({env,fetchImpl:fetcher});
 if(!quota)return null;
 return {apiKey,quota,walk,car,account:env.GEOAPIFY_QUOTA_ACCOUNT};
}

const digest=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
export function geoapifyCapability(config){
 return config?{maxWaypoints:APP_MAX_STOPS}:undefined;
}

export async function fallbackViaGeoapify(config,body,deadline,fetcher){
 const now=performance.now();
 if(!config||!['walk','car'].includes(body.mode)||deadline-now<2000)return null;
 const points=geoapifyWaypoints(body);
 if(!points||points.length<2||points.length>APP_MAX_STOPS)return null;
 const hops=points.length-1;
 const maxMeters=config[body.mode]*hops;
 const reserved=geoapifyCredits(hops,maxMeters);
 if(!Number.isSafeInteger(reserved)||reserved<=0||reserved>2850)return null;
 // No persistence, no raw waypoint cache keys, no shared/public HTTP caches.
 // A successful fractional/unavailable reply never becomes a cache entry.
 const vendorFingerprint=digest(body.mode,points);
 const memo=digest(config.account,config.apiKey,config[body.mode],vendorFingerprint,body.date,body.time);
 for(const [k,v] of routes)if(v.expires<=now)routes.delete(k);
 if(routes.has(memo))return routes.get(memo).result;
 if(inFlight.has(memo))return inFlight.get(memo);
 if(inFlight.size>=MAX_ENTRIES)return null;
 const request=(async()=>{
  const permit=await config.quota.reserve(reserved,vendorFingerprint,{retryRate:true,reportDailyLimit:true});
  if(permit===GEOAPIFY_DAILY_LIMIT)return permit;
  const remaining=Math.floor(deadline-performance.now());
  if(!permit||remaining<1800||!config.quota.isFresh(permit))return null;
  const native=await queryGeoapify(body,{apiKey:config.apiKey,fetcher,timeout:Math.min(4800,remaining-800)});
  const actual=native.actualCredits;
  if(Number.isSafeInteger(actual)&&actual>reserved){
   // Ledger puts the entire account in a persistent safety stop.
   await config.quota.settle(permit,actual);
   return null;
  }
  if(native.upstreamStatus===429||native.upstreamStatus===402){
   await config.quota.suspend(permit);
   return null;
  }
  if(native.result?.status!=='ok'||!Number.isSafeInteger(actual)||actual<hops)return null;
  // A failed settlement leaves the original reservation intact; never credit
  // back failed or indeterminate requests. Do not publish unaccounted routes.
  if(!await config.quota.settle(permit,actual))return null;
  if(routes.size>=MAX_ENTRIES)routes.delete(routes.keys().next().value);
  routes.set(memo,{result:native.result,expires:performance.now()+CACHE_TTL_MS});
  return native.result;
 })().catch(()=>null);
 inFlight.set(memo,request);
 try{return await request;}finally{inFlight.delete(memo);}
}
