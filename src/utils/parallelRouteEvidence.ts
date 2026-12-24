import type {EditableActivity} from './pipItinerary.ts';
import type {RouteMode} from './routeDirections.ts';
import {coordinate} from './mapData.ts';
import {decodeRoutePolyline} from './routePolyline.ts';
import {distanceKm} from './discovery.ts';
import {nextTransitDeparture} from './transitDayTiming.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import {fetchRoute,peekRoute,type RouteQuery} from './routeRequest.ts';
import type {WalkPoint,WalkMetric,WalkLeg} from './walkLessSimulation.ts';

export type ComparisonPath={mode:string;points:[number,number][]};
export type ParallelRouteTrace={paths:ComparisonPath[];seconds:number|null;metres:number|null;checked:number;expected:number;sources:string[];independentTransit?:boolean};
const point=(item:EditableActivity):[number,number]|null=>{const pin=coordinate(item.place?.latitude,item.place?.longitude);return pin?[pin.lat,pin.lng]:null;};
const same=(a:WalkPoint,b:WalkPoint)=>a[0]===b[0]&&a[1]===b[1];
export const parallelLegKey=(a:WalkPoint,b:WalkPoint)=>JSON.stringify([a,b]);

/** Walking retains the existing review engine's protected schedule & measurement;
 * when one leg fails, keep only the positively verified geometry it returned. */
export function parallelWalkTrace(items:EditableActivity[],metric:WalkMetric|null,legs:Map<string,WalkLeg|null>):ParallelRouteTrace{
 const paths:ComparisonPath[]=[],sources=new Set<string>();
 let checked=0;
 for(let i=1;i<items.length;i++){
  const a=point(items[i-1]),b=point(items[i]);if(!a||!b)continue;
  if(same(a,b)&&[items[i-1],items[i]].some(item=>item.id.startsWith('what-if-hotel:'))){checked++;continue;}
  const leg=legs.get(parallelLegKey(a,b));if(!leg?.paths?.length)continue;
  paths.push(...leg.paths.map(line=>({mode:'WALK',points:line.map(([lat,lng])=>[lat,lng] as [number,number])})));sources.add(leg.source);checked++;
 }
 return {paths,seconds:metric?.seconds??null,metres:metric?.metres??null,checked,expected:Math.max(0,items.length-1),sources:[...sources]};
}
type CheckedLeg={paths:ComparisonPath[];source:string;seconds:number;metres:number|null;arriveAt?:string};
const near=(a:WalkPoint,b:WalkPoint)=>distanceKm({lat:a[0],lng:a[1]},{latitude:b[0],longitude:b[1]})<=.25;

/** Accept only witnessed network/operator/provider geometry; reject point-only,
 * malformed, wrong-mode and unrelated geometry. No invented straight lines. */
export function parallelRouteLeg(raw:unknown,query:RouteQuery):CheckedLeg|null{
 const d=raw as {status?:string;coverage?:string;region?:string;routes?:{totalSeconds?:number;arriveAt?:string;legs?:{mode?:string;distance?:number;geometrySource?:string;legGeometry?:{points?:string}}[]}[]}|null;
 if(d?.status!=='ok'||!['network','complete'].includes(d.coverage??'')||!d.region||!/^[a-z0-9-]{1,32}$/.test(d.region)||d.routes?.length!==1)return null;
 const route=d.routes[0];
 if(!Number.isFinite(route.totalSeconds)||route.totalSeconds!<=0||!Array.isArray(route.legs)||!route.legs.length)return null;
 try{
  const paths=route.legs.map(leg=>{
   if(typeof leg.mode!=='string'||!leg.legGeometry?.points||
    (query.mode==='car'?leg.mode!=='CAR'||leg.geometrySource!=='street_network':
     query.mode==='walk'?leg.mode!=='WALK'||leg.geometrySource!=='street_network':
     !['WALK','BUS','RAIL','SUBWAY','TRAIN','TRAM','FERRY','TRANSIT','GONDOLA','FUNICULAR','CABLE_CAR','TROLLEYBUS','MONORAIL'].includes(leg.mode)||!(['street_network','operator_shape'].includes(leg.geometrySource??'')||d.region==='geoapify'&&leg.geometrySource==='transit_provider')))throw Error();
   const points=decodeRoutePolyline(leg.legGeometry.points);if(points.length<2||!points.some(p=>!same(p,points[0])))throw Error();
   return {mode:leg.mode,points};
  });
  if(!near(paths[0].points[0],query.origin)||!near(paths.at(-1)!.points.at(-1)!,query.destination)||
   paths.slice(1).some((path,i)=>!near(paths[i].points.at(-1)!,path.points[0])))return null;
  // A native provider estimate need not be a real connected timetable, but
  // its geometry may be shown as a provider estimate (not verified transit schedule).
  const metres=route.legs.every(leg=>typeof leg.distance==='number'&&Number.isFinite(leg.distance)&&leg.distance>=0)?route.legs.reduce((n,leg)=>n+leg.distance!,0):null;
  return {paths,source:d.region,seconds:route.totalSeconds!,metres,arriveAt:route.arriveAt};
 }catch{return null;}
}

type Fetcher=typeof fetchRoute;
const refTime='09:00';
const clock=(minutes:number)=>String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
/** Drive/Transit are a read-only comparison, deliberately separate from the
 * walking scenario apply proof. Budget 12 unique exact queries across both
 * plans; shared transport may serve an already-verified My Plan result. */
export async function checkParallelRoutes(groups:readonly EditableActivity[][],date:string,mode:'car'|'transit',signal:AbortSignal,onNotice:(message:string)=>void,fetcher:Fetcher=fetchRoute):Promise<ParallelRouteTrace[]>{
 const requested=new Map<string,CheckedLeg|null>();
 let blocked=false, operations=0;
 const queryKey=(query:RouteQuery)=>JSON.stringify([query.origin,query.destination,query.date,query.time,query.mode]);
 const cached=(query:RouteQuery)=>parallelRouteLeg(peekRoute(query),query);
 const notice=(data:any)=>{
  if(data?.notice==='geoapify_daily_limit'){
   blocked=true;onNotice('Today’s free backup routing allowance has been reached. Previously checked connections remain available.');
  }else if(data?.notice==='route_rate_limited'){
   blocked=true;onNotice('Too many route checks just now. Please wait and try again.');
  }else if(data?.notice==='route_service_configuration'){
   blocked=true;onNotice('The route service is temporarily unavailable. Previously checked connections remain available.');
  }
 };
 async function queryBatch(queries:RouteQuery[]){
  if(!queries.length)return;
  const first=queries[0],last=queries.at(-1)!;
  const query:RouteQuery=queries.length===1?first:{...first,destination:last.destination,waypoints:queries.slice(0,-1).map(q=>q.destination)};
  let data:any=null;
  if(!blocked&&operations+queries.length<=12){
   operations+=queries.length;
   try{data=await fetcher(query,signal);signal.throwIfAborted();notice(data);}catch{signal.throwIfAborted();}
  }else if(!blocked)onNotice('Only twelve distinct connections can be checked in one comparison. Remaining routes are unverified.');
  const rows=Array.isArray(data?.segments)&&data.segments.length===queries.length&&data.segments.every((r:any,i:number)=>r?.index===i)?data.segments:null;
  const aggregate=data?.status==='ok'&&data?.routes?.length===1?data.routes[0]:null;
  // Some road providers return one positively identified leg per requested
  // waypoint, while other providers return explicit indexed segment results.
  // Do not infer segment geometry for an arbitrary unsplit multi-stop shape.
  const singleLegs=aggregate?.legs?.length===queries.length&&aggregate.legs.every((leg:any)=>Number.isFinite(leg?.durationSeconds)&&leg.durationSeconds>0)&&
   Math.abs(aggregate.legs.reduce((sum:number,leg:any)=>sum+leg.durationSeconds,0)-aggregate.totalSeconds)<=Math.max(2,queries.length)?aggregate.legs:null;
  queries.forEach((q,index)=>{
   const row=rows?.[index];
   const payload=queries.length===1?data:row?.status==='ok'?{status:'ok',coverage:'network',region:row.region,routes:[row.route]}:
    singleLegs?{status:'ok',coverage:data.coverage,region:data.region,routes:[{totalSeconds:singleLegs[index].durationSeconds,legs:[singleLegs[index]]}]}:null;
   requested.set(queryKey(q),cached(q)??parallelRouteLeg(payload,q));
  });
 }
 async function preflightRoad(group:EditableActivity[]){
  let run:RouteQuery[]=[];
  const flush=async()=>{if(!run.length)return;const batch=run;run=[];await queryBatch(batch);};
  for(let i=1;i<group.length;i++){
   signal.throwIfAborted();
   const origin=point(group[i-1]),destination=point(group[i]);
   if(!origin||!destination||same(origin,destination)){await flush();continue;}
   const q:RouteQuery={origin,destination,date,time:refTime,mode:'car'},key=queryKey(q);
   if(requested.has(key)||run.some(existing=>queryKey(existing)===key)){await flush();continue;}
   const known=cached(q);
   if(known){await flush();requested.set(key,known);continue;}
   if(run.length>=9||operations+run.length>=12)await flush();
   if(blocked||operations>=12){if(!blocked)onNotice('Only twelve distinct connections can be checked in one comparison. Remaining routes are unverified.');requested.set(key,null);continue;}
   run.push(q);
  }
  await flush();
 }
 async function request(query:RouteQuery){
  const key=queryKey(query);
  if(requested.has(key))return requested.get(key)??null;
  const hit=cached(query);if(hit){requested.set(key,hit);return hit;}
  if(blocked||operations>=12){if(!blocked)onNotice('Only twelve distinct connections can be checked in one comparison. Remaining routes are unverified.');return null;}
  signal.throwIfAborted();
  let leg:CheckedLeg|null=null;
  try{
   operations++;
   const data=await fetcher(query,signal);
   signal.throwIfAborted();notice(data);
   leg=parallelRouteLeg(data,query);
  }catch(error){signal.throwIfAborted();}
  requested.set(key,leg);return leg;
 }
 const results:ParallelRouteTrace[]=[];
 for(const group of groups){
  if(mode==='car')await preflightRoad(group);
  const paths:ComparisonPath[]=[],sources=new Set<string>();
  let checked=0,seconds=0,metres:number|null=0,departure:string|null=refTime,independent=false;
  for(let i=1;i<group.length;i++){
   signal.throwIfAborted();
   const origin=point(group[i-1]),destination=point(group[i]);
   if(!origin||!destination){departure=null;continue;}
   if(same(origin,destination)){
    if([group[i-1],group[i]].some(item=>item.id.startsWith('what-if-hotel:')))checked++;
    else departure=null;
    continue;
   }
   // For transit continue from the confirmed arrival, otherwise only an
   // independently timed stop may anchor another segment. Never infer a timetable.
   let time:string=refTime;
   if(mode==='transit'){
    const planned=dayTimeSlot(group[i-1].time)?.until;
    if(departure===null){if(planned===undefined)continue;time=clock(planned);independent=true;}
    else time=departure;
   }
   const leg=await request({origin,destination,date,time,mode});
   if(!leg){departure=null;continue;}
   checked++;seconds+=leg.seconds;metres=metres!==null&&leg.metres!==null?metres+leg.metres:null;
   paths.push(...leg.paths);sources.add(leg.source);
   if(mode==='transit'){
    if(leg.source==='geoapify'){independent=true;departure=null;}
    else departure=nextTransitDeparture(date,time,leg.arriveAt,group[i].time);
   }
  }
  const expected=Math.max(0,group.length-1),complete=expected>0&&checked===expected&&!independent;
  results.push({paths,seconds:complete?seconds:null,metres:complete?metres:null,checked,expected,sources:[...sources],...(independent?{independentTransit:true}:{})});
 }
 return results;
}
