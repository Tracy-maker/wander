import {isUnpinnedMealSlot,itinerarySlot,minutesOutsideMeals} from './whatIfMealWindows.ts';
import {coordinate} from './mapData.mjs';
import {whatIfDay,whatIfStopStarted,whatIfTransitionOpen,protectedWhatIfDay} from './whatIfDay.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import type {EditableActivity,SavedItinerary} from './pipItinerary.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import type {TripLifecycle} from './tripLifecycle.ts';
import type {SimulationContext} from './whatIfSimulation.ts';
import {checkedRainReplacement} from './whatIfRainPlaces.ts';
import {walkingReferenceTime} from './walkingNetworkEvidence.ts';
import type {WalkLookup,WalkMetric,WalkPoint} from './walkLessSimulation.ts';

type Scope=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type ScenarioProposal={status:'ready';items:EditableActivity[];summary:string;details?:string[];previewOnly?:string}|{status:'unavailable';reason:string};
export type ReadyReview={
 status:'ready'; proposal:Extract<ScenarioProposal,{status:'ready'}>; original:EditableActivity[]; suggested:EditableActivity[];
 before:WalkMetric|null;after:WalkMetric|null;block:string|null;hoursNeeded:boolean;
 routeItems:{before:EditableActivity[];after:EditableActivity[]};remainingOnly:boolean;mealDetourUnverified?:boolean;
};
export type ScenarioReview=ReadyReview|Extract<ScenarioProposal,{status:'unavailable'}>;
export type ScenarioUndo=Readonly<{tripId:string;dayId:string}>;
const fingerprint=(plan:SavedItinerary)=>JSON.stringify(plan);
const scope=(life:Scope,c:SimulationContext)=>JSON.stringify([life.stage,life.visits,life.reviewedDates,c.dayId,c.localToday,[...c.lockedIds].sort(),[...c.movableIds].sort()]);
const session=new WeakMap<ReadyReview,{before:string;scope:string;dayId:string;items:string;validUntil:number;allowed:boolean;hoursNeeded:boolean}>();
const undoProof=new WeakMap<ScenarioUndo,{after:string;scope:string;original:EditableActivity[]}>();
const scheduled=(item:EditableActivity)=>Boolean(item.eventListing||/\b(?:events?|tickets?|reservations?|bookings?|appointments?|paid|prepaid|locked|fixed|hotel|accommodation|check.in|check.out|flight)\b/i.test(item.category));
export const canAdjust=(item:EditableActivity,life:Scope,locked:readonly string[])=>!locked.includes(item.id)&&!life.visits.some(v=>v.id===item.id)&&!scheduled(item);
const unavailable=(reason:string):ScenarioReview=>({status:'unavailable',reason});
const changedOnlyInTime=(a:EditableActivity,b:EditableActivity)=>JSON.stringify({...a,time:b.time})===JSON.stringify(b);
const exactTime=itinerarySlot;
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

export async function reviewScenario(plan:SavedItinerary,life:Scope,c:SimulationContext,proposal:ScenarioProposal,lookup:WalkLookup,signal:AbortSignal):Promise<ScenarioReview>{
 if(proposal.status!=='ready')return proposal;
 const selected=whatIfDay(plan,life,c);
 if(!selected)return unavailable(protectedWhatIfDay);
 const {date,day}=selected,original=day.items;
 const next=structuredClone(proposal.items);
 const ids=plan.days.flatMap(d=>d.items.map(item=>item.id));
 if(new Set(ids).size!==ids.length||new Set(plan.days.map(d=>d.id)).size!==plan.days.length)
  return unavailable('The saved day could not be identified safely.');
 const originalById=new Map(original.map((item,index)=>[item.id,{item,index}]));
 const replacements=checkedRainReplacement(proposal,plan,c,next);
 let cursor=-1;
 const shifts:string[]=[];
 for(const item of next){
  const before=originalById.get(item.id);
  if(!before){
   const replacementPosition=replacements?.get(item.id);
   if(replacementPosition===undefined||replacementPosition<=cursor||original[replacementPosition].time!==item.time||
    next.some(candidate=>candidate.id===original[replacementPosition].id))
    return unavailable('This suggestion could not be matched safely to your saved day.');
   cursor=replacementPosition;
   continue;
  }
  if(before.index<=cursor||!changedOnlyInTime(before.item,item))return unavailable('This suggestion could not be matched safely to your saved day.');
  cursor=before.index;
  if(item.time!==before.item.time)shifts.push(item.id);
 }
 const removed=original.filter(item=>!next.some(candidate=>candidate.id===item.id)).map(item=>item.id);
 if(!next.length)return unavailable(proposal.previewOnly??'Keep at least one stop to compare a usable day.');
 if(!shifts.length&&!removed.length)return unavailable('There’s no supported change to make on this day.');
 if([...shifts,...removed].some(id=>!c.movableIds.includes(id)||stopChangeProtection(originalById.get(id)!.item,life,c,plan,date)))
  return unavailable('This change would move or remove a fixed, booked or paid stop. Try another option.');
 if(!whatIfTransitionOpen(plan,life,c,original,next))return unavailable('This change touches a stop that has already started.');
 let block=proposal.previewOnly??null;
 const nextTimes=next.map(exactTime);
 const arrival=plan.arrival?.date===date?dayTimeSlot(plan.arrival.time??''):null;
 if(nextTimes.some((t,j)=>!t||(j>0&&nextTimes[j-1]&&nextTimes[j-1]!.until>t.from)||
   (t.from===t.until&&(!scheduled(next[j])||j<next.length-1)))||
   (plan.arrival?.date===date&&(!arrival||arrival.until>(nextTimes[0]?.from??-1))))
  block??=plan.arrival?.date===date&&(!arrival||arrival.until>(nextTimes[0]?.from??-1))?'Check the arrival and first visit times.':'Review the visit times before applying.';
 if(plan.accommodation.trim())block??='The accommodation transfers are not verified for this change.';
 const walking=!plan.transport.trim()||/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim());
 if(!walking)block??='Only walking transfers can be verified for this comparison.';
 const legs=new Map<string,Awaited<ReturnType<WalkLookup>>>();
 const remaining=(rows:EditableActivity[])=>{
  const first=rows.findIndex(item=>!whatIfStopStarted(item,date,c));
  if(first<0)return [];
  let anchor=first-1;
  while(anchor>=0&&isUnpinnedMealSlot(rows[anchor]))anchor--;
  return rows.slice(Math.max(0,anchor));
 };
 const from=remaining(original),to=remaining(next);
 const spatial=(rows:EditableActivity[])=>rows.flatMap((item,index)=>isUnpinnedMealSlot(item)?[]:[{item,index}]);
 const fromSpatial=spatial(from),toSpatial=spatial(to);
 const queries=(rows:ReturnType<typeof spatial>)=>rows.slice(1).map(({item},index)=>{
  const a=coordinate(rows[index].item.place?.latitude,rows[index].item.place?.longitude),b=coordinate(item.place?.latitude,item.place?.longitude);
  return a&&b?{origin:[a.lat,a.lng] as WalkPoint,destination:[b.lat,b.lng] as WalkPoint,date,time:walkingReferenceTime}:null;
 });
 const originalQueries=queries(fromSpatial), nextQueries=queries(toSpatial);
 const key=(value:NonNullable<ReturnType<typeof queries>[number]>)=>JSON.stringify([value.origin,value.destination]);
 const unique=new Map([...nextQueries,...originalQueries].flatMap(q=>q&&!equal(q.origin,q.destination)?[[key(q),q] as const]:[]));
 if(unique.size<=12&&walking){
  const batch=[...unique];
  for(let start=0;start<batch.length;start+=3){
   signal.throwIfAborted();
   await Promise.all(batch.slice(start,start+3).map(async ([k,q])=>{
    try{legs.set(k,await lookup(q,signal));}
    catch(error){if(signal.aborted)throw error;legs.set(k,null);}
   }));
  }
 }
 signal.throwIfAborted();
 const metric=(qs:ReturnType<typeof queries>,items:EditableActivity[],anchors:ReturnType<typeof spatial>):WalkMetric|null=>{
  if(!qs.length)return null;
  const found=qs.map(q=>q?legs.get(key(q)):null);
  if(found.some(leg=>!leg||!Number.isFinite(leg.metres)||leg.metres<=0||!Number.isFinite(leg.seconds)||leg.seconds<=0))return null;
  const paths=found.flatMap(leg=>leg!.paths??[]);
  const times=anchors.map(({item})=>exactTime(item));
  return {metres:found.reduce((n,leg)=>n+leg!.metres,0),seconds:found.reduce((n,leg)=>n+leg!.seconds,0),
   fits:found.every((leg,index)=>{
    if(!times[index]||!times[index+1])return false;
    const begin=Math.max(times[index]!.until,date===c.localToday?c.localMinute!:0);
    const available=minutesOutsideMeals(items.slice(anchors[index].index+1,anchors[index+1].index),begin,times[index+1]!.from);
    return available!==null&&Math.ceil(leg!.seconds/60)<=available;
   }),
   sources:[...new Set(found.map(leg=>leg!.source))],paths,
   ...(items.some(isUnpinnedMealSlot)?{mealDetourUnverified:true}:{})};
 };
 const before=metric(originalQueries,from,fromSpatial),after=metric(nextQueries,to,toSpatial);
 const withoutPins=toSpatial.filter(({item})=>!coordinate(item.place?.latitude,item.place?.longitude));
 if(withoutPins.length)block??='Missing map pin: '+withoutPins.map(({item})=>item.title).join(', ')+'.';
 if(toSpatial.length>1&&!after)block??='Walking routes couldn’t be verified. Try again or review the map locations.';
 if(after&&!after.fits)block??='The suggested schedule doesn’t leave enough verified walking time.';
 const review:ReadyReview={status:'ready',proposal,original:structuredClone(original),suggested:next,before,after,
  routeItems:{before:fromSpatial.map(({item})=>item),after:toSpatial.map(({item})=>item)},remainingOnly:date===c.localToday,
  ...(to.some(isUnpinnedMealSlot)?{mealDetourUnverified:true}:{}),block,hoursNeeded:shifts.length>0};
 session.set(review,{before:fingerprint(plan),scope:scope(life,c),dayId:c.dayId,items:JSON.stringify(next),
  validUntil:Date.now()+5*60_000,allowed:!block,hoursNeeded:review.hoursNeeded});
 return review;
}
export function confirmScenario(plan:SavedItinerary,life:Scope,c:SimulationContext,review:ReadyReview,confirmed:boolean,userCheckedHours:boolean){
 const proof=session.get(review);
 if(!confirmed||!proof?.allowed||(proof.hoursNeeded&&!userCheckedHours)||proof.validUntil<Date.now()||
  proof.before!==fingerprint(plan)||proof.scope!==scope(life,c)||proof.items!==JSON.stringify(review.suggested))return null;
 const day=plan.days.find(day=>day.id===proof.dayId)!;
 const items=JSON.parse(proof.items) as EditableActivity[];
 if(!whatIfTransitionOpen(plan,life,c,day.items,items))return null;
 const days=plan.days.map(d=>d===day?{...d,items}:d);
 const token=Object.freeze({tripId:plan.id,dayId:day.id});
 undoProof.set(token,{after:fingerprint({...plan,days}),scope:proof.scope,original:structuredClone(day.items)});
 return {days,token};
}
export function undoScenario(plan:SavedItinerary,life:Scope,c:SimulationContext,token:ScenarioUndo){
 const proof=undoProof.get(token);
 if(!proof||proof.scope!==scope(life,c)||proof.after!==fingerprint(plan))return null;
 const selected=whatIfDay(plan,life,c);
 if(!selected||!whatIfTransitionOpen(plan,life,c,selected.day.items,proof.original))return null;
 return {days:plan.days.map(day=>day.id===token.dayId?{...day,items:structuredClone(proof.original)}:day)};
}
