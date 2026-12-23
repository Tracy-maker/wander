import {decodeRoutePolyline} from './routePolyline.ts';
import type {WalkLeg,WalkLookup,WalkQuery} from './walkLessSimulation.ts';

type RouteLeg={mode?:string;distance?:number;geometrySource?:string;legGeometry?:{points?:string}};
export const backupLimitText='Today’s free routing allowance has been reached. Please try again tomorrow. You can still explore destinations and view previously saved routes.';
type RoutedResponse={notice?:string;status?:string;coverage?:string;region?:string;routes?:{totalSeconds?:number;arriveAt?:string;legs?:RouteLeg[]}[]};
export function walkingNetworkEvidence(raw:unknown,query:WalkQuery):WalkLeg|null{
 const d=raw as RoutedResponse|null;
 if(!d||d.status!=='ok'||!['network','complete'].includes(d.coverage??'')||
  !/^[a-z0-9-]{1,32}$/.test(d.region??'')||!Array.isArray(d.routes)||d.routes.length!==1)return null;
 const route=d.routes[0], legs=route?.legs;
 if(!route?.arriveAt?.startsWith(query.date+'T')||!Number.isFinite(route.totalSeconds)||route.totalSeconds!<=0||
  !Array.isArray(legs)||!legs.length||!legs.every(leg=>leg?.mode==='WALK'&&leg.geometrySource==='street_network'&&
    Number.isFinite(leg.distance)&&leg.distance!>=0&&typeof leg.legGeometry?.points==='string'))return null;
 const metres=legs.reduce((n,leg)=>n+leg.distance!,0);
 try{
  const paths=legs.map(leg=>decodeRoutePolyline(leg.legGeometry!.points!));
  if(!Number.isFinite(metres)||metres<=0||paths.some(path=>path.length<2))return null;
  return Object.freeze({metres,seconds:route.totalSeconds!,source:d.region!,paths});
 }catch{return null;}
}


export const walkingReferenceTime='09:00';
const cache=new Map<string,{payload:unknown;leg:WalkLeg;expires:number}>();
const keyFor=({origin,destination,date,time}:WalkQuery)=>JSON.stringify([origin,destination,date,time]);
function cached(query:WalkQuery){
 const key=keyFor(query), entry=cache.get(key);
 if(entry&&entry.expires>Date.now())return entry;
 if(entry)cache.delete(key);
}

// Coalesce identical ordered queries. One caller leaving does not cancel
// a separate live map or simulation waiting for the same road evidence.
type PendingWalk={controller:AbortController;result:Promise<unknown>;waiters:number};
const pendingByFetcher=new WeakMap<typeof fetch,Map<string,PendingWalk>>();
const maxPending=48;

async function requestWalkingRoute(query:WalkQuery,signal:AbortSignal,fetcher:typeof fetch):Promise<unknown>{
 const {origin,destination,date,time}=query;
 const response=await fetcher('/api/route-estimate',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({origin,destination,date,time,mode:'walk'}),signal});
 signal.throwIfAborted();
 if(!response.ok)return null;
 const payload:unknown=await response.json();
 signal.throwIfAborted();
 const leg=walkingNetworkEvidence(payload,query);
 if(leg){
  const now=Date.now();
  for(const [key,entry] of cache)if(entry.expires<=now)cache.delete(key);
  if(cache.size>=48)cache.delete(cache.keys().next().value!);
  cache.set(keyFor(query),{payload,leg,expires:now+300_000});
 }
 return payload;
}

/** Exact endpoints, date, time and mode only. Never cache failures. */
export async function fetchWalkingRoute(query:WalkQuery,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<unknown>{
 signal.throwIfAborted();
 const hit=cached(query);
 if(hit)return hit.payload;
 let entries=pendingByFetcher.get(fetcher);
 if(!entries){entries=new Map();pendingByFetcher.set(fetcher,entries);}
 const key=keyFor(query);
 let pending=entries.get(key);
 if(!pending){
  if(entries.size>=maxPending)return requestWalkingRoute(query,signal,fetcher);
  const controller=new AbortController();
  const entry:PendingWalk={controller,waiters:0,result:Promise.resolve().then(()=>{
   controller.signal.throwIfAborted();
   return requestWalkingRoute(query,controller.signal,fetcher);
  })};
  entries.set(key,entry);
  pending=entry;
  const forget=()=>{if(entries.get(key)===entry)entries.delete(key);};
  void entry.result.then(forget,forget);
 }
 const entry=pending;
 entry.waiters++;
 let onAbort:()=>void=()=>{};
 const aborted=new Promise<never>((_,reject)=>{
  onAbort=()=>reject(signal.reason);
  signal.addEventListener('abort',onAbort,{once:true});
 });
 try{
  const result=await Promise.race([entry.result,aborted]);
  signal.throwIfAborted();
  return result;
 }finally{
  signal.removeEventListener('abort',onAbort);
  if(--entry.waiters===0&&entries.get(key)===entry){
   entries.delete(key);
   entry.controller.abort();
  }
 }
}

/** No network call on overview: summarize only a complete, matching cached day. */
export function cachedWalkingDay(points:readonly (readonly [number,number])[],date:string){
 if(points.length<2)return null;
 const legs=points.slice(1).map((destination,i)=>cached({origin:points[i],destination,date,time:walkingReferenceTime})?.leg);
 if(legs.some(leg=>!leg))return null;
 const totals=legs.reduce((sum,leg)=>({metres:sum.metres+leg!.metres,seconds:sum.seconds+leg!.seconds}),{metres:0,seconds:0});
 return legs.some(leg=>leg?.source==='geoapify')?{...totals,geoapify:true}:totals;
}

export function walkNetworkLookup(fetcher:typeof fetch=fetch,onDailyLimit?:()=>void):WalkLookup{
 return async (query,signal)=>{
  const raw=await fetchWalkingRoute(query,AbortSignal.any([signal,AbortSignal.timeout(43_000)]),fetcher);
  const route=raw as RoutedResponse|null;
  if(route?.status!=='ok'&&route?.notice==='geoapify_daily_limit'&&!signal.aborted)onDailyLimit?.();
  return walkingNetworkEvidence(raw,query);
 };
}
