import type {WalkLeg,WalkLookup,WalkQuery} from './walkLessSimulation.ts';

type RouteLeg={mode?:string;distance?:number;geometrySource?:string;legGeometry?:{points?:string}};
type RoutedResponse={status?:string;coverage?:string;region?:string;routes?:{totalSeconds?:number;arriveAt?:string;legs?:RouteLeg[]}[]};
function validPolyline(points:unknown){
 if(typeof points!=='string'||points.length>250_000)return false;
 let coords=0,count=0,value=0,lat=0,lon=0,shift=0;
 for(const char of points){
  const v=char.charCodeAt(0)-63;
  if(v<0||v>63||shift>30)return false;
  value+=(v&31)*2**shift;
  if(v>=32){shift+=5;continue;}
  const delta=value%2?-(value+1)/2:value/2;
  if(coords%2===0)lat+=delta;else lon+=delta;
  if(Math.abs(lat)>9e6||Math.abs(lon)>18e6)return false;
  if(++coords%2===0)count++;
  shift=0;value=0;
 }
 return shift===0&&coords%2===0&&count>=2;
}
export function walkingNetworkEvidence(raw:unknown,query:WalkQuery):WalkLeg|null{
 const d=raw as RoutedResponse|null;
 if(!d||d.status!=='ok'||!['network','complete'].includes(d.coverage??'')||
  !/^[a-z0-9-]{1,32}$/.test(d.region??'')||!Array.isArray(d.routes)||d.routes.length!==1)return null;
 const route=d.routes[0], legs=route?.legs;
 if(!route?.arriveAt?.startsWith(query.date+'T')||!Number.isFinite(route.totalSeconds)||route.totalSeconds!<=0||
  !Array.isArray(legs)||!legs.length||!legs.every(leg=>leg?.mode==='WALK'&&leg.geometrySource==='street_network'&&
    Number.isFinite(leg.distance)&&leg.distance!>=0&&validPolyline(leg.legGeometry?.points)))return null;
 const metres=legs.reduce((n,leg)=>n+leg.distance!,0);
 return Number.isFinite(metres)&&metres>0?Object.freeze({metres,seconds:route.totalSeconds!,source:d.region!}):null;
}

/** Use the same-origin route API and leave time for the scoped QA graph to load cold.
 * Ordinary providers still stop at the shorter server deadline. */
export function walkNetworkLookup(fetcher:typeof fetch=fetch):WalkLookup{
 const cache=new Map<string,{leg:WalkLeg;expires:number}>();
 return async (query,signal)=>{
  const key=JSON.stringify(query),cached=cache.get(key);
  if(cached&&cached.expires>Date.now())return cached.leg;
  const response=await fetcher('/api/route-estimate',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({...query,mode:'walk'}),signal:AbortSignal.any([signal,AbortSignal.timeout(40_000)])});
  if(!response.ok)return null;
  const leg=walkingNetworkEvidence(await response.json(),query);
  if(leg){
   cache.delete(key);
   if(cache.size>=24)cache.delete(cache.keys().next().value!);
   cache.set(key,{leg,expires:Date.now()+300_000});
  }
  return leg;
 };
}
