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
  const slot=dayTimeSlot(item.time);
  const previous=dayTimeSlot(items[index-1]?.time??'');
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
 let previous:ReturnType<typeof dayTimeSlot>=null, previousEstimated=false;
 const walking=!plan.transport.trim()||/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim());
 const legCache=new Map<string,number|null>();
 async function walk(index:number){
  const a=coordinate(initial[index-1]?.place?.latitude,initial[index-1]?.place?.longitude),b=coordinate(initial[index].place?.latitude,initial[index].place?.longitude);
  if(!walking||!a||!b)return null;
  if(a.lat===b.lat&&a.lng===b.lng)return 0;
  const key=JSON.stringify([a.lat,a.lng,b.lat,b.lng]);
  if(legCache.has(key))return legCache.get(key)!;
  if(legCache.size>=12)return null;
  const leg=await lookup({origin:[a.lat,a.lng],destination:[b.lat,b.lng],date,time:walkingReferenceTime},signal);
  const minutes=leg&&Number.isFinite(leg.seconds)&&leg.seconds>0?Math.ceil(leg.seconds/60):null;
  legCache.set(key,minutes);return minutes;
 }
 for(const [i,item] of initial.entries()){
  signal.throwIfAborted();
  const slot=dayTimeSlot(item.time);
  const original=day.items[i];
  const needs=!slot||slot.from===slot.until;
  const changed=Object.hasOwn(manual,item.id)&&item.time!==original.time;
  const fixed=!!stopChangeProtection(original,life,c,plan,date);
  if(fixed&&(needs||changed)){
   issues.push(item.title+': '+(!slot?'start and end time':slot.from===slot.until?'end time':'a change')+' could not be drafted for this protected stop.');
   previous=slot;previousEstimated=false;continue;
  }
  if(!needs&&!changed&&!previousEstimated){
   if(previous&&Math.max(previous.from+1,previous.until)>slot.from)issues.push(item.title+': overlaps '+initial[i-1].title+'.');
   previous=slot;continue;
  }
  if(i>0&&!previous){issues.push(item.title+': the previous stop’s time is still missing.');previous=slot;previousEstimated=false;continue;}
  const travel=i>0?await walk(i):0;
  if(travel===null){
   issues.push(initial[i-1].title+' → '+item.title+': '+(!walking?'travel is not set to walking. Enter your own times.':'no verified walk; check the map pins or enter known times.'));
   previous=slot;previousEstimated=false;continue;
  }
  const limit=Math.max(arrival?.until??0,date===c.localToday?(c.localMinute??1439)+1:0,previous?Math.max(previous.from+1,previous.until+travel):0);
  const from=slot?.from??(i>0?limit:start??arrival?.until);
  if(from===undefined){issues.push(item.title+': choose a start time.');previous=null;previousEstimated=false;continue;}
  const until=!needs?slot.until:from+visitMinutes(item.category);
  if(from<limit||until>1439){
   issues.push(item.title+': not enough time '+(from<limit?'after the previous stop or arrival.':'before midnight.'));
   previous=slot;previousEstimated=false;continue;
  }
  if(needs)edits[item.id]=localClock(from)+'–'+localClock(until);
  previous={from,until};previousEstimated=needs||changed;
 }
 return {edits,issues};
}
