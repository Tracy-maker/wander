import {isUnpinnedMealSlot,itinerarySlot,minutesOutsideMeals} from './whatIfMealWindows.ts';
import {coordinate} from './mapData.mjs';
import {whatIfDay,whatIfStopStarted,whatIfTransitionOpen,protectedWhatIfDay} from './whatIfDay.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import {sleepPlanRetainsVisit} from './whatIfTiming.ts';
import type {Expense} from './tripPlan.mjs';
import type {EditableActivity,SavedItinerary} from './pipItinerary.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import type {TripLifecycle} from './tripLifecycle.ts';
import type {SimulationContext} from './whatIfSimulation.ts';
import {checkedRainReplacement} from './whatIfRainPlaces.ts';
import {walkingReferenceTime} from './walkingNetworkEvidence.ts';
import type {WalkLookup,WalkMetric,WalkPoint} from './walkLessSimulation.ts';
import {stayRouteRows,stayIncomplete,stayStamp} from './whatIfStayEvidence.ts';

type Scope=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type ScenarioProposal={status:'ready';items:EditableActivity[];summary:string;details?:string[];previewOnly?:string;finishBy?:number;scheduleFinishBy?:number;sleepStart?:number;walkEvidenceGoal?:'time'|'distance';estimatedTimeIds?:string[];setAsideOnly?:true;preparationOnly?:true}|{status:'unavailable';reason:string};
type CheckedCoverage={legs:number;verified:number;metres:number;seconds:number;paths?:WalkMetric['paths'];sources:WalkMetric['sources']};
export type ReadyReview={
 status:'ready'; proposal:Extract<ScenarioProposal,{status:'ready'}>; original:EditableActivity[]; suggested:EditableActivity[];
 before:WalkMetric|null;after:WalkMetric|null;block:string|null;hoursNeeded:boolean;manualOnly?:true;
 routeItems:{before:EditableActivity[];after:EditableActivity[]};partialRoute?:{before:CheckedCoverage;after:CheckedCoverage};remainingOnly:boolean;remainingStarts?:{before?:number;after?:number};mealDetourUnverified?:boolean; accommodation?:{start?:string;return?:string;beforeDeparture?:number;afterDeparture?:number;beforeReturn?:number;afterReturn?:number;checkinAt?:number};
};
export type ScenarioReview=ReadyReview|Extract<ScenarioProposal,{status:'unavailable'}>;
export type ScenarioUndo=Readonly<{tripId:string;dayId:string}>;
const fingerprint=(plan:SavedItinerary)=>JSON.stringify(plan);
const scope=(life:Scope,c:SimulationContext)=>JSON.stringify([life.stage,life.visits,life.reviewedDates,c.dayId,c.localToday,[...c.lockedIds].sort(),[...c.movableIds].sort(),stayStamp(c)]);
const session=new WeakMap<ReadyReview,{before:string;scope:string;dayId:string;items:string;validUntil:number;allowed:boolean;hoursNeeded:boolean;latestDeparture?:number;originalDeparture?:number}>();
const undoProof=new WeakMap<ScenarioUndo,{after:string;scope:string;original:EditableActivity[];latestDeparture?:number}>();
const scheduled=(item:EditableActivity)=>Boolean(item.eventListing||/\b(?:events?|tickets?|reservations?|bookings?|appointments?|paid|prepaid|locked|fixed|hotel|accommodation|check.in|check.out|flight)\b/i.test(item.category));
export const canAdjust=(item:EditableActivity,life:Scope,locked:readonly string[])=>!stopChangeProtection(item,life,{dayId:'',localToday:'',movableIds:[],lockedIds:locked});
const unavailable=(reason:string):ScenarioReview=>({status:'unavailable',reason});
const changedOnlyInTime=(a:EditableActivity,b:EditableActivity)=>JSON.stringify({...a,time:b.time})===JSON.stringify(b);
const exactTime=itinerarySlot;
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

/** Authorize exactly one traveler-selected flexible removal, independently of
 * route optimization. No caller-supplied itinerary is accepted; every retained
 * object and its time/order are copied from the saved snapshot. The same fresh
 * scope, ledger, lifecycle and Undo checks apply. No provider lookup is made. */
export function reviewManualSkip(plan:SavedItinerary,life:Scope,c:SimulationContext,id:string,expenses:readonly Expense[]=[]):ScenarioReview{
 const selected=whatIfDay(plan,life,c);if(!selected)return unavailable(protectedWhatIfDay);
 const {date,day}=selected,original=day.items;
 const ids=plan.days.flatMap(d=>d.items.map(item=>item.id));
 if(!id||new Set(ids).size!==ids.length||new Set(plan.days.map(d=>d.id)).size!==plan.days.length)return unavailable('The saved day could not be identified safely.');
 const item=original.find(stop=>stop.id===id);
 if(!item||!c.movableIds.includes(id)||stopChangeProtection(item,life,c,plan,date,expenses))return unavailable('That stop is fixed, booked, paid or already started. Choose another stop.');
 const next=structuredClone(original.filter(stop=>stop.id!==id));
 if(!whatIfTransitionOpen(plan,life,c,original,next))return unavailable('This change touches a stop that has already started.');
 const proposal:Extract<ScenarioProposal,{status:'ready'}>={status:'ready',items:next,summary:'Remove '+item.title+' only.',details:['Other activities keep their exact times and order. Route and timing optimization are not verified by this manual change.']};
 const review:ReadyReview={status:'ready',proposal,original:structuredClone(original),suggested:next,before:null,after:null,block:null,hoursNeeded:false,manualOnly:true,routeItems:{before:[],after:[]},remainingOnly:date===c.localToday};
 session.set(review,{before:fingerprint(plan),scope:scope(life,c),dayId:c.dayId,items:JSON.stringify(next),validUntil:Date.now()+5*60_000,allowed:true,hoursNeeded:false});
 return review;
}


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
 if(proposal.sleepStart!==undefined){
  const target=proposal.sleepStart;
  if(!sleepPlanRetainsVisit(original,next,date,c))
   block??='A later start cannot be applied if it removes all remaining non-meal visits.';
  const first=next.find(item=>!isUnpinnedMealSlot(item)&&!whatIfStopStarted(item,date,c));
  const firstTime=first?itinerarySlot(first):null;
  if(!Number.isInteger(target)||target<0||target>1439||!firstTime||firstTime.from<target)
   block??='The requested later start could not be established. Review the visit times before applying.';
 }

 const nextTimes=next.map(exactTime);
 // A requested schedule end includes retained visits and meal windows;
 // it is separate from the optional return-to-accommodation deadline.
 if(proposal.scheduleFinishBy!==undefined){
  const finish=proposal.scheduleFinishBy;
  if(!Number.isInteger(finish)||finish<0||finish>1439||next.some((item,i)=>
   !whatIfStopStarted(item,date,c)&&(!nextTimes[i]||nextTimes[i]!.from===nextTimes[i]!.until||nextTimes[i]!.until>finish)))
   block??='A retained visit or meal break is outside the requested finish time, or its time is unconfirmed.';
 }
 const arrival=plan.arrival?.date===date?dayTimeSlot(plan.arrival.time??''):null;
 if(nextTimes.some((t,j)=>!t||(j>0&&nextTimes[j-1]&&nextTimes[j-1]!.until>t.from)||
   (t.from===t.until&&(!scheduled(next[j])||j<next.length-1)))||
   (plan.arrival?.date===date&&(!arrival||arrival.until>(nextTimes[0]?.from??-1))))
  block??=plan.arrival?.date===date&&(!arrival||arrival.until>(nextTimes[0]?.from??-1))?'Check the arrival and first visit times.':'Review the visit times before applying.';
 if(c.stay?.uncertain)block??=stayIncomplete;
 if(plan.accommodation?.trim()&&!c.stay?.structured)block??='The accommodation transfers are not verified for this change.';
 const walking=!plan.transport?.trim()||/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim());
 if(!walking)block??='Only walking transfers can be verified for this comparison.';
 const legs=new Map<string,Awaited<ReturnType<WalkLookup>>>();
 const remaining=(rows:EditableActivity[])=>{
  const first=rows.findIndex(item=>!whatIfStopStarted(item,date,c));
  if(first<0){
   if(c.stay?.return&&rows.length){
    let last=rows.length-1;while(last>=0&&isUnpinnedMealSlot(rows[last]))last--;
    if(last>=0)return stayRouteRows(rows.slice(last),c.stay,false);
   }
   return {items:[],start:null,return:null};
  }
  let anchor=first-1;
  while(anchor>=0&&isUnpinnedMealSlot(rows[anchor]))anchor--;
  return stayRouteRows(rows.slice(Math.max(0,anchor)),c.stay,first===0);
 };
 const fromRoute=remaining(original),toRoute=remaining(next);
 const from=fromRoute.items,to=toRoute.items;
 const spatial=(rows:EditableActivity[])=>rows.flatMap((item,index)=>isUnpinnedMealSlot(item)?[]:[{item,index}]);
 const fromSpatial=spatial(from),toSpatial=spatial(to);
 const hotelRows=new Set([fromRoute.start,fromRoute.return,toRoute.start,toRoute.return].filter(Boolean));
 const queries=(rows:ReturnType<typeof spatial>)=>rows.slice(1).map(({item},index)=>{
  const a=coordinate(rows[index].item.place?.latitude,rows[index].item.place?.longitude),b=coordinate(item.place?.latitude,item.place?.longitude);
  return a&&b?{origin:[a.lat,a.lng] as WalkPoint,destination:[b.lat,b.lng] as WalkPoint,date,time:walkingReferenceTime,hotelEdge:hotelRows.has(rows[index].item)||hotelRows.has(item)}:null;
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
  const found=qs.map(q=>q?(equal(q.origin,q.destination)&&q.hotelEdge?{metres:0,seconds:0,source:'co-located' as const,paths:undefined}:legs.get(key(q))):null);
  if(found.some(leg=>!leg||!Number.isFinite(leg.metres)||leg.metres<0||!Number.isFinite(leg.seconds)||leg.seconds<0||(leg.source!=='co-located'&&(leg.metres===0||leg.seconds===0))))return null;
  const complete=found.every(leg=>leg!.source==='co-located'||leg!.paths?.length);
  const paths=complete?found.flatMap(leg=>leg!.paths??[]):undefined;
  const times=anchors.map(({item})=>exactTime(item));
  return {metres:found.reduce((n,leg)=>n+leg!.metres,0),seconds:found.reduce((n,leg)=>n+leg!.seconds,0),
   fits:found.every((leg,index)=>{
    if(!times[index]||!times[index+1])return false;
    const begin=Math.max(times[index]!.until,date===c.localToday?c.localMinute!:0);
    const available=minutesOutsideMeals(items.slice(anchors[index].index+1,anchors[index+1].index),begin,times[index+1]!.from);
    // A check-out constraint bounds the latest feasible departure, not an invented visit time.
    return available!==null&&Math.ceil(leg!.seconds/60)<=available;
   }),
   sources:[...new Set(found.map(leg=>leg!.source))],paths,
   ...(items.some(isUnpinnedMealSlot)?{mealDetourUnverified:true}:{})};
 };
 const before=metric(originalQueries,from,fromSpatial),after=metric(nextQueries,to,toSpatial);
 if(proposal.walkEvidenceGoal&&(!before||!after||
  (proposal.walkEvidenceGoal==='time'?before.seconds<=after.seconds:before.metres<=after.metres)))
  block??='A shorter comparable walking route cannot be verified. Keep the original plan and compare again.';

 const coverage=(qs:ReturnType<typeof queries>):CheckedCoverage=>{
  const results=qs.map(q=>q?(equal(q.origin,q.destination)&&q.hotelEdge?{metres:0,seconds:0,source:'co-located'}:legs.get(key(q))):null)
   .filter((leg):leg is NonNullable<typeof leg>=>!!leg&&Number.isFinite(leg.metres)&&leg.metres>=0&&Number.isFinite(leg.seconds)&&leg.seconds>=0&&(leg.source==='co-located'||leg.metres>0&&leg.seconds>0));
  return {legs:qs.length,verified:results.length,metres:results.reduce((n,leg)=>n+leg.metres,0),seconds:results.reduce((n,leg)=>n+leg.seconds,0),paths:results.flatMap(leg=>'paths' in leg?leg.paths??[]:[]),sources:[...new Set(results.map(leg=>leg.source))]};
 };
 const beforeCoverage=coverage(originalQueries),afterCoverage=coverage(nextQueries);
 const partialRoute=(!before&&beforeCoverage.verified||!after&&afterCoverage.verified)?{before:beforeCoverage,after:afterCoverage}:undefined;
 const transfer=(route:typeof fromRoute,qs:ReturnType<typeof queries>,rows:ReturnType<typeof spatial>)=>{
  const duration=(q:typeof qs[number]|undefined)=>q?(equal(q.origin,q.destination)?0:legs.get(key(q))?.seconds):undefined;
  const incoming=route.start?duration(qs[0]):undefined,outgoing=route.return?duration(qs.at(-1)):undefined;
  const first=route.start?exactTime(rows[1]?.item??route.start):null,last=route.return?exactTime(rows.at(-2)?.item??route.return):null;
  const latestDeparture=incoming!==undefined&&first?first.from-Math.ceil(incoming/60):undefined;
  const departure=latestDeparture===undefined?undefined:Math.min(latestDeparture,c.stay?.checkoutBy??1439);
  const depart=route.start&&route.items.slice(1,rows[1]?.index).some(isUnpinnedMealSlot)?undefined:departure;
  // A meal after the last spatial stop still consumes part of the day. A meal detour is unverified.
  const lastMealEnd=route.return?route.items.filter(isUnpinnedMealSlot).reduce((m,item)=>Math.max(m,exactTime(item)?.until??0),0):0;
  const returnAt=outgoing!==undefined&&last?Math.max(last.until,lastMealEnd,date===c.localToday?c.localMinute!:0)+Math.ceil(outgoing/60):undefined;
  return {depart,returnAt};
 };
 const bt=transfer(fromRoute,originalQueries,fromSpatial),at=transfer(toRoute,nextQueries,toSpatial);
 if(toRoute.start&&c.stay?.checkoutBy!==undefined&&date===c.localToday&&c.localMinute!>c.stay.checkoutBy)block??='The saved checkout time has passed. Confirm the departure location before applying.';
 if(toRoute.start&&at.depart!==undefined&&at.depart<Math.max(0,date===c.localToday?c.localMinute!:0))block??='There is not enough time to leave the selected accommodation before the first stop.';
 if(toRoute.return&&at.returnAt!==undefined&&at.returnAt>1439)block??='The suggested route would return after midnight.';
 if(c.stay?.return&&!toRoute.return)block??='The return route could not be verified without a confirmed remaining or last visited location.';
 if(toRoute.return&&proposal.finishBy!==undefined&&(at.returnAt===undefined||at.returnAt>proposal.finishBy))block??='The suggested plan cannot be verified to return to the accommodation before the requested time.';
 const accommodation=fromRoute.start||fromRoute.return||toRoute.start||toRoute.return?{
  start:(toRoute.start??fromRoute.start)?.title,return:(toRoute.return??fromRoute.return)?.title,
  beforeDeparture:bt.depart,afterDeparture:at.depart,beforeReturn:bt.returnAt,afterReturn:at.returnAt,checkinAt:c.stay?.checkinAt}:undefined;
 const withoutPins=toSpatial.filter(({item})=>!coordinate(item.place?.latitude,item.place?.longitude));
 if(withoutPins.length)block??='Missing map pin: '+withoutPins.map(({item})=>item.title).join(', ')+'.';
 if(toSpatial.length>1&&!after)block??='Walking routes couldn’t be verified. Try again or review the map locations.';
 if(after&&!after.fits)block??='The suggested schedule doesn’t leave enough verified walking time.';
 const nextStart=(rows:EditableActivity[])=>{const item=rows.find(item=>!isUnpinnedMealSlot(item)&&!whatIfStopStarted(item,date,c));return item?exactTime(item)?.from:undefined;};
 const review:ReadyReview={status:'ready',proposal,original:structuredClone(original),suggested:next,before,after,
  routeItems:{before:fromSpatial.map(({item})=>item),after:toSpatial.map(({item})=>item)},remainingOnly:date===c.localToday,remainingStarts:{before:nextStart(original),after:nextStart(next)},accommodation,...(partialRoute?{partialRoute}:{}),
  ...(to.some(isUnpinnedMealSlot)?{mealDetourUnverified:true}:{}),block,hoursNeeded:shifts.length>0};
 session.set(review,{before:fingerprint(plan),scope:scope(life,c),dayId:c.dayId,items:JSON.stringify(next),
  validUntil:Date.now()+5*60_000,allowed:!block,hoursNeeded:review.hoursNeeded,...(date===c.localToday&&toRoute.start&&at.depart!==undefined?{latestDeparture:at.depart}:{}) ,...(date===c.localToday&&fromRoute.start&&bt.depart!==undefined?{originalDeparture:bt.depart}:{})});
 return review;
}
export function confirmScenario(plan:SavedItinerary,life:Scope,c:SimulationContext,review:ReadyReview,confirmed:boolean,userCheckedHours:boolean){
 const proof=session.get(review);
 if(!confirmed||!proof?.allowed||(proof.hoursNeeded&&!userCheckedHours)||proof.validUntil<Date.now()||
  proof.before!==fingerprint(plan)||proof.scope!==scope(life,c)||proof.items!==JSON.stringify(review.suggested)||
  (proof.latestDeparture!==undefined&&c.localMinute!>proof.latestDeparture))return null;
 const day=plan.days.find(day=>day.id===proof.dayId)!;
 const items=JSON.parse(proof.items) as EditableActivity[];
 if(!whatIfTransitionOpen(plan,life,c,day.items,items))return null;
 const days=plan.days.map(d=>d===day?{...d,items}:d);
 const token=Object.freeze({tripId:plan.id,dayId:day.id});
 undoProof.set(token,{after:fingerprint({...plan,days}),scope:proof.scope,original:structuredClone(day.items),latestDeparture:proof.originalDeparture});
 return {days,token};
}
export function undoScenario(plan:SavedItinerary,life:Scope,c:SimulationContext,token:ScenarioUndo){
 const proof=undoProof.get(token);
 if(!proof||proof.scope!==scope(life,c)||proof.after!==fingerprint(plan)||(proof.latestDeparture!==undefined&&c.localMinute!>proof.latestDeparture))return null;
 const selected=whatIfDay(plan,life,c);
 if(!selected||!whatIfTransitionOpen(plan,life,c,selected.day.items,proof.original))return null;
 return {days:plan.days.map(day=>day.id===token.dayId?{...day,items:structuredClone(proof.original)}:day)};
}
