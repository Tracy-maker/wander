import {distanceKm} from './discovery.ts';
import {decodeRoutePolyline} from './routePolyline.ts';
import type {RouteMode} from './routeDirections';
export type RouteQuery={
 origin:readonly [number,number];destination:readonly [number,number];
 date:string;time:string;mode:RouteMode;waypoints?:readonly (readonly [number,number])[];
};
type Pending={controller:AbortController;result:Promise<any>;waiters:number};
type Entry={value:any;expires:number};
type Store={cache:Map<string,Entry>;pending:Map<string,Pending>};
const stores=new WeakMap<typeof fetch,Store>();
function store(fetcher:typeof fetch){
 let value=stores.get(fetcher);
 if(!value){value={cache:new Map(),pending:new Map()};stores.set(fetcher,value);}
 return value;
}
const keyOf=(q:RouteQuery)=>JSON.stringify([q.mode,q.origin,q.waypoints??[],q.destination,q.date,q.time]);
function verifiedGeometry(leg:any){
 if(typeof leg?.legGeometry?.points!=='string'||!['street_network','operator_shape','transit_provider'].includes(leg.geometrySource))return false;
 try{return decodeRoutePolyline(leg.legGeometry.points).length>=2;}catch{return false;}
}
function cacheable(value:any){
 return value?.status==='ok'&&Array.isArray(value.routes)&&value.routes.length===1&&
  Number.isFinite(value.routes[0]?.totalSeconds)&&value.routes[0].totalSeconds>0&&
  Array.isArray(value.routes[0]?.legs)&&value.routes[0].legs.length>0&&
  value.routes[0].legs.every(verifiedGeometry);
}
function remember(cache:Map<string,Entry>,query:RouteQuery,value:any,expires:number){
 if(!cacheable(value))return;
 if(cache.size>=64&&!cache.has(keyOf(query)))cache.delete(cache.keys().next().value!);
 cache.set(keyOf(query),{value,expires});
}
const near=(a:readonly [number,number],b:readonly [number,number])=>distanceKm({lat:a[0],lng:a[1]},{latitude:b[0],longitude:b[1]})<=.25;
/** A successful ordered road batch also proves individual consecutive links.
 * Share only geometry validated against that exact pair. No timetable reuse for
 * different departure times, no guessed duration or straight connectors. */
function rememberBatchSegments(cache:Map<string,Entry>,query:RouteQuery,value:any,expires:number){
 if(query.mode==='transit'||!query.waypoints?.length||!['ok','partial'].includes(value?.status))return;
 const stops=[query.origin,...query.waypoints,query.destination],mode=query.mode==='walk'?'WALK':'CAR';
 const legs=value.routes?.length===1?value.routes[0].legs:null;
 const segments=Array.isArray(value.segments)&&value.segments.length===stops.length-1?value.segments:null;
 for(let i=0;i<stops.length-1;i++){
  const segment=segments?.[i];
  let route:any,region:string;
  if(segment?.index===i&&segment.status==='ok'){route=segment.route;region=segment.region;}
  else if(value.status==='ok'&&Array.isArray(legs)&&legs.length===stops.length-1){
   const leg=legs[i],seconds=leg?.seconds??leg?.durationSeconds;
   route={totalSeconds:seconds,arriveAt:leg?.end?.scheduledTime,legs:[leg]};region=value.region;
  }else continue;
  if(typeof region!=='string'||!route?.legs?.length||!Number.isFinite(route.totalSeconds)||route.totalSeconds<=0||
   !route.legs.every((leg:any)=>leg?.mode===mode&&leg.geometrySource==='street_network'&&verifiedGeometry(leg)))continue;
  try{
   const paths=route.legs.map((leg:any)=>decodeRoutePolyline(leg.legGeometry.points));
   if(!near(paths[0][0],stops[i])||!near(paths.at(-1)!.at(-1)!,stops[i+1])||
    paths.slice(1).some((line:any,j:number)=>!near(paths[j].at(-1)!,line[0])))continue;
   const {waypoints:_,...single}=query;
   remember(cache,{...single,origin:stops[i],destination:stops[i+1]},{status:'ok',coverage:'network',region,routes:[route]},expires);
  }catch{/* malformed response is never admitted to the cache */}
 }
}
export function peekRoute(query:RouteQuery,fetcher:typeof fetch=fetch):any|null{
 if(query.mode!=='walk'&&query.mode!=='car')return null;
 const cache=store(fetcher).cache,key=keyOf(query),value=cache.get(key);
 if(value&&value.expires>Date.now())return value.value;
 if(value)cache.delete(key);
 return null;
}
/** One transport for identical requests; cancel only when every consumer leaves.
 * Never retain denials, partial results, bad HTTP responses or malformed bodies. */
export async function fetchRoute(query:RouteQuery,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<any>{
 signal.throwIfAborted();
 // Retired modes must not dispatch or reuse a route, even from stale UI.
 if(query.mode!=='walk'&&query.mode!=='car')return {status:'unavailable',routes:[],notice:'route_mode_retired'};
 const {cache,pending}=store(fetcher),key=keyOf(query),now=Date.now();
 for(const [k,v] of cache)if(v.expires<=now)cache.delete(k);
 const hit=cache.get(key);if(hit)return hit.value;
 let entry=pending.get(key);
 if(!entry){
  if(pending.size>=48)return {status:'unavailable',routes:[],notice:'route_rate_limited'};
  const controller=new AbortController();
  const next:Pending={controller,waiters:0,result:Promise.resolve().then(async()=>{
   controller.signal.throwIfAborted();
   let response:Response;
   try{
    response=await fetcher('/api/route-estimate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(query),signal:controller.signal});
   }catch(error){
    controller.signal.throwIfAborted();
    // A browser request failure is distinct from a provider having no route.
    // Do not cache it or turn a user's cancellation into an outage.
    if(error instanceof TypeError)return {status:'unavailable',routes:[],notice:'route_network_error'};
    throw error;
   }
   controller.signal.throwIfAborted();
   if(response.status===429)return {status:'unavailable',routes:[],notice:'route_rate_limited'};
   if(response.status===408||response.status===504)return {status:'timed_out',routes:[]};
   if(!response.ok)return null;
   const value=await response.json();
   controller.signal.throwIfAborted();
   const expires=Date.now()+300_000;
   remember(cache,query,value,expires);
   rememberBatchSegments(cache,query,value,expires);
   return value;
  })};
  entry=next;pending.set(key,next);
  const forget=()=>{if(pending.get(key)===next)pending.delete(key);};
  void next.result.then(forget,forget);
 }
 const work=entry;work.waiters++;
 let abort=()=>{};
 const cancelled=new Promise<never>((_,reject)=>{abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});});
 try{const result=await Promise.race([work.result,cancelled]);signal.throwIfAborted();return result;}
 finally{
  signal.removeEventListener('abort',abort);
  if(--work.waiters===0&&pending.get(key)===work){pending.delete(key);work.controller.abort();}
 }
}
