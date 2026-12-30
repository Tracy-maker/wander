import {boundedProviderJson} from './request-security.mjs';
import {isIP} from 'node:net';
import {createHash} from 'node:crypto';
import {isLegacySharedPreview,isProtectedRouterPreviewApproved} from './preview-authorization.mjs';
import {packTargets,sharedFootprints} from './shared-road-packs.mjs';
import {GEOAPIFY_DAILY_LIMIT} from './geoapify-quota.mjs';
import {fallbackViaGeoapify,geoapifyCapability,geoapifyConfig,reusableGeoapifyRoute} from './geoapify-fallback.mjs';
import {decodeRoutePolyline} from '../src/utils/routePolyline.mjs';
import {sameRoutePoint} from './geoapify-provider.mjs';

export function validRouteRequest(v){
 if(!v||typeof v!=='object'||!['walk','car'].includes(v.mode))return false;
 if(typeof v.date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(v.date)||typeof v.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.time))return false;
 const date=new Date(v.date+'T00:00:00Z'); if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==v.date)return false;
 const coordinate=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
 if(!coordinate(v.origin)||!coordinate(v.destination))return false;
 return v.waypoints===undefined||(v.mode!=='transit'&&Array.isArray(v.waypoints)&&v.waypoints.length>=1&&v.waypoints.length<=8&&v.waypoints.every(coordinate));
}
export const unavailable=()=>({status:'unavailable',routes:[]});
const modes=['walk','car','transit'];
// Every routing mode shares the same graph cold start on the scoped QA deployment.
const PREVIEW_COLD_QUERY_MS=37000;
const inside=([lat,lon],[south,north,west,east])=>lat>=south&&lat<=north&&lon>=west&&lon<=east;
function safeUrl(v){
 try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
// A platform token is only for the explicitly scoped QA deployments and never follows redirects.
function isTrustedPreviewTarget(target,value){
 try{
  const allowed=new URL(value);
  return allowed.protocol==='https:'&&allowed.hostname.endsWith('.vercel.app')&&
   !allowed.username&&!allowed.password&&!allowed.port&&allowed.origin===target.origin;
 }catch{return false;}
}
function providers(env,ends){
 let rows=[];
 const packOverrides=new WeakMap();
 try{
  const raw=env.ROUTE_ESTIMATE_REGIONS??'[]';
  if(raw.length<=24000){const data=JSON.parse(raw);if(Array.isArray(data))rows=data.slice(0,80);}
 }catch{/* Invalid optional configuration does not allow arbitrary routing. */}
 if(isLegacySharedPreview(env)&&env.ROUTE_ESTIMATE_SHARED_PILOT_ZERO_OVERAGE_CONFIRMED==='true'){
  const targets=packTargets(env.ROUTE_ESTIMATE_SHARED_PACK_TARGETS);
  // Only the documented legacy footprints exist on the compatibility image.
  // Unbound new packs are not exposed as covered or sent to a wrong graph.
  rows.push(...sharedFootprints(ends).filter(row=>row.compatibility||targets.has(row.packId)).map(({id,bounds,packId})=>{
   const row={
   id,bounds,modes:['walk','car'],maxConcurrentLegs:1,
   urlEnv:'ROUTE_ESTIMATE_SHARED_PILOT_URL',
   tokenEnv:'ROUTE_ESTIMATE_SHARED_PILOT_TOKEN',
   previewTrustEnv:'ROUTE_ESTIMATE_SHARED_PILOT_PREVIEW_TRUSTED_URL',
   attributionUrl:'https://www.openstreetmap.org/copyright',
   };
   if(targets.has(packId))packOverrides.set(row,targets.get(packId));
   return row;
  }));
 }
 if(env.ROUTE_ESTIMATE_WORLD_ROAD_URL&&env.ROUTE_ESTIMATE_WORLD_ROAD_ZERO_OVERAGE_CONFIRMED==='true'){
  rows.push({id:'global-road',bounds:null,modes:['walk','car'],urlEnv:'ROUTE_ESTIMATE_WORLD_ROAD_URL',tokenEnv:'ROUTE_ESTIMATE_WORLD_ROAD_TOKEN'});
 }
 const seen=new Set();
 return rows.flatMap(entry=>{
  if(!entry||typeof entry.id!=='string'||!/^[a-z][a-z0-9-]{0,31}$/.test(entry.id)||seen.has(entry.id))return [];
  const {id,bounds,modes:entryModes,urlEnv,tokenEnv='ROUTE_ESTIMATE_TOKEN',previewTrustEnv,officialUrl,attributionUrl}=entry;
  if(!Array.isArray(entryModes)||!entryModes.length||!entryModes.every(mode=>modes.includes(mode)))return [];
  const roadModes=entryModes.filter(mode=>mode==='walk'||mode==='car');
  if(!roadModes.length)return [];
  if(urlEnv==='ROUTE_ESTIMATE_WORLD_ROAD_URL'&&(bounds!==null||id!=='global-road'))return [];
  if(bounds===null){
   if(entryModes.includes('transit')||urlEnv!=='ROUTE_ESTIMATE_WORLD_ROAD_URL'||tokenEnv!=='ROUTE_ESTIMATE_WORLD_ROAD_TOKEN'||env.ROUTE_ESTIMATE_WORLD_ROAD_ZERO_OVERAGE_CONFIRMED!=='true')return [];
  }
  else if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[0]<-90||bounds[1]>90||bounds[2]<-180||bounds[3]>180||bounds[0]>=bounds[1]||bounds[2]>=bounds[3])return [];
  const packOrigin=packOverrides.get(entry);
  if(!packOrigin&&(typeof urlEnv!=='string'||!/^ROUTE_ESTIMATE_[A-Z0-9_]{1,48}_URL$/.test(urlEnv)||!Object.hasOwn(env,urlEnv)))return [];
  if(typeof tokenEnv!=='string'||!/^ROUTE_ESTIMATE(?:_[A-Z0-9_]{1,48})?_TOKEN$/.test(tokenEnv)||!Object.hasOwn(env,tokenEnv)||!env[tokenEnv])return [];
  try{
   const target=new URL('/v1/check',packOrigin??env[urlEnv]);
   if(target.protocol!=='https:'&&!(env.NODE_ENV!=='production'&&['127.0.0.1','localhost'].includes(target.hostname)&&target.protocol==='http:'))return [];
   if(target.username||target.password)return [];
   if(env.NODE_ENV==='production'&&(isIP(target.hostname.replace(/^\[|\]$/g,''))||/^(?:localhost|.+\.localhost|.+\.local)$/i.test(target.hostname)))return [];
   let trustedPreview=isTrustedPreviewTarget(target,env.ROUTE_ESTIMATE_PREVIEW_TRUSTED_URL);
   if(previewTrustEnv!==undefined){
    // New protected routers must have separate, explicit exact-origin approval and a dedicated regional credential.
    if(!bounds||typeof previewTrustEnv!=='string'||!/^ROUTE_ESTIMATE_[A-Z0-9_]{1,48}_PREVIEW_TRUSTED_URL$/.test(previewTrustEnv)
     ||previewTrustEnv===urlEnv||tokenEnv==='ROUTE_ESTIMATE_TOKEN'||tokenEnv==='ROUTE_ESTIMATE_WORLD_ROAD_TOKEN'
     ||(!packOrigin&&(!Object.hasOwn(env,previewTrustEnv)||!isTrustedPreviewTarget(target,env[previewTrustEnv]))))return [];
    trustedPreview=true;
   }
   if(trustedPreview&&!isProtectedRouterPreviewApproved(env))return [];
   seen.add(id);
   return [{id,bounds,trustedPreview,maxConcurrentLegs:entry.maxConcurrentLegs===1?1:undefined,modes:[...new Set(roadModes)],officialUrl:safeUrl(officialUrl),attributionUrl:safeUrl(attributionUrl),target,token:env[tokenEnv]}];
  }catch{return [];}
 }).sort((a,b)=>Number(a.bounds===null)-Number(b.bounds===null));
}
// An explicitly enabled production backup with invalid authorization or
// configuration is not a geographic coverage gap. Report only the public
// availability flag, never the cause, credential, deployment pin or ledger.
const unavailableRoadConfiguration=(env,geo)=>!geo&&env.VERCEL_ENV==='production'&&env.GEOAPIFY_PRODUCTION_ROUTING_ENABLED==='true';
export function routeCoverage(env=process.env){
 const geoapifyFallback=geoapifyCapability(geoapifyConfig(env));
 return {version:1,...(geoapifyFallback?{geoapifyFallback}:unavailableRoadConfiguration(env,geoapifyFallback)?{roadFallbackUnavailable:true}:{}),regions:providers(env).map(({id,bounds,modes,officialUrl,attributionUrl,trustedPreview,maxConcurrentLegs})=>({id,bounds,modes,officialUrl,attributionUrl,...(trustedPreview?{coldStart:true}:{}),...(maxConcurrentLegs===1?{maxConcurrentLegs}:{})}))};
}
const hits=new Map();
// Process-local coalescing only while the exact route is in flight. A settled
// route, failure, and precise itinerary coordinates are not kept in this map.
const inFlightRoutes=new Map();
const MAX_IN_FLIGHT_ROUTES=64;
const CLIENT_WORK_LIMIT=12;
// Cache hits and duplicate waiters do not dispatch a provider request, but
// they still count toward a separate bounded HTTP overhead limit.
const CLIENT_REQUEST_LIMIT=60;
const CLIENT_WINDOW_MS=60_000;
let activeUncoalesced=0;
function coalescingKey(body,selected,fallback,pairs,geo){
 const scope=p=>p&&[p.id,p.target.origin,p.token];
 return createHash('sha256').update(JSON.stringify([body.mode,body.date,body.time,body.origin,body.destination,body.waypoints,
  scope(selected),scope(fallback),pairs?.map(pair=>pair.providers.map(scope)),geo&&[geo.account,geo.apiKey]])).digest('hex');
}
function eligibleProviders(env,ends,mode){
 return providers(env,ends).filter(p=>p.modes.includes(mode)&&(!p.bounds||ends.every(point=>inside(point,p.bounds))));
}
const missing=()=>({status:'not_covered',routes:[]});
const verifiedRoadShape=(geometry)=>{
 if(typeof geometry!=='string'||!geometry)return false;
 try{
  const points=decodeRoutePolyline(geometry);
  return points.length>1&&points.some(([lat,lon])=>lat!==points[0][0]||lon!==points[0][1]);
 }catch{return false;}
};
const usableRoadResult=(result,mode)=>{
 const route=result?.routes?.[0], expected=mode==='walk'?'WALK':'CAR';
 return result?.status==='ok'&&Number.isFinite(route?.totalSeconds)&&route.totalSeconds>0&&
  route.legs?.length>0&&route.legs.every(leg=>leg?.mode===expected&&leg.geometrySource==='street_network'&&
   Number.isFinite(leg.distance)&&leg.distance>0&&verifiedRoadShape(leg.legGeometry?.points));
};

// Regional, legacy and metered street-network evidence must all connect the
// requested map pins. A structurally valid polyline from another trip or city
// is not a verified route. The bounded 250m snap matches the existing native
// Geoapify adapter; do not invent geometry or relax provider/billing controls.
const MAX_ROAD_SNAP_METERS=250;
function roadMeters([a,b],[c,d]){
 const rad=Math.PI/180;
 const h=Math.sin((a-c)*rad/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((b-d)*rad/2)**2;
 return 12742000*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}
function roadMatchesRequest(result,body){
 if(!usableRoadResult(result,body.mode))return false;
 try{
  const legs=result.routes[0].legs;
  let previous=body.origin;
  for(const leg of legs){
   const points=decodeRoutePolyline(leg.legGeometry.points);
   if(roadMeters(previous,points[0])>MAX_ROAD_SNAP_METERS)return false;
   previous=points.at(-1);
  }
  return roadMeters(previous,body.destination)<=MAX_ROAD_SNAP_METERS;
 }catch{return false;}
}

export async function resolveRoute(body,ip,env=process.env,fetcher=fetch,getOidcToken){
 // Public transport was retired. Fail before provider selection, quota admission or any network request.
 if(!body||!['walk','car'].includes(body.mode))return {status:'not_covered',routes:[]};
 if(!body.waypoints?.length&&sameRoutePoint(body.origin,body.destination))return {status:'no_verified_route',routes:[]};
 const ends=[body.origin,body.destination];
 const configuredGeo=geoapifyConfig(env,fetcher);
 const geo=body.mode==='transit'&&!configuredGeo?.transit?null:configuredGeo;
 const multi=Boolean(body.waypoints?.length);
 const eligible=multi?[]:eligibleProviders(env,ends,body.mode);
 const [selected]=eligible;
 const pairs=multi?roadLegRequests(body,env):null;
 const configurationGap=body.mode!=='transit'&&unavailableRoadConfiguration(env,configuredGeo);
 const publicResult=result=>configurationGap&&result.status!=='ok'?{
  ...result,status:result.status==='partial'?'partial':'unavailable',notice:'route_service_configuration',
 }:result;
 if(!selected&&!geo&&!pairs?.some(pair=>pair.providers.length))return publicResult(missing());
 const now=Date.now();
 for(const [k,t] of hits)if(t.until<=now)hits.delete(k);
 if(!hits.has(ip)&&hits.size>=1000)return unavailable();
 const bucket=hits.get(ip)||{requests:0,work:0,until:now+CLIENT_WINDOW_MS};hits.set(ip,bucket);
 const rateLimited=()=>{
  console.info('Route request guard',{reason:'route_rate_limited',mode:body.mode});
  return {...unavailable(),notice:'route_rate_limited'};
 };
 if(bucket.requests>=CLIENT_REQUEST_LIMIT)return rateLimited();
 bucket.requests++;
 const fallback=selected?.bounds&&eligible.find(p=>p.bounds===null&&p.target.origin!==selected.target.origin);
 // Authenticated protected Preview work must never be shared with another
 // caller, including a multi-stop request with one protected regional leg.
 const privateWork=selected?.trustedPreview||fallback?.trustedPreview||pairs?.some(pair=>pair.providers.some(p=>p.trustedPreview));
 const key=privateWork?null:coalescingKey(body,selected,fallback,pairs,geo);
 const pending=key&&inFlightRoutes.get(key);
 if(pending)return publicResult(await pending);
 const regionalHops=pairs?.filter(pair=>pair.providers.length).length??(selected?1:0);
 // A wholly uncovered ordered batch is ONE actual native request, regardless
 // of the number of billable legs. The account-wide Redis reservation still
 // charges every hop and distance band; this local cap protects operations,
 // not credits. Preserve weighted work for regional per-leg requests.
 // Reuse exact native evidence only when no regional service takes priority.
 const reusable=!regionalHops&&geo?reusableGeoapifyRoute(geo,body):null;
 const work=reusable?0:multi?Math.max(1,regionalHops+(geo&&regionalHops<pairs.length?1:0)):1;
 if(bucket.work+work>CLIENT_WORK_LIMIT)return rateLimited();
 const run=()=>pairs?planMulti(body,pairs,geo,fetcher,getOidcToken,reusable):planRoute(selected,fallback,body,geo,fetcher,getOidcToken,reusable);
 if(reusable)return publicResult(await run()); // completed cache or existing native promise, no fresh work/flight slot
 if(inFlightRoutes.size+activeUncoalesced>=MAX_IN_FLIGHT_ROUTES)return unavailable();
 bucket.work+=work;
 if(privateWork){
  activeUncoalesced++;
  try{return publicResult(await run());}finally{activeUncoalesced--;}
 }
 const request=run();
 inFlightRoutes.set(key,request);
 try{return publicResult(await request);}finally{inFlightRoutes.delete(key);}
}

// Keep trusted schedule-based services first. A provider transit estimate
// must never replace a valid local timetable just because a map shape is absent.
const usableTransitResult=result=>{
 const route=result?.routes?.[0];
 return result?.status==='ok'&&Number.isFinite(route?.totalSeconds)&&route.totalSeconds>0&&
  Array.isArray(route.legs)&&route.legs.some(leg=>['TRAM','SUBWAY','RAIL','BUS','FERRY','COACH'].includes(leg?.mode));
};
async function planRoute(selected,fallback,body,geo,fetcher,getOidcToken,reusable){
 const timeout=selected?.trustedPreview?PREVIEW_COLD_QUERY_MS:25500;
 // Do not reduce the established cold-start window for a regional graph.
 const deadline=performance.now()+timeout+(geo?(selected?.trustedPreview?4200:7000):0);
 const result=selected?await queryProvider(selected,body,timeout,fetcher,getOidcToken):missing();
 let dailyLimit=false,nativeGap=null;
 const usable=result=>body.mode==='transit'?usableTransitResult(result):usableRoadResult(result,body.mode);
 if(geo&&!usable(result)){
  const native=await (reusable?reusable.result:fallbackViaGeoapify(geo,body,deadline,fetcher));
  dailyLimit=native===GEOAPIFY_DAILY_LIMIT;
  if(native&&!dailyLimit){
   if(native.status==='ok')return native;
   nativeGap=native;
  }
 }
 // Configured backup routing that cannot answer is a temporary service
 // limitation, not proof that this city's roads are geographically uncovered.
 const base=(geo||result.status==='ok')&&!usable(result)?unavailable():result;
 const noRoute=dailyLimit?{...base,notice:'geoapify_daily_limit'}:nativeGap??base;
 // Keep the explicitly approved legacy /v1/check fallback policy; unlike the
 // metered native provider, it is not attempted after auth/outage errors.
 if(!selected?.bounds||!['not_covered','no_verified_route'].includes(result.status)){
  return noRoute;
 }
 const remaining=Math.floor(deadline-performance.now());
 if(!fallback||remaining<1500)return noRoute;
 const alternative=await queryProvider(fallback,body,Math.min(25500,remaining),fetcher,getOidcToken);
 return usable(alternative)?alternative:noRoute;
}

function roadLegRequests(body,env){
 const points=[body.origin,...body.waypoints,body.destination];
 return points.slice(1).map((destination,i)=>{
  const origin=points[i];
  return {request:{origin,destination,date:body.date,time:body.time,mode:body.mode},
   providers:eligibleProviders(env,[origin,destination],body.mode)};
 });
}

async function planMulti(body,pairs,geo,fetcher,getOidcToken,reusable){
 const deadline=performance.now()+(pairs.some(pair=>pair.providers.some(provider=>provider.trustedPreview))?40000:25500);
 // Keep enough of the existing 42s function limit for a bounded whole-day
 // provider response plus its durable accounting; never extend the deadline.
 const nativeWindow=geo?12000:0;
 const rows=[];
 // Regional engines may share a one-worker process. Preserve serial load,
 // then use at most one pre-existing, quota-guarded native whole-day fallback.
 for(const [index,{request,providers:[selected,...others]}] of pairs.entries()){
  if(sameRoutePoint(request.origin,request.destination)){rows.push({index,status:'no_verified_route'});continue;}
  if(!selected){rows.push({index,status:'not_covered'});continue;}
  let remaining=Math.floor(deadline-performance.now()-nativeWindow);
  if(remaining<1200){rows.push({index,status:'timed_out'});continue;}
  let result=await queryProvider(selected,request,remaining,fetcher,getOidcToken);
  const fallback=selected.bounds&&others.find(p=>p.bounds===null&&p.target.origin!==selected.target.origin);
  if(fallback&&['not_covered','no_verified_route'].includes(result.status)){
   remaining=Math.floor(deadline-performance.now()-nativeWindow);
   if(remaining>=1500){
    const alternative=await queryProvider(fallback,request,remaining,fetcher,getOidcToken);
    if(usableRoadResult(alternative,body.mode))result=alternative;
   }
  }
  if(usableRoadResult(result,body.mode))rows.push({index,status:'ok',region:result.region,route:result.routes[0]});
  else rows.push({index,status:['not_covered','no_verified_route'].includes(result.status)?result.status:'unavailable'});
 }
 if(rows.every(row=>row.status==='ok'))return completeRoadDay(rows);
 const native=await (reusable?reusable.result:fallbackViaGeoapify(geo,body,deadline,fetcher));
 if(native?.status==='ok')return native;
 if(native?.status==='partial')return mergePartialRoadDay(rows,native,body.mode);
 // Retain verified regional legs, but do not mislabel an unavailable
 // configured native fallback as geographic non-coverage.
 const checked=geo?rows.map(row=>row.status==='not_covered'?{...row,status:'unavailable'}:row):rows;
 // A fully metered native data gap still cannot erase already verified local
 // geometry. If no local evidence exists, retain the native data-gap status.
 const base=partialRoadDay(checked)??(native&&native!==GEOAPIFY_DAILY_LIMIT?native:
  geo||pairs.some(pair=>pair.providers.length)?unavailable():missing());
 return native===GEOAPIFY_DAILY_LIMIT?{...base,notice:'geoapify_daily_limit'}:base;
}

function completeRoadDay(rows,withSegments=false){
 const totalSeconds=rows.reduce((sum,row)=>sum+row.route.totalSeconds,0);
 const region=rows.every(row=>row.region===rows[0].region)?rows[0].region:
  rows.some(row=>row.region==='geoapify')?'mixed-road':'regional-road';
 return {status:'ok',coverage:'network',region,routes:[{totalSeconds,legs:rows.flatMap(row=>row.route.legs)}],
  ...(withSegments?{segments:rows}:{})};
}
function partialRoadDay(rows){
 return rows.some(row=>row.status==='ok')?{status:'partial',coverage:'partial',routes:[],segments:rows}:null;
}

// A settled native partial can be complemented by already checked regional
// paths for that exact index. No additional provider request is needed.
export function mergePartialRoadDay(regional,native,mode){
 if(!['walk','car'].includes(mode)||native?.status!=='partial'||native.region!=='geoapify'||
  !Array.isArray(native.segments)||native.segments.length!==regional.length||
  !native.segments.every((row,i)=>row?.index===i)||!native.segments.some(row=>row.status!=='ok'))return partialRoadDay(regional)??unavailable();
 const rows=native.segments.map((row,i)=>{
  if(row.status==='ok'&&row.region==='geoapify'&&usableRoadResult({status:'ok',routes:[row.route]},mode))return row;
  if(regional[i].status==='ok')return regional[i];
  return regional[i].status==='not_covered'?{index:i,status:'no_verified_route'}:regional[i];
 });
 return rows.every(row=>row.status==='ok')?completeRoadDay(rows,true):partialRoadDay(rows)??unavailable();
}

// Diagnostics for the isolated pilot only. Never record URLs, headers,
 // response bodies, coordinates, dates or bearer/OIDC values.
function pilotFailure(region,reason,status,edge){
 if(region.startsWith('shared-'))console.warn('Shared road pilot upstream rejected request', {
  region,reason,...Number.isInteger(status)?{status}:{},
  ...typeof edge==='string'&&/^[A-Z0-9_]{1,80}$/.test(edge)?{edge}:{},
 });
 return unavailable();
}

async function queryProvider(selected,body,timeout,fetcher,getOidcToken){
 const {id:region,target,token}=selected;
 try{
  const {origin,destination,date,time,mode}=body;
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
  if(selected.trustedPreview){
   const oidc=await getOidcToken?.();
   if(typeof oidc!=='string'||!oidc)return pilotFailure(region,'no_issuer_token');
   headers['x-vercel-trusted-oidc-idp-token']=oidc;
  }
  const res=await fetcher(target,{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(timeout),headers,body:JSON.stringify({origin,destination,date,time,mode})});
  if(!res.ok)return pilotFailure(region,'upstream_status',res.status,res.headers.get('x-vercel-error'));
  if(Number(res.headers.get('Content-Length'))>450000)return pilotFailure(region,'response_too_large');
  const value=await boundedProviderJson(res,450000);
  if(value?.status==='ok'&&Array.isArray(value.routes)&&value.routes.length<=1){
   if(mode!=='transit'&&!roadMatchesRequest(value,body))return pilotFailure(region,'unverified_road_endpoints');
   return {...value,region};
  }
  if(['not_covered','no_verified_route'].includes(value?.status))return {status:value.status,routes:[]};
  return pilotFailure(region,'unusable_payload');
 }catch(error){return pilotFailure(region,['TimeoutError','AbortError'].includes(error?.name)?'timed_out': 'fetch_or_token_failure');}
}
