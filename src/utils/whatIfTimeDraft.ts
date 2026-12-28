import {isUnpinnedMealSlot,itinerarySlot,minutesOutsideMeals} from './whatIfMealWindows.ts';
import {coordinate} from './mapData.mjs';
import {dayTimeSlot} from './tripClockTime.ts';
import type {EditableActivity, SavedItinerary} from './pipItinerary.ts';
import type {TripLifecycle} from './tripLifecycle.ts';
import type {SimulationContext} from './whatIfSimulation.ts';
import {protectedWhatIfDay, whatIfDay, whatIfTransitionOpen} from './whatIfDay.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import {walkingReferenceTime} from './walkingNetworkEvidence.ts';
import type {WalkLookup} from './walkLessSimulation.ts';

type Life=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type TimeEdits=Readonly<Record<string,string>>;
export const localClock=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
export function timeIssues(items:EditableActivity[]){
 return items.flatMap((item,index)=>{
  const slot=itinerarySlot(item);
  const previous=index>0?itinerarySlot(items[index-1]):null;
  const issue=!slot?'start and end time':slot.from===slot.until?'end time':previous&&Math.max(previous.from+1,previous.until)>slot.from?'overlapping time':null;
  return issue?[{item,issue}]:[];
 });
}
export function visitMinutes(category:string){
 if(/museum|gallery|exhibition|attraction|aquarium|zoo/i.test(category))return 90;
 if(/lunch|dinner|restaurant|food|park|hike|outdoor/i.test(category))return 60;
 if(/coffee|caf[eé]|breakfast|shopping/i.test(category))return 30;
 return 45;
}
export function withDraftTimes(plan:SavedItinerary,dayId:string,edits:TimeEdits){
 return {...plan,days:plan.days.map(day=>day.id===dayId?{...day,items:day.items.map(item=>
  Object.hasOwn(edits,item.id)?{...item,time:edits[item.id]}:item)}:day)};
}

/** Keep saved starts and bookings. Only fill missing times on stops safe to
 * edit; don't substitute straight-line minutes when the route is unavailable. */
export async function suggestTimes(plan:SavedItinerary,life:Life,c:SimulationContext,start:number|undefined,manual:TimeEdits,lookup:WalkLookup,signal:AbortSignal){
 const selected=whatIfDay(plan,life,c);
 if(!selected)throw Error(protectedWhatIfDay);
 const {date,day}=selected;
 const initial=withDraftTimes(plan,day.id,manual).days.find(d=>d.id===day.id)!.items;
 const arrival=plan.arrival?.date===date&&plan.arrival.planThatDay?dayTimeSlot(plan.arrival.time??''):undefined;
 if(arrival===null)throw Error('Your arrival is missing a local time. Check it before estimating this day.');
 if(!whatIfTransitionOpen(plan,life,c,day.items,initial))throw Error('A change touches a stop that has already started or has no confirmed start today.');
 const edits:Record<string,string>={...manual};
 const issues:string[]=[];
 let usesGeoapify=false;
 let previous:ReturnType<typeof dayTimeSlot>=null, previousEstimated=false;
 const walking=!plan.transport.trim()||/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim());
 const legCache=new Map<string,number|null>();
 async function walk(prevIndex:number,index:number){
  const a=coordinate(initial[prevIndex]?.place?.latitude,initial[prevIndex]?.place?.longitude),b=coordinate(initial[index].place?.latitude,initial[index].place?.longitude);
  if(!walking||!a||!b)return null;
  if(a.lat===b.lat&&a.lng===b.lng)return 0;
  const key=JSON.stringify([a.lat,a.lng,b.lat,b.lng]);
  if(legCache.has(key))return legCache.get(key)!;
  if(legCache.size>=12)return null;
  const leg=await lookup({origin:[a.lat,a.lng],destination:[b.lat,b.lng],date,time:walkingReferenceTime},signal);
  const minutes=leg&&Number.isFinite(leg.seconds)&&leg.seconds>0?Math.ceil(leg.seconds/60):null;
  if(minutes!==null&&leg?.source==='geoapify')usesGeoapify=true;
  legCache.set(key,minutes);return minutes;
 }
 let priorAnchor:number|undefined;
 let priorAnchorSlot:ReturnType<typeof dayTimeSlot>=null;
 for(const [i,item] of initial.entries()){
  signal.throwIfAborted();
  const slot=itinerarySlot(item);
  const original=day.items[i];
  const needs=!slot||slot.from===slot.until;
  const changed=Object.hasOwn(manual,item.id)&&item.time!==original.time;
  const fixed=!!stopChangeProtection(original,life,c,plan,date);
  if(isUnpinnedMealSlot(original)){
   if(changed){delete edits[item.id];issues.push(item.title+': the saved meal time was kept.');}
   const meal=itinerarySlot(original);
   if(!meal)issues.push(item.title+': keep a meal time on the schedule.');
   else if(previous&&previous.until>meal.from)issues.push(initial[i-1].title+' overlaps '+item.title+'.');
   previous=meal;
   continue;
  }
  const anchor=priorAnchor,anchorSlot=priorAnchorSlot;
  priorAnchor=i;priorAnchorSlot=slot;
  if(fixed&&(needs||changed)){
   issues.push(item.title+': '+(!slot?'start and end time':slot.from===slot.until?'end time':'a change')+' could not be drafted for this protected stop.');
   previous=slot;previousEstimated=false;continue;
  }
  if(!needs&&!changed&&!previousEstimated){
   if(previous&&Math.max(previous.from+1,previous.until)>slot.from)issues.push(item.title+': overlaps '+initial[i-1].title+'.');
   previous=slot;continue;
  }
  if(i>0&&!previous){issues.push(item.title+': the previous stop’s time is still missing.');previous=slot;previousEstimated=false;continue;}
  const travel=anchor===undefined?0:await walk(anchor,i);
  if(travel===null||anchor!==undefined&&!anchorSlot){
   issues.push(initial[anchor??i-1].title+' → '+item.title+': '+(!walking?'travel is not set to walking. Enter your own times.':'no verified walk; check the map pins or enter known times.'));
   previous=slot;previousEstimated=false;continue;
  }
  const now=date===c.localToday?(c.localMinute??1439)+1:0;
  const anchorEnd=Math.max(anchorSlot?.until??0,now);
  const travelBeforeLastSlot=anchor!==undefined&&previous?minutesOutsideMeals(initial.slice(anchor+1,i),anchorEnd,Math.max(anchorEnd,previous.until)):0;
  if(travelBeforeLastSlot===null){
   issues.push(item.title+': a meal time between stops is still missing.');
   previous=slot;previousEstimated=false;continue;
  }
  const limit=Math.max(arrival?.until??0,now,previous?Math.max(previous.from+1,Math.max(anchorEnd,previous.until)+Math.max(0,travel-travelBeforeLastSlot)):0);
  const from=slot?.from??(i>0?limit:start??arrival?.until);
  if(from===undefined){issues.push(item.title+': choose a start time.');previous=null;previousEstimated=false;continue;}
  const until=!needs?slot.until:from+visitMinutes(item.category);
  if(from<limit||until>1439){
   issues.push(item.title+': not enough time '+(from<limit?'after the previous stop or arrival.':'before midnight.'));
   previous=slot;previousEstimated=false;continue;
  }
  if(needs)edits[item.id]=localClock(from)+'–'+localClock(until);
  previous={from,until};priorAnchorSlot=previous;previousEstimated=needs||changed;
 }
 return {edits,issues,...(usesGeoapify?{geoapify:true}:{})};
}

/** Draft duration suggestions do not require a road provider. They describe
 * time to spend at a visit, not opening hours, departure/arrival guarantees or
 * travel durations. Saved starts, existing complete slots and protected visits
 * remain untouched; the scenario review must separately verify connections. */
export function provisionalVisitTimes(plan:SavedItinerary,life:Life,c:SimulationContext,edits:TimeEdits={},start=540):TimeEdits{
 const selected=whatIfDay(plan,life,c); if(!selected)return {};
 const {day,date}=selected;
 const initial=withDraftTimes(plan,day.id,edits).days.find(d=>d.id===day.id)!.items;
 const result:Record<string,string>={...edits};
 const arrival=plan.arrival?.date===date&&plan.arrival.planThatDay?dayTimeSlot(plan.arrival.time??''):undefined;
 if(arrival===null)return result;
 let previousEnd=Math.max(arrival?.until??0,date===c.localToday?(c.localMinute??1439)+1:0);
 for(const [index,item] of initial.entries()){
  const slot=itinerarySlot(item);
  if(slot&&slot.until>slot.from){previousEnd=Math.max(previousEnd,slot.until);continue;}
  if(stopChangeProtection(day.items[index],life,c,plan,date)||isUnpinnedMealSlot(item))continue;
  const nextStart=initial.slice(index+1).map(itinerarySlot).find(Boolean)?.from??1439;
  const from=slot?.from??Math.max(previousEnd,index===0?start:0),until=from+visitMinutes(item.category);
  if(from<previousEnd||until>nextStart||until>1439)continue;
  result[item.id]=localClock(from)+'–'+localClock(until);previousEnd=until;
 }
 return result;
}

/** Only future, flexible missing-time visits may be set aside. Do not
 * reinterpret a point-only meal break as an untimed sightseeing visit. */
export function untimedFlexibleVisits(plan:SavedItinerary,life:Life,c:SimulationContext){
 const selected=whatIfDay(plan,life,c);if(!selected)return [];
 return selected.day.items.filter(item=>{
  const slot=itinerarySlot(item);
  return (!slot||slot.from===slot.until)&&!stopChangeProtection(item,life,c,plan,selected.date)&&!isUnpinnedMealSlot(item);
 });
}
export function withDeferredTimingVisits(plan:SavedItinerary,dayId:string,ids:readonly string[]){
 const omitted=new Set(ids);
 return {...plan,days:plan.days.map(day=>day.id===dayId?{...day,items:day.items.filter(i=>!omitted.has(i.id))}:day)};
}
