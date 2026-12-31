import {isUnpinnedMealSlot,itinerarySlot,minutesOutsideMeals} from './whatIfMealWindows.ts';
import {walkingReferenceTime} from './walkingNetworkEvidence.ts';
import {coordinate} from './mapData.mjs';
import {dayTimeSlot} from './tripClockTime.ts';
import {type EditableActivity,type SavedItinerary} from './pipItinerary.ts';
import type {TripLifecycle} from './tripLifecycle.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import {rankWalkingWindows,type WalkScope} from './boundedWalkingSearch.ts';
import {whatIfDay,whatIfStopStarted,whatIfTransitionOpen} from './whatIfDay.ts';
import type {SimulationContext} from './whatIfSimulation.ts';
import {hotelLeg,stayStamp} from './whatIfStayEvidence.ts';

type Scope=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type WalkPoint=readonly [number,number];
export type WalkQuery={origin:WalkPoint;destination:WalkPoint;date:string;time:string};
export type WalkLeg=Readonly<{metres:number;seconds:number;source:string;paths?:readonly (readonly WalkPoint[])[]}>;
export type WalkLookup=(query:WalkQuery,signal:AbortSignal)=>Promise<WalkLeg|null>;
export type WalkMetric=Readonly<{mealDetourUnverified?:boolean;metres:number;seconds:number;fits:boolean;sources:readonly string[];paths?:readonly (readonly WalkPoint[])[]}>;
type StopChange=Readonly<{title:string;before:string;after:string;from:number;to:number}>;
type Ready=Readonly<{
 status:'ready';date:string;original:WalkMetric;simple:WalkMetric;proposed:WalkMetric;
 changes:readonly StopChange[];order:readonly string[];checked:number;skipped:number;segment?:WalkScope; includesAccommodation?:boolean; accommodationIncomplete?:boolean; includeHotelDeparture?:boolean; remainingOnly?:boolean;
}>;
export type WalkLessResult=Ready|
 {status:'unavailable';reason:'protected-day'|'missing-pins'|'uncertain-times'|'select-stops'|'coverage'|'accommodation'|'non-walking'}|
 Readonly<{status:'unchanged';reason:'no-shorter-option'|'original-time-conflict';original:WalkMetric;alternative:WalkMetric;checked:number;skipped:number;segment?:WalkScope;includesAccommodation?:boolean;accommodationIncomplete?:boolean;includeHotelDeparture?:boolean;remainingOnly?:boolean}>;
type Undo=Readonly<{tripId:string;dayId:string}>;
type Proof={original:string;scope:string;context:string;before:SavedItinerary['days'];after:SavedItinerary['days'];expires:number;latestDeparture?:number;allowed:boolean};
const previews=new WeakMap<Ready,Proof>();
const undos=new WeakMap<Undo,Omit<Proof,'original'|'expires'>&{applied:string}>();
const scopeOf=(life:Scope)=>JSON.stringify([life.stage,life.visits,life.reviewedDates]);
const contextOf=(c:SimulationContext)=>JSON.stringify([c.dayId,c.localToday,[...new Set(c.movableIds)].sort(),[...new Set(c.lockedIds)].sort(),stayStamp(c)]);
const stamp=(plan:SavedItinerary)=>JSON.stringify(plan);
const isValidLeg=(leg:WalkLeg|null):leg is WalkLeg=>Boolean(leg&&Number.isFinite(leg.metres)&&leg.metres>0&&
 Number.isFinite(leg.seconds)&&leg.seconds>0&&typeof leg.source==='string'&&/^[a-z0-9-]{1,32}$/.test(leg.source));
const keyOf=(from:WalkPoint,to:WalkPoint)=>JSON.stringify([from,to]);
const maxPairs=10;
const routeTime=walkingReferenceTime; // Compare both orders at the same reference time.

/** Already booked, already visited and explicitly locked stops must not move. */
function canMoveWalkStop(item:EditableActivity,life:Scope,lockedIds:readonly string[]){
 return !stopChangeProtection(item,life,{dayId:'',localToday:'',movableIds:[],lockedIds});
}
export function flexibleWalkingStops(items:readonly EditableActivity[],life:Scope,lockedIds:readonly string[]){
 const anchors=items.filter(item=>!isUnpinnedMealSlot(item));
 return anchors.filter((item,index)=>index>0&&index<anchors.length-1&&canMoveWalkStop(item,life,lockedIds));
}
function evidenceRows(items:readonly EditableActivity[],c:SimulationContext,life:Scope,plan:SavedItinerary,date:string){
 return items.map((item,index)=>({
  item,index,time:itinerarySlot(item),point:coordinate(item.place?.latitude,item.place?.longitude),
  movable:c.movableIds.includes(item.id)&&!stopChangeProtection(item,life,c,plan,date),
 }));
}
/** Fixed end points and intervals; test only allowed swaps, not all possible tour orders.
 * Assumes the provider's walking duration is comparable on the same day's street
 * network. Compare the adjacent-swap baseline to all other allowed pair exchanges
 * within a fixed provider-call budget. No funding, writing, or inference of fares. */
export async function simulateWalkLess(
 plan:SavedItinerary,life:Scope,c:SimulationContext,lookup:WalkLookup,signal:AbortSignal,
):Promise<WalkLessResult>{
 // Do not measure a driving itinerary as if its saved transport were
 // walking. This optimizer preserves the selected mode; no hidden mode
 // change or driving-distance claim can become a walking saving.
 if(plan.transport.trim()&&!/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim()))return {status:'unavailable',reason:'non-walking'};
 const originalStamp=stamp(plan),originalScope=scopeOf(life),originalContext=contextOf(c);
 const selected=whatIfDay(plan,life,c);
 if(!selected)return {status:'unavailable',reason:'protected-day'};
 const {day,date}=selected;
 const uncertainHotel=Boolean(c.stay?.uncertain||plan.accommodation.trim()&&!c.stay?.structured);
 const nonWalkingHotel=Boolean(c.stay&&(c.stay.start||c.stay.return)&&plan.transport.trim()&&!/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim()));
 if(day.items.length<4||new Set(plan.days.map(d=>d.id)).size!==plan.days.length||
  new Set(plan.days.flatMap(d=>d.items.map(stop=>stop.id))).size!==plan.days.reduce((n,d)=>n+d.items.length,0))
  return {status:'unavailable',reason:'select-stops'};
 // Do not request or claim savings for legs the traveler has already taken.
 const firstRemaining=day.items.findIndex(item=>!whatIfStopStarted(item,date,c));
 if(firstRemaining<0)return {status:'unavailable',reason:'select-stops'};
 let beforeFirst=firstRemaining-1;
 while(beforeFirst>=0&&isUnpinnedMealSlot(day.items[beforeFirst]))beforeFirst--;
 const baseIndex=Math.max(0,beforeFirst);
 const scoped=day.items.slice(baseIndex);
 const timeline=evidenceRows(scoped,c,life,plan,date);
 const rows=timeline.filter(row=>!isUnpinnedMealSlot(row.item));
 if(rows.length<4)return {status:'unavailable',reason:'select-stops'};
 if(rows.some(r=>!r.point))return {status:'unavailable',reason:'missing-pins'};
 if(timeline.some(({time},i)=>!time||(i<timeline.length-1&&time.from===time.until)||
   (i>0&&(timeline[i-1].time!.from>=time.from||(isUnpinnedMealSlot(timeline[i-1].item)||isUnpinnedMealSlot(timeline[i].item)?timeline[i-1].time!.until>time.from:timeline[i-1].time!.until>=time.from)))))
  return {status:'unavailable',reason:'uncertain-times'};
 if(plan.arrival?.date===date&&plan.arrival.planThatDay){
  const arrival=dayTimeSlot(plan.arrival.time??'');
  if(!arrival||arrival.until>(itinerarySlot(day.items[0])?.from??-1))return {status:'unavailable',reason:'uncertain-times'};
 }
 const mealsBetween=(i:number,j:number)=>scoped.slice(rows[i].index+1,rows[j].index);
 const staysWithinMealWindow=(i:number,j:number)=>!mealsBetween(i,j).some(isUnpinnedMealSlot);
 const start=firstRemaining===0?c.stay?.start:null, end=c.stay?.return;
 // Longer plans retain the bounded section-only optimization; no claim of a full
 // hotel-inclusive route is made unless every leg was checked.
 const checkHotels=rows.length<=8&&!nonWalkingHotel;
 let incoming:WalkLeg|null=null,outgoing:WalkLeg|null=null;
 let includesAccommodation=false,accommodationIncomplete=uncertainHotel||nonWalkingHotel||!checkHotels&&Boolean(start||end);
 async function verifyHotels(){
  if(!checkHotels)return;
  incoming=start?await hotelLeg(rows[0].item,start,date,lookup,signal,'start'):null;
  outgoing=end?await hotelLeg(rows.at(-1)!.item,end,date,lookup,signal,'return'):null;
  if(start&&!incoming||end&&!outgoing){accommodationIncomplete=true;incoming=null;outgoing=null;return;}
  includesAccommodation=Boolean(start||end);
 }
 const originalOrder=rows.map((_,i)=>i);
 const points=rows.map(({point})=>[point!.lat,point!.lng] as const);
 const absoluteSegment=(segment?:WalkScope)=>segment
  ?{from:rows[segment.from].index+baseIndex,to:rows[segment.to].index+baseIndex}
  :baseIndex?{from:baseIndex,to:day.items.length-1}:undefined;
 const keepProof=(candidate:{m:WalkMetric;order:number[]},original:WalkMetric,simple:WalkMetric,checked:number,skipped:number,segment?:WalkScope):Ready=>{
  const before=structuredClone(plan.days);
  const ordered=[...day.items];
  const changes=candidate.order.flatMap((from,to)=>{
   if(from===to)return [];
   const source=rows[from],destination=rows[to];
   const after=destination.item.time;
   ordered[baseIndex+destination.index]={...source.item,time:after};
   return [Object.freeze({title:source.item.title,before:source.item.time,after,from:baseIndex+source.index+1,to:baseIndex+destination.index+1})];
  });
  const after=structuredClone(plan.days.map(d=>d!==day?d:{...d,items:ordered}));
  const review=Object.freeze({status:'ready',date,original,simple,proposed:candidate.m,
   changes:Object.freeze(changes),order:Object.freeze(ordered.map(i=>i.title)),checked,skipped,...(includesAccommodation?{includesAccommodation:true,includeHotelDeparture:!!incoming}:{}),...(firstRemaining>0?{remainingOnly:true}:{}),...(accommodationIncomplete?{accommodationIncomplete:true}:{}),...(absoluteSegment(segment)?{segment:absoluteSegment(segment)}:{})} as const);
  const latestDeparture=firstRemaining===0&&date===c.localToday&&incoming?Math.min(rows[0].time!.from-Math.ceil(incoming.seconds/60),c.stay?.checkoutBy??1439):undefined;
  previews.set(review,{original:originalStamp,scope:originalScope,context:originalContext,before,after,expires:Date.now()+300_000,latestDeparture,allowed:!accommodationIncomplete});
  return review;
 };
 const unchanged=(reason:'no-shorter-option'|'original-time-conflict',original:WalkMetric,alternative:WalkMetric,checked:number,skipped:number,segment?:WalkScope)=>
  Object.freeze({status:'unchanged' as const,reason,original,alternative,checked,skipped,...(includesAccommodation?{includesAccommodation:true,includeHotelDeparture:!!incoming}:{}),...(firstRemaining>0?{remainingOnly:true}:{}),...(accommodationIncomplete?{accommodationIncomplete:true}:{}),...(absoluteSegment(segment)?{segment:absoluteSegment(segment)}:{})});
 const current=()=>stamp(plan)===originalStamp&&scopeOf(life)===originalScope&&contextOf(c)===originalContext;
 const resolved=new Map<string,WalkLeg|null>();
 async function verify(order:number[]){
  for(let i=0;i<order.length-1;i++){
   signal.throwIfAborted();
   const origin=points[order[i]],destination=points[order[i+1]],key=keyOf(origin,destination);
   if(!resolved.has(key)){
    let leg:WalkLeg|null;
    try{leg=await lookup({origin,destination,date,time:routeTime},signal);}catch{
     signal.throwIfAborted();
     leg=null;
    }
    signal.throwIfAborted();
    resolved.set(key,isValidLeg(leg)?leg:null);
   }
   if(!resolved.get(key))return false;
  }
  return true;
 }
 const score=(order:number[],offset=0):WalkMetric=>{
  let metres=0,seconds=0,fits=true;
  const sources=new Set<string>();
  const geometry:(readonly WalkPoint[])[]=[];
  let complete=true;
  if(includesAccommodation&&incoming){
   metres+=incoming.metres;seconds+=incoming.seconds;sources.add(incoming.source);
   if(incoming.paths?.length)geometry.push(...incoming.paths);else if(incoming.metres>0)complete=false;
   const available=minutesOutsideMeals(scoped.slice(0,rows[0].index),date===c.localToday?c.localMinute!:0,rows[0].time!.from);
   if(available===null||incoming.seconds>available*60||c.stay?.checkoutBy!==undefined&&date===c.localToday&&c.localMinute!>c.stay.checkoutBy)fits=false;
  }
  for(let i=0;i<order.length-1;i++){
   const p=points[order[i]],q=points[order[i+1]];
   const leg=resolved.get(keyOf(p,q))!;
   const slot=rows[offset+i],next=rows[offset+i+1];
   const leave=slot.index+baseIndex<firstRemaining&&date===c.localToday?Math.max(c.localMinute!,slot.time!.until):slot.time!.until;
   const available=minutesOutsideMeals(mealsBetween(offset+i,offset+i+1),leave,next.time!.from);
   if(available===null||leg.seconds>available*60)fits=false;
   metres+=leg.metres;seconds+=leg.seconds;sources.add(leg.source);
   if(leg.paths?.length)geometry.push(...leg.paths);else complete=false;
  }
  if(includesAccommodation&&outgoing){
   metres+=outgoing.metres;seconds+=outgoing.seconds;sources.add(outgoing.source);
   if(outgoing.paths?.length)geometry.push(...outgoing.paths);else if(outgoing.metres>0)complete=false;
   const available=minutesOutsideMeals(scoped.slice(rows.at(-1)!.index+1),rows.at(-1)!.time!.until,1439);
   if(available===null||outgoing.seconds>available*60)fits=false;
  }
  return Object.freeze({metres,seconds,fits,sources:Object.freeze([...sources].sort()),...(complete?{paths:Object.freeze(geometry)}:{}),...(scoped.some(isUnpinnedMealSlot)?{mealDetourUnverified:true}:{})});
 };
 if(rows.length>8){
  const windows=rankWalkingWindows(rows.map(({movable,time},i)=>({point:points[i],canSwap:movable,duration:time!.until-time!.from})),staysWithinMealWindow);
  if(!windows.length)return {status:'unavailable',reason:'select-stops'};
  const comparisons:{segment:WalkScope;original:WalkMetric;m:WalkMetric}[]=[];
  let checked=0,skipped=0;
  for(const segment of windows){
   const {from,to}=segment, before=[from,from+1,from+2,to],after=[from,from+2,from+1,to];
   if(!await verify(before)){skipped++;continue;}
   checked++;
   if(!await verify(after)){skipped++;continue;}
   checked++;
   comparisons.push({segment,original:score(before,from),m:score(after,from)});
  }
  if(!current())return {status:'unavailable',reason:'protected-day'};
  if(!comparisons.length)return {status:'unavailable',reason:'coverage'};
  const gain=({original,m}:typeof comparisons[number])=>original.metres-m.metres;
  const best=comparisons.filter(row=>row.original.fits&&row.m.fits&&gain(row)>=1)
   .sort((a,b)=>gain(b)-gain(a)||a.m.seconds-a.original.seconds-(b.m.seconds-b.original.seconds))[0];
  if(!best){
   const comparison=comparisons.find(row=>row.original.fits)??comparisons[0];
   return unchanged(comparison.original.fits?'no-shorter-option':'original-time-conflict',comparison.original,comparison.m,checked,skipped,comparison.segment);
  }
  const order=[...originalOrder], i=best.segment.from+1;
  [order[i],order[i+1]]=[order[i+1],order[i]];
  return keepProof({m:best.m,order},best.original,best.m,checked,skipped,best.segment);
 }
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
  if(!staysWithinMealWindow(i,j)||rows.slice(i,j+1).some(r=>!r.movable)||a.until-a.from!==b.until-b.from)continue;
  const order=[...originalOrder];[order[i],order[j]]=[order[j],order[i]];
  if(add(order))orders.push(order);
 }
 if(orders.length<2)return {status:'unavailable',reason:'select-stops'};
 await verifyHotels();
 const checkedOrders:number[][]=[];
 for(const order of orders){
  // A comparison always needs a complete baseline. A gap specific to a
  // proposed order does not invalidate another completely verified order.
  if(await verify(order))checkedOrders.push(order);
  else if(order===originalOrder)return {status:'unavailable',reason:'coverage'};
 }
 if(checkedOrders.length<2)return {status:'unavailable',reason:'coverage'};
 const checked=checkedOrders.length,skipped=orders.length-checked;
 if(!current())return {status:'unavailable',reason:'protected-day'};
 const [original,simple,...more]=checkedOrders.map(order=>score(order));
 const alternatives=[simple,...more].map((m,i)=>({m,order:checkedOrders[i+1]}))
  .sort((a,b)=>Number(b.m.fits)-Number(a.m.fits)||a.m.metres-b.m.metres||a.m.seconds-b.m.seconds);
 if(!original.fits)return unchanged('original-time-conflict',original,alternatives[0].m,checked,skipped);
 const candidate=alternatives.find(({m})=>m.fits&&original.metres-m.metres>=1);
 if(!candidate)return unchanged('no-shorter-option',original,alternatives[0].m,checked,skipped);
 return keepProof(candidate,original,simple,checked,skipped);
}

export function confirmWalkLess(plan:SavedItinerary,life:Scope,c:SimulationContext,review:Ready,confirmed:boolean){
 const proof=previews.get(review);
 if(!confirmed||!proof||!proof.allowed||Date.now()>=proof.expires||stamp(plan)!==proof.original||scopeOf(life)!==proof.scope||contextOf(c)!==proof.context||(proof.latestDeparture!==undefined&&c.localMinute!>proof.latestDeparture))return null;
 const current=plan.days.find(d=>d.id===c.dayId), after=proof.after.find(d=>d.id===c.dayId);
 if(!current||!after||!whatIfTransitionOpen(plan,life,c,current.items,after.items))return null;
 const days=structuredClone(proof.after);
 const undo=Object.freeze({tripId:plan.id,dayId:c.dayId});
 undos.set(undo,{before:proof.before,after:proof.after,context:proof.context,scope:proof.scope,applied:stamp({...plan,days}),allowed:true});
 return {days,undo};
}
export function undoWalkLess(plan:SavedItinerary,life:Scope,c:SimulationContext,undo:Undo,confirmed:boolean){
 const proof=undos.get(undo);
 if(!confirmed||!proof||stamp(plan)!==proof.applied||scopeOf(life)!==proof.scope||contextOf(c)!==proof.context)return null;
 const current=plan.days.find(d=>d.id===c.dayId), before=proof.before.find(d=>d.id===c.dayId);
 if(!current||!before||!whatIfTransitionOpen(plan,life,c,current.items,before.items))return null;
 return {days:structuredClone(proof.before)};
}
