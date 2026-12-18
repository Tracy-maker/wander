import {walkingReferenceTime} from './walkingNetworkEvidence.ts';
import {coordinate} from './mapData.mjs';
import {dayTimeSlot} from './tripClockTime.ts';
import {tripDate,validDate,type EditableActivity,type SavedItinerary} from './pipItinerary.ts';
import type {TripLifecycle} from './tripLifecycle.ts';
import type {SimulationContext} from './whatIfSimulation.ts';

type Scope=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type WalkPoint=readonly [number,number];
export type WalkQuery={origin:WalkPoint;destination:WalkPoint;date:string;time:string};
export type WalkLeg=Readonly<{metres:number;seconds:number;source:string;paths?:readonly (readonly WalkPoint[])[]}>;
export type WalkLookup=(query:WalkQuery,signal:AbortSignal)=>Promise<WalkLeg|null>;
export type WalkMetric=Readonly<{metres:number;seconds:number;fits:boolean;sources:readonly string[];paths?:readonly (readonly WalkPoint[])[]}>;
type StopChange=Readonly<{title:string;before:string;after:string;from:number;to:number}>;
type Ready=Readonly<{
 status:'ready';date:string;original:WalkMetric;simple:WalkMetric;proposed:WalkMetric;
 changes:readonly StopChange[];order:readonly string[];checked:number;skipped:number;
}>;
export type WalkLessResult=Ready|
 {status:'unavailable';reason:'protected-day'|'missing-pins'|'uncertain-times'|'select-stops'|'coverage'}|
 Readonly<{status:'unchanged';reason:'no-shorter-option'|'original-time-conflict';original:WalkMetric;alternative:WalkMetric;checked:number;skipped:number}>;
type Undo=Readonly<{tripId:string;dayId:string}>;
type Proof={original:string;scope:string;context:string;before:SavedItinerary['days'];after:SavedItinerary['days'];expires:number};
const previews=new WeakMap<Ready,Proof>();
const undos=new WeakMap<Undo,Omit<Proof,'original'|'expires'>&{applied:string}>();
const scopeOf=(life:Scope)=>JSON.stringify([life.stage,life.visits,life.reviewedDates]);
const contextOf=(c:SimulationContext)=>JSON.stringify([c.dayId,c.localToday,[...new Set(c.movableIds)].sort(),[...new Set(c.lockedIds)].sort()]);
const stamp=(plan:SavedItinerary)=>JSON.stringify(plan);
const isValidLeg=(leg:WalkLeg|null):leg is WalkLeg=>Boolean(leg&&Number.isFinite(leg.metres)&&leg.metres>0&&
 Number.isFinite(leg.seconds)&&leg.seconds>0&&typeof leg.source==='string'&&/^[a-z0-9-]{1,32}$/.test(leg.source));
const keyOf=(from:WalkPoint,to:WalkPoint)=>JSON.stringify([from,to]);
const maxPairs=10;
const routeTime=walkingReferenceTime; // Compare both orders at the same reference time.
const blockedCategory=/^(?:event|tickets?|reservation|booking|appointment)$/i;

/** Already booked, already visited and explicitly locked stops must not move. */
function canMoveWalkStop(item:EditableActivity,life:Scope,lockedIds:readonly string[]){
 return !lockedIds.includes(item.id)&&!item.eventListing&&!blockedCategory.test(item.category.trim())&&!life.visits.some(v=>v.id===item.id);
}
export function flexibleWalkingStops(items:readonly EditableActivity[],life:Scope,lockedIds:readonly string[]){
 return items.filter((item,index)=>index>0&&index<items.length-1&&canMoveWalkStop(item,life,lockedIds));
}
function evidenceRows(items:readonly EditableActivity[],c:SimulationContext,life:Scope){
 return items.map(item=>({
  item, time:dayTimeSlot(item.time),point:coordinate(item.place?.latitude,item.place?.longitude),
  movable:c.movableIds.includes(item.id)&&canMoveWalkStop(item,life,c.lockedIds),
 }));
}
/** Fixed end points and intervals; test only allowed swaps, not all possible tour orders.
 * Assumes the provider's walking duration is comparable on the same day's street
 * network. Compare the adjacent-swap baseline to all other allowed pair exchanges
 * within a fixed provider-call budget. No funding, writing, or inference of fares. */
export async function simulateWalkLess(
 plan:SavedItinerary,life:Scope,c:SimulationContext,lookup:WalkLookup,signal:AbortSignal,
):Promise<WalkLessResult>{
 const originalStamp=stamp(plan),originalScope=scopeOf(life),originalContext=contextOf(c);
 const index=plan.days.findIndex(d=>d.id===c.dayId);
 if(index<0||!validDate(plan.startDate)||!validDate(c.localToday))return {status:'unavailable',reason:'protected-day'};
 const day=plan.days[index], date=tripDate(plan.startDate,index);
 if(life.stage!=='planning'||date<=c.localToday||life.reviewedDates.includes(date)||
  plan.arrival?.date===date&&!plan.arrival.planThatDay)return {status:'unavailable',reason:'protected-day'};
 if(day.items.length<4||day.items.length>8||new Set(plan.days.map(d=>d.id)).size!==plan.days.length||
  new Set(plan.days.flatMap(d=>d.items.map(stop=>stop.id))).size!==plan.days.reduce((n,d)=>n+d.items.length,0))
  return {status:'unavailable',reason:'select-stops'};
 const rows=evidenceRows(day.items,c,life);
 if(rows.some(r=>!r.point))return {status:'unavailable',reason:'missing-pins'};
 if(rows.some(({time},i)=>!time||(i<rows.length-1&&time.from===time.until)||
   (i>0&&rows[i-1].time!.until>=time.from)))return {status:'unavailable',reason:'uncertain-times'};
 if(plan.arrival?.date===date&&plan.arrival.planThatDay){
  const arrival=dayTimeSlot(plan.arrival.time??'');
  if(!arrival||arrival.until>rows[0].time!.from)return {status:'unavailable',reason:'uncertain-times'};
 }
 const originalOrder=rows.map((_,i)=>i);
 const points=rows.map(({point})=>[point!.lat,point!.lng] as const);
 const orders:number[][]=[originalOrder];
 const pairs=new Map<string,WalkQuery>();
 function add(order:number[]){
  const needed=order.slice(1).map((n,i)=>({origin:points[order[i]],destination:points[n],date,time:routeTime}));
  const unique=new Map(needed.map(q=>[keyOf(q.origin,q.destination),q] as const));
  if([...unique.keys()].some(key=>{
   const q=unique.get(key)!;return q.origin[0]===q.destination[0]&&q.origin[1]===q.destination[1];
  }))return false;
  if(pairs.size+[...unique.keys()].filter(key=>!pairs.has(key)).length>maxPairs)return false;
  for(const [key,q] of unique)pairs.set(key,q);
  return true;
 }
 if(!add(originalOrder))return {status:'unavailable',reason:'missing-pins'};
 // Preserve the first and last stops and never cross a protected slot.
 // The closest selected swap is the simple baseline, even when it is worse.
 for(const gap of [1,2])for(let i=1;i+gap<rows.length-1;i++){
  const j=i+gap,a=rows[i].time!,b=rows[j].time!;
  if(rows.slice(i,j+1).some(r=>!r.movable)||a.until-a.from!==b.until-b.from)continue;
  const order=[...originalOrder];[order[i],order[j]]=[order[j],order[i]];
  if(add(order))orders.push(order);
 }
 if(orders.length<2)return {status:'unavailable',reason:'select-stops'};
 const resolved=new Map<string,WalkLeg|null>();
 const checkedOrders:number[][]=[];
 for(const order of orders){
  let complete=true;
  for(let i=0;i<order.length-1;i++){
   signal.throwIfAborted();
   const key=keyOf(points[order[i]],points[order[i+1]]);
   if(!resolved.has(key)){
    let leg:WalkLeg|null;
    try{leg=await lookup(pairs.get(key)!,signal);}catch{
     signal.throwIfAborted();
     leg=null;
    }
    signal.throwIfAborted();
    resolved.set(key,isValidLeg(leg)?leg:null);
   }
   if(!resolved.get(key)){complete=false;break;}
  }
  // A comparison always needs a complete baseline. A gap specific to a
  // proposed order does not invalidate another completely verified order.
  if(complete)checkedOrders.push(order);
  else if(order===originalOrder)return {status:'unavailable',reason:'coverage'};
 }
 if(checkedOrders.length<2)return {status:'unavailable',reason:'coverage'};
 const skipped=orders.length-checkedOrders.length;
 if(stamp(plan)!==originalStamp||scopeOf(life)!==originalScope||contextOf(c)!==originalContext)
  return {status:'unavailable',reason:'protected-day'};
 const score=(order:number[]):WalkMetric=>{
  let metres=0,seconds=0,fits=true;
  const sources=new Set<string>();
  const geometry:(readonly WalkPoint[])[]=[];
  let complete=true;
  for(let i=0;i<order.length-1;i++){
   const p=points[order[i]],q=points[order[i+1]];
   const leg=resolved.get(keyOf(p,q))!;
   const available=(rows[i+1].time!.from-rows[i].time!.until)*60;
   if(leg.seconds>available)fits=false;
   metres+=leg.metres;seconds+=leg.seconds;sources.add(leg.source);
   if(leg.paths?.length)geometry.push(...leg.paths);else complete=false;
  }
  return Object.freeze({metres,seconds,fits,sources:Object.freeze([...sources].sort()),...(complete?{paths:Object.freeze(geometry)}:{})});
 };
 const [original,simple,...more]=checkedOrders.map(score);
 const alternatives=[simple,...more].map((m,i)=>({m,order:checkedOrders[i+1]}))
  .sort((a,b)=>Number(b.m.fits)-Number(a.m.fits)||a.m.metres-b.m.metres||a.m.seconds-b.m.seconds);
 const unchanged=(reason:'no-shorter-option'|'original-time-conflict')=>
  Object.freeze({status:'unchanged' as const,reason,original,alternative:alternatives[0].m,checked:checkedOrders.length,skipped});
 if(!original.fits)return unchanged('original-time-conflict');
 const candidate=alternatives.find(({m})=>m.fits&&original.metres-m.metres>=1);
 if(!candidate)return unchanged('no-shorter-option');
 const before=structuredClone(plan.days);
 const changes=candidate.order.flatMap((from,to)=>{
  const item=day.items[from];
  return from===to?[]:[Object.freeze({title:item.title,before:item.time,after:day.items[to].time,from:from+1,to:to+1})];
 });
 const after=structuredClone(plan.days.map(d=>d!==day?d:{...d,items:candidate.order.map((from,to)=>
  from===to?d.items[to]:{...d.items[from],time:d.items[to].time})}));
 const review=Object.freeze({status:'ready',date,original,simple,proposed:candidate.m,
  changes:Object.freeze(changes),order:Object.freeze(candidate.order.map(i=>day.items[i].title)),checked:checkedOrders.length,skipped} as const);
 previews.set(review,{original:originalStamp,context:originalContext,scope:originalScope,before,after,expires:Date.now()+300_000});
 return review;
}

export function confirmWalkLess(plan:SavedItinerary,life:Scope,c:SimulationContext,review:Ready,confirmed:boolean){
 const proof=previews.get(review);
 if(!confirmed||!proof||Date.now()>=proof.expires||stamp(plan)!==proof.original||scopeOf(life)!==proof.scope||contextOf(c)!==proof.context)return null;
 const days=structuredClone(proof.after);
 const undo=Object.freeze({tripId:plan.id,dayId:c.dayId});
 undos.set(undo,{before:proof.before,after:proof.after,context:proof.context,scope:proof.scope,applied:stamp({...plan,days})});
 return {days,undo};
}
export function undoWalkLess(plan:SavedItinerary,life:Scope,c:SimulationContext,undo:Undo,confirmed:boolean){
 const proof=undos.get(undo);
 if(!confirmed||!proof||stamp(plan)!==proof.applied||scopeOf(life)!==proof.scope||contextOf(c)!==proof.context)return null;
 return {days:structuredClone(proof.before)};
}
