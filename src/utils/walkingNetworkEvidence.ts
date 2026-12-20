import {decodeRoutePolyline} from './routePolyline.ts';
import type {WalkLeg,WalkLookup,WalkQuery} from './walkLessSimulation.ts';

type RouteLeg={mode?:string;distance?:number;geometrySource?:string;legGeometry?:{points?:string}};
type RoutedResponse={status?:string;coverage?:string;region?:string;routes?:{totalSeconds?:number;arriveAt?:string;legs?:RouteLeg[]}[]};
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

/** Same queried endpoints, date, time and mode only. Never cache failures. */
export async function fetchWalkingRoute(query:WalkQuery,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<unknown>{
 if(signal.aborted)throw signal.reason;
 const hit=cached(query);
 if(hit)return hit.payload;
 const response=await fetcher('/api/route-estimate',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({...query,mode:'walk'}),signal});
 if(!response.ok)return null;
 const payload:unknown=await response.json();
 if(signal.aborted)throw signal.reason;
 const leg=walkingNetworkEvidence(payload,query);
 if(leg){
  if(cache.size>=48)cache.delete(cache.keys().next().value!);
  cache.set(keyFor(query),{payload,leg,expires:Date.now()+300_000});
 }
 return payload;
}

/** No network call on overview: summarize only a complete, matching cached day. */
export function cachedWalkingDay(points:readonly (readonly [number,number])[],date:string){
 if(points.length<2)return null;
 const legs=points.slice(1).map((destination,i)=>cached({origin:points[i],destination,date,time:walkingReferenceTime})?.leg);
 if(legs.some(leg=>!leg))return null;
 const totals=legs.reduce((sum,leg)=>({metres:sum.metres+leg!.metres,seconds:sum.seconds+leg!.seconds}),{metres:0,seconds:0});
 return legs.some(leg=>leg?.source==='geoapify')?{...totals,geoapify:true}:totals;
}

export function walkNetworkLookup(fetcher:typeof fetch=fetch):WalkLookup{
 return async (query,signal)=>walkingNetworkEvidence(await fetchWalkingRoute(query,
  AbortSignal.any([signal,AbortSignal.timeout(40_000)]),fetcher),query);
}
