import {readFileSync,statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {decodeRoutePolyline} from '../src/utils/routePolyline.mjs';
import {validRouteRequest} from '../server/route-estimate.mjs';

const required=['full-ci','security','config','quota','trip-save-reload','what-if','favorites-spending','firebase-isolated-sync','pip-live','pip-fallback','events','holiday','weather','currency','mobile-desktop'];
const positive=x=>Number.isFinite(x)&&x>0;
const radians=x=>x*Math.PI/180;
function distance(a,b){const h=Math.sin(radians(b[0]-a[0])/2)**2+Math.cos(radians(a[0]))*Math.cos(radians(b[0]))*Math.sin(radians(b[1]-a[1])/2)**2;return 12742000*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));}
function entireRoad(w){
 try{
  const {request,result}=w;
  if(!validRouteRequest(request)||!['walk','car'].includes(request.mode)||!request.waypoints?.length||w.httpStatus!==200||result?.status!=='ok'||result.region!=='geoapify'||result.coverage!=='network')return false;
  const stops=[request.origin,...request.waypoints,request.destination], route=result.routes?.[0];
  if(!positive(route?.totalSeconds)||route.legs?.length!==stops.length-1)return false;
  return route.legs.every((leg,i)=>{
   if(leg.mode!==(request.mode==='walk'?'WALK':'CAR')||leg.geometrySource!=='street_network'||!positive(leg.distance)||!positive(leg.durationSeconds))return false;
   const points=decodeRoutePolyline(leg.legGeometry?.points??'');
   return points.length>1&&points.some(p=>distance(p,points[0])>0)&&distance(stops[i],points[0])<=250&&distance(stops[i+1],points.at(-1))<=250;
  });
 }catch{return false;}
}
function evidenceRef(x){return typeof x==='string'&&x.trim().length>=8&&x.length<=512;}
// This gate validates supplied operator evidence, not the provenance of a
// photograph, assertion or network recording. The operator must save the actual
// protected staged response and verify Git/Vercel identity before invoking it.
export function checkReleaseEvidence(data,sha,deploymentId,now=Date.now()){
 const failures=[];
 if(!/^[a-f0-9]{40}$/.test(sha??'')||!/^dpl_[A-Za-z0-9]+$/.test(deploymentId??'')||data?.sha!==sha||data?.deploymentId!==deploymentId||data?.target!=='production-staged'||data?.source!=='live-staged')failures.push('identity');
 const timestamp=Date.parse(data?.checkedAt??'');if(!Number.isFinite(timestamp)||timestamp>now||now-timestamp>24*60*60*1000)failures.push('freshness');
 const coverage=data?.coverage;
 if(!coverage?.geoapifyFallback||coverage.roadFallbackUnavailable||!['tokyo','melbourne','perth'].every(id=>coverage.regions?.some(r=>r.id===id&&r.modes?.includes('walk')&&r.modes?.includes('car'))))failures.push('route-capability');
 for(const key of required){const e=data?.checks?.[key];if(e?.status!=='pass'||!evidenceRef(e.evidence))failures.push(key);}
 // Test Singapore and a second actually uncovered city, not just a single leg.
 const cities=new Map();
 for(const w of Array.isArray(data?.roads)?data.roads:[]){
  if(typeof w?.city!=='string'||!w.city.trim()||!evidenceRef(w.evidence)||!entireRoad(w))continue;
  const k=w.city.trim().toLowerCase(), req=w.request, points=[req.origin,...req.waypoints,req.destination];
  const footprint=JSON.stringify(points), matched=cities.get(k)??new Map();
  // Singapore is an acceptance witness only, never a new routing whitelist.
  if(k==='singapore'&&points.some(([lat,lon])=>lat<1.15||lat>1.5||lon<103.55||lon>104.1))continue;
  if(!matched.has(footprint))matched.set(footprint,new Set());
  matched.get(footprint).add(req.mode);cities.set(k,matched);
 }
 const singapore=[...(cities.get('singapore')??new Map())].filter(([,modes])=>modes.size===2).map(([pins])=>pins);
 if(!singapore.length||![...cities].some(([city,sets])=>city!=='singapore'&&[...sets].some(([pins,modes])=>modes.size===2&&!singapore.includes(pins))))failures.push('real-multistop-walk-drive');
 if(!Array.isArray(data?.limitations)||!data.limitations.every(evidenceRef))failures.push('limitations-record');
 return {kind:'operator-evidence-validation',eligible:failures.length===0,failures};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{const [, , file,sha,id]=process.argv;if(!file||statSync(file).size>8_000_000||process.argv.length!==5)throw Error();const result=checkReleaseEvidence(JSON.parse(readFileSync(file,'utf8')),sha,id);console.log(JSON.stringify(result,null,2));if(!result.eligible)process.exitCode=1;}catch{console.error('Missing or invalid local evidence file, exact Git SHA or staged deployment ID. Do not promote.');process.exitCode=1;}
}
