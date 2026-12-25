import {createHash} from 'node:crypto';
import {approvedPreviewRef,isLegacySharedPreview} from './preview-authorization.mjs';
import {geoapifyCredits,geoapifyWaypoints,queryGeoapify} from './geoapify-provider.mjs';
import {createGeoapifyQuota,GEOAPIFY_DAILY_LIMIT,GEOAPIFY_ROUTE_REJECTED,GEOAPIFY_UNCERTAIN_RISK_CREDITS} from './geoapify-quota.mjs';

const APP_MAX_STOPS=10;
const CACHE_TTL_MS=120_000;
const MAX_ENTRIES=48;
const routes=new Map();
const inFlight=new Map();

const RADIANS=Math.PI/180;
const SHORT_ROAD_METERS=2000;
// The estimate controls admission; it is not Geoapify's maximum return distance.
// Four times great-circle length plus 500 km per hop reserves at least one
// additional billed credit per hop without pretending a bounded detour.
export function estimateGeoapifyReservation(points){
 const hops=points.length-1;
 let lowerBound=0;
 for(let i=1;i<points.length;i++){
  const [latA,lonA]=points[i-1], [latB,lonB]=points[i];
  const a=Math.sin((latB-latA)*RADIANS/2)**2+
   Math.cos(latA*RADIANS)*Math.cos(latB*RADIANS)*Math.sin((lonB-lonA)*RADIANS/2)**2;
  lowerBound+=12_742_000*Math.asin(Math.sqrt(Math.max(0,Math.min(1,a))));
 }
 return {credits:geoapifyCredits(hops,500_000*hops+Math.ceil(4*lowerBound)),
  conservativeEligible:hops===1&&lowerBound>0&&lowerBound<=SHORT_ROAD_METERS};
}

export function geoapifyConfig(env,fetcher=fetch,{pilot=false}={}){
 const apiKey=env.GEOAPIFY_API_KEY?.trim();
 if(env.GEOAPIFY_FREE_ACCOUNT_CONFIRMED!=='true'||!apiKey)return null;
 const pilotStep=/^(?:[1-9]|10)$/.test(env.GEOAPIFY_PILOT_STEP??'')?Number(env.GEOAPIFY_PILOT_STEP):null;
 if(env.VERCEL_ENV==='production'){
  // Production activation is not a Preview promotion. Pin permission to one
  // explicitly reviewed Main build and the existing account-wide ledger.
  const sha=env.VERCEL_GIT_COMMIT_SHA;
  let ledgerOrigin;
  try{ledgerOrigin=new URL(env.GEOAPIFY_QUOTA_REDIS_URL).origin;}catch{return null;}
  if(pilot||env.VERCEL_GIT_COMMIT_REF!=='main'||!/^[0-9a-f]{40}$/.test(sha??'')||
   sha!==env.GEOAPIFY_PRODUCTION_RELEASE_SHA||env.GEOAPIFY_PRODUCTION_ROUTING_ENABLED!=='true'||
   env.GEOAPIFY_PRODUCTION_LEDGER_VERIFIED!=='true'||env.GEOAPIFY_QUOTA_ACCOUNT!=='wanderwhiz-quota'||
   ledgerOrigin!==env.GEOAPIFY_PRODUCTION_SHARED_LEDGER_ORIGIN||
   env.GEOAPIFY_PREVIEW_PILOT_ENABLED==='true'||env.GEOAPIFY_PREVIEW_ROUTING_ENABLED==='true')return null;
 }else{
  if(env.VERCEL_ENV!=='preview')return null;
  // Existing pilot/reconciliation approvals stay on their historical deployment.
  const legacy=isLegacySharedPreview(env)&&env.GEOAPIFY_APPROVED_PREVIEW_REF===undefined;
  if(!legacy){
   let ledgerOrigin;
   try{ledgerOrigin=new URL(env.GEOAPIFY_QUOTA_REDIS_URL).origin;}catch{return null;}
   if(pilot||!approvedPreviewRef(env,'GEOAPIFY_APPROVED_PREVIEW_REF')||
    env.GEOAPIFY_PREVIEW_LEDGER_VERIFIED!=='true'||env.GEOAPIFY_QUOTA_ACCOUNT!=='wanderwhiz-quota'||
    ledgerOrigin!==env.GEOAPIFY_PREVIEW_SHARED_LEDGER_ORIGIN||
    env.GEOAPIFY_PREVIEW_TRANSIT_ENABLED==='true')return null;
  }
  if(pilot){
   if(env.GEOAPIFY_PREVIEW_ROUTING_ENABLED==='true'||env.GEOAPIFY_PREVIEW_PILOT_ENABLED!=='true'||env.GEOAPIFY_PILOT_RECONCILED==='true'||pilotStep===null)return null;
  }else if(env.GEOAPIFY_PREVIEW_PILOT_ENABLED==='true'||env.GEOAPIFY_PREVIEW_ROUTING_ENABLED!=='true'||env.GEOAPIFY_PILOT_RECONCILED!=='true')return null;
 }
 const quota=createGeoapifyQuota({env,fetchImpl:fetcher});
 if(!quota)return null;
 return {apiKey,quota,pilot,pilotStep,account:env.GEOAPIFY_QUOTA_ACCOUNT,
  transit:!pilot&&env.VERCEL_ENV==='preview'&&env.GEOAPIFY_PREVIEW_TRANSIT_ENABLED==='true'};
}

const digest=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const fingerprintFor=(body,points)=>digest(body.mode,points);
const memoFor=(config,body,fingerprint)=>digest(config.account,config.apiKey,config.pilot?config.pilotStep:0,fingerprint,...(body.mode==='transit'?[]:[body.date,body.time]));

// Reuse the existing exact short-lived cache and in-flight response before
// charging a caller for *new* route work. No Redis/provider request occurs
// during lookup; a failed, expired or unmatched request cannot bypass admission.
export function reusableGeoapifyRoute(config,body){
 if(!config||config.pilot||!(['walk','car'].includes(body.mode)||body.mode==='transit'&&config.transit))return null;
 const points=geoapifyWaypoints(body);
 if(!points||points.length<2||points.length>APP_MAX_STOPS)return null;
 const memo=memoFor(config,body,fingerprintFor(body,points));
 const entry=routes.get(memo);
 if(entry&&entry.expires>performance.now())return {result:entry.result};
 if(entry)routes.delete(memo);
 const pending=inFlight.get(memo);
 return pending?{result:pending}:null;
}

export function geoapifyCapability(config){
 return config&&!config.pilot?{maxWaypoints:APP_MAX_STOPS,...(config.transit?{transit:true}:{})}:undefined;
}

export async function fallbackViaGeoapify(config,body,deadline,fetcher){
 const now=performance.now();
 if(!config||!(['walk','car'].includes(body.mode)||(body.mode==='transit'&&config.transit&&!config.pilot))||deadline-now<2000||
  (config.pilot&&(!Number.isSafeInteger(config.pilotStep)||config.pilotStep<1||config.pilotStep>10)))return null;
 const points=geoapifyWaypoints(body);
 if(!points||points.length<2||points.length>APP_MAX_STOPS)return null;
 const hops=points.length-1;
 const {credits:reserved,conservativeEligible}=estimateGeoapifyReservation(points);
 if(!Number.isSafeInteger(reserved)||reserved<=0||reserved>2850||(config.pilot&&!conservativeEligible))return null;
 // No persistence, no raw waypoint cache keys, no shared/public HTTP caches.
 // A verified, fully accounted data gap may be cached briefly by exact request;
 // its status remains partial/unavailable and never becomes a full route.
 const vendorFingerprint=fingerprintFor(body,points);
 const memo=memoFor(config,body,vendorFingerprint);
 for(const [k,v] of routes)if(v.expires<=now)routes.delete(k);
 if(!config.pilot&&routes.has(memo))return routes.get(memo).result;
 if(inFlight.has(memo))return inFlight.get(memo);
 if(inFlight.size>=MAX_ENTRIES)return null;
 const pilotOutcome=(outcome,actualCredits=null,settled=false,diagnostic=null,upstreamStatus=null)=>{
  if(config.pilot){
   try{config.onPilotOutcome?.({outcome,actualCredits,reserved,settled});}catch{/* Only diagnostics. */}
  } else if(outcome!=='verified'){
   // Operational evidence only; never log coordinates, request fingerprints,
   // API keys, response payloads, identities, or raw provider error messages.
   console.warn('Geoapify routing guard', {outcome,mode:body.mode,hops,reserved,actualCredits,settled,
    ...(diagnostic?{reason:diagnostic.reason,failedLegs:diagnostic.failedLegs}:{}),
    ...(Number.isInteger(upstreamStatus)?{upstreamStatus}:{})});
  }
 };
 const request=(async()=>{
  const permit=await config.quota.reserve(reserved,vendorFingerprint,{retryRate:!config.pilot,reportDailyLimit:true,conservativeEligible:body.mode!=='transit'&&conservativeEligible,...(config.pilot?{pilot:true,pilotStep:config.pilotStep}:{uncertainRiskCredits:body.mode==='transit'?0:GEOAPIFY_UNCERTAIN_RISK_CREDITS})});
  if(permit===GEOAPIFY_DAILY_LIMIT){pilotOutcome('daily-limit');return permit;}
  if(permit===GEOAPIFY_ROUTE_REJECTED){
   // Only the durable exact fingerprint marker can produce this decision.
   // No new provider call, charge, or local TTL extension from a cache hit.
   return {status:'no_verified_route',routes:[]};
  }
  const remaining=Math.floor(deadline-performance.now());
  if(!permit){pilotOutcome('not-admitted');return null;}
  // A whole-day request needs enough time to finish; cancel before dispatch
  // rather than intentionally leave a nearly expired billed request. Reserve
  // 2.2 seconds for the durable completion and its one exact-id transport retry.
  if(remaining<(hops>1?6500:3000)||!config.quota.isFresh(permit)){
   await config.quota.cancelUnsent(permit);
   pilotOutcome('expired-permit');
   return null;
  }
  const native=await queryGeoapify(body,{apiKey:config.apiKey,fetcher,timeout:Math.min(hops>1?9000:4800,remaining-2200)});
  const actual=native.actualCredits;
  if(!Number.isSafeInteger(actual)||actual<hops){
   // Free-plan availability policy: a dispatched request can have an
   // unknown charge even after ordinary routing/transport errors. Retain
   // the entire estimate plus pre-admitted 50-credit risk charge atomically,
   // and open a bounded circuit. Never treat it as an actual billed amount.
   // Keep pilots, invalid request/config, authorization/payment and unusual
   // client errors under the original manual reconciliation rule.
   const status=native.upstreamStatus, reason=native.diagnostic?.reason;
   const retryableUnknown=!config.pilot&&body.mode!=='transit'&&!['invalid_request','provider_auth_or_config'].includes(reason)&&
    (status===null||status===200||[400,408,422,429].includes(status)||status>=500&&status<=599);
   if(retryableUnknown&&typeof config.quota.settleUncertain==='function'){
    const documentedPathRejection=status===400&&native.result?.status==='no_verified_route'&&
     ['provider_no_nearby_edge','provider_no_connection','provider_distance_limit'].includes(reason);
    const closed=await config.quota.settleUncertain(permit,documentedPathRejection?'route-rejected':'temporary');
    pilotOutcome(closed==='route-rejected'?'uncertain-billing-route-rejected':closed==='cooldown'?'unknown-billing-cooldown':closed==='paused'?'unknown-billing-cross-utc':'settlement-unconfirmed',
     null,Boolean(closed),native.diagnostic,status);
    // Only affirmative durable accounting allows a negative result.
    // Never retry the failed supplier request, interpret it as free,
    // identify an individual pin from a batch error or invent geometry.
    if(documentedPathRejection&&closed==='route-rejected'){
     if(routes.size>=MAX_ENTRIES)routes.delete(routes.keys().next().value);
     routes.set(memo,{result:native.result,expires:performance.now()+CACHE_TTL_MS});
     return native.result;
    }
   }else{
    const stopped=await config.quota.suspend(permit);
    pilotOutcome(stopped?'unknown-billing':'settlement-unconfirmed',null,false,native.diagnostic,status);
   }
   return null;
  }
  // Charge known usage even when geometry cannot be shared or usage was
  // unexpected, and persist the pause in that same transaction.
  const unusualPilot=config.pilot&&(actual!==1||
   (native.result?.routes?.[0]?.totalDistanceMeters??Infinity)>20_000);
  // A successful provider response with independently verified, in-reserve
  // billing may contain unusable geometry or no transit boarding evidence.
  // Never publish that geometry or refund its reserve. This is a data gap,
  // distinct from an unaccounted supplier charge.
  // Unknown/mismatched billing, an overrun, pilot anomaly or failed settlement
  // still fails closed across the entire account as before.
  const meteredGeometryGap=['no_verified_route','partial'].includes(native.result?.status)&&actual<=reserved&&!config.pilot;
  if(actual>reserved||unusualPilot||native.result?.status!=='ok'&&!meteredGeometryGap){
   const booked=await config.quota.settleAndPause(permit,actual);
   pilotOutcome(booked?(actual>reserved?'overspend-paused':unusualPilot?'pilot-anomaly-paused':'invalid-route-paused'):'settlement-unconfirmed',actual,booked);
   return null;
  }
  // The first live short transit probe's aggregate billing changed by two
  // credits while the distance formula reported one. Keep the full original
  // reservation for transit until provider-specific billing is reconciled;
  // never refund the conservative buffer based only on a transit response.
  // Road-mode reconciliation is unchanged.
  // A well-metered but unusable shape is a route-data gap, not proof of an
  // accounting anomaly. Keep the **entire** reservation for it (no refund),
  // never publish geometry, and retain the single shared 95% admission policy.
  const bookedCredits=body.mode==='transit'||meteredGeometryGap?Math.max(actual,reserved):actual;
  if(!await config.quota.settle(permit,bookedCredits)){
   // An uncertain write leaves the shared pending guard in place if it did not commit.
   pilotOutcome('settlement-unconfirmed',actual);
   return null;
  }
  if(!config.pilot){
   if(routes.size>=MAX_ENTRIES)routes.delete(routes.keys().next().value);
   routes.set(memo,{result:native.result,expires:performance.now()+CACHE_TTL_MS});
  }
  pilotOutcome(meteredGeometryGap?'metered-geometry-gap':'verified',actual,true,native.diagnostic,native.upstreamStatus);
  return native.result;
 })().catch(()=>{pilotOutcome('quota-or-provider-error');return null;});
 inFlight.set(memo,request);
 try{return await request;}finally{inFlight.delete(memo);}
}
