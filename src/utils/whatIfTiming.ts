import {isUnpinnedMealSlot,itinerarySlot} from './whatIfMealWindows.ts';
import {coordinate} from './mapData.mjs';
import {dayTimeSlot} from './tripClockTime.ts';
import {type EditableActivity,type SavedItinerary} from './pipItinerary.ts';
import {simulateDay,type SimulationContext} from './whatIfSimulation.ts';
import {whatIfDay,whatIfStopStarted,protectedWhatIfDay} from './whatIfDay.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import type {TripLifecycle} from './tripLifecycle.ts';

type Scope=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
type Result=
 | {status:'ready';items:EditableActivity[];summary:string;details?:string[];previewOnly?:string}
 | {status:'unavailable';reason:string};
type Slot=NonNullable<ReturnType<typeof dayTimeSlot>>;
const clock=(minute:number)=>[Math.floor(minute/60),minute%60].map(n=>String(n).padStart(2,'0')).join(':');
const no=(reason:string):Result=>({status:'unavailable',reason});
const clockValid=(minute:number)=>Number.isInteger(minute)&&minute>=0&&minute<=1439;
const mealCategory=/^(?:food|meal|breakfast|lunch|dinner|restaurant|cafe|café|snack)$/i;

/** A delayed start must not turn a sightseeing day into a single restaurant
 * visit. A genuinely food-only day is still eligible. Started activities
 * and generated meal placeholders do not count as remaining visits. */
export function sleepPlanRetainsVisit(original:readonly EditableActivity[],suggested:readonly EditableActivity[],date:string,c:SimulationContext){
 const visit=(item:EditableActivity)=>!whatIfStopStarted(item,date,c)&&!isUnpinnedMealSlot(item)&&!mealCategory.test(item.category.trim());
 return !original.some(visit)||suggested.some(visit);
}

function fixed(item:EditableActivity,life:Scope,c:SimulationContext,plan:SavedItinerary,date:string){
 return !c.movableIds.includes(item.id)||!!stopChangeProtection(item,life,c,plan,date);
}
function readDay(plan:SavedItinerary,life:Scope,c:SimulationContext,requireDuration:boolean):
 {items:EditableActivity[];slots:Slot[];date:string}|{reason:string}{
 const selected=whatIfDay(plan,life,c);
 if(!selected)return {reason:protectedWhatIfDay};
 const {date,day}=selected;
 const ids=plan.days.flatMap(day=>day.items.map(stop=>stop.id));
 if(new Set(plan.days.map(day=>day.id)).size!==plan.days.length||new Set(ids).size!==ids.length)
  return {reason:'The saved day could not be identified safely.'};
 const items=day.items;
 if(!items.length)return {reason:'Add a stop to this day in My Itinerary first.'};
 const slots:Slot[]=[];
 for(const item of items){
  const slot=itinerarySlot(item),previous=slots.at(-1);
  if(!slot||(requireDuration&&slot.from===slot.until))return {reason:'Check '+item.title+': a start and end time are needed.'};
  if(previous&&(previous.from>=slot.from||previous.until>slot.from))
   return {reason:'Review overlapping or out-of-order visit times here.'};
  slots.push(slot);
 }
 if(plan.arrival?.date===date&&plan.arrival.planThatDay){
  const arrival=dayTimeSlot(plan.arrival.time??'');
  if(!arrival||arrival.until>slots[0].from)return {reason:'Check the arrival and first stop times in My Itinerary.'};
 }
 return {items,slots,date};
}
const shiftFailure={
 'invalid-selection':'Choose a later local start time.',
 'protected-day':protectedWhatIfDay,
 'uncertain-clock':'Check the saved activity and arrival times in My Itinerary.',
 'existing-conflict':'Review overlapping or out-of-order visit times here.',
 'protected-stop':'That start would move a fixed stop. Try starting a little earlier.',
 'out-of-day':'That start would run past midnight. Try a shorter delay.',
} as const;

/** A later start is a candidate, not evidence of travel feasibility or opening hours.
 * Reuse the existing timing simulation, then prefer retaining original gaps between
 * consecutive flexible stops when possible. The common verifier checks actual legs
 * and requires confirmed opening hours for any shifted stop before applying. */
export function proposeSleep(plan:SavedItinerary,life:Scope,c:SimulationContext,target:number):Result{
 if(!clockValid(target))return no('Choose a valid local start time.');
 const day=readDay(plan,life,c,false);
 if('reason' in day)return no(day.reason);
 const {items,slots,date}=day;
 const startIndex=items.findIndex(item=>!isUnpinnedMealSlot(item)&&!whatIfStopStarted(item,date,c));
 if(startIndex<0)return no('There are no timed stops left to move today.');
 const first=slots[startIndex].from;
 if(target<=first)return no('Choose a start later than '+clock(first)+'.');
 const movableIds=items.filter(item=>!fixed(item,life,c,plan,date)).map(item=>item.id);
 const base=simulateDay(plan,life,{...c,movableIds},{scenarios:['sleep-more'],startAtOrAfter:target});
 if(base.status==='conflict'){
  const failed=items.find(item=>item.id===base.stopId);
  if(base.reason==='protected-stop'&&failed&&!fixed(failed,life,c,plan,date)&&!coordinate(failed.place?.latitude,failed.place?.longitude))
   return no('Confirm the map pin for '+failed.title+' in My Itinerary, then try again.');
  return no(shiftFailure[base.reason]);
 }
 if(base.status!=='ready')return no('There’s no safe later start for this day.');
 const baseTimes=new Map(base.changes.map(change=>[change.stopId,change.after]));
 const delay=target-first;
 const flexiblePrefix=items.findIndex((item,i)=>i>=startIndex&&!movableIds.includes(item.id));
 const cut=flexiblePrefix===-1?items.length:flexiblePrefix;
 const openUntil=slots[cut]?.from??1439;
 const endShifted=slots[cut-1].until+delay;
 // Do not keep a gap-preserving candidate that creates a new overlap. If the
 // fixed appointment needs more slack, fall back to the existing simulator.
 const fits=cut>startIndex&&(slots[cut]?endShifted<openUntil:endShifted<=openUntil);
 const suggested=items.map((item,i)=>{
  const slot=slots[i];
  const after=fits&&i>=startIndex&&i<cut
   ?clock(slot.from+delay)+(slot.from===slot.until?'':'–'+clock(slot.until+delay))
   :baseTimes.get(item.id);
  return after?{...item,time:after}:item;
 });
 const unknownDuration=slots.some(slot=>slot.from===slot.until);
 return {status:'ready',items:suggested,
  summary:'Start at '+clock(target)+' instead of '+clock(first)+'.',
  details:[fits?'Original gaps between the moved stops are preserved.':'The later start uses available schedule gaps before fixed plans.'],
  ...(unknownDuration?{previewOnly:'Review the missing start and end times before applying.'}:{})};
}

/** Keep the saved order and stop durations. Drop only flexible stops whose
 * saved visit would run past the requested deadline; verify actual legs for the
 * retained order before applying. The finish is the end of the last saved visit,
 * not an invented hotel-return or transit arrival. */
export function proposeLessTime(plan:SavedItinerary,life:Scope,c:SimulationContext,target:number):Result{
 if(!clockValid(target))return no('Choose a valid local finish time.');
 const day=readDay(plan,life,c,true);
 if('reason' in day)return no(day.reason);
 const {items,slots,date}=day;
 if(date===c.localToday&&target<=c.localMinute!)return no('Choose a finish time later than now at your destination.');
 const cut=slots.findIndex((slot,index)=>!isUnpinnedMealSlot(items[index])&&slot.until>target);
 if(cut===-1)return no('The saved plan already ends by '+clock(target)+'.');
 const removed=items.slice(cut).filter(item=>!isUnpinnedMealSlot(item));
 if(removed.some(item=>fixed(item,life,c,plan,date)))
  return no('A fixed stop ends after '+clock(target)+'. Choose a later finish to keep it.');
 const visits=items.slice(0,cut).filter(item=>!isUnpinnedMealSlot(item));
 if(!visits.length)return no('No full stop would fit before '+clock(target)+'. Try a later finish.');
 const end=slots[items.indexOf(visits[visits.length-1])].until;
 const kept=items.filter(item=>!removed.includes(item));
 return {status:'ready',items:kept,summary:'Finish the last stop at '+clock(end)+' and keep '+visits.length+' '+(visits.length===1?'stop.':'stops.'),
  details:['Leave out: '+removed.map(item=>item.title).join(', ')+'.','Saved times and stop order stay the same.',...(kept.some(isUnpinnedMealSlot)?['Saved meal breaks stay on the schedule.']:[])]};
}

/** Try the saved order first. If a firm stop makes a later start impossible,
 * test up to three optional visits before it. A result is still only a draft
 * until the common verifier checks every real walking leg and opening hours. */
export function proposeSleepAdjustment(plan:SavedItinerary,life:Scope,c:SimulationContext,target:number,preferredIds:readonly string[]=[]):Result{
 const first=proposeSleep(plan,life,c,target);
 const selected=whatIfDay(plan,life,c);
 if(first.status!=='unavailable'||!selected||!/^That start would move a fixed stop/.test(first.reason))return first;
 const {date,day}=selected;
 const firstRemaining=day.items.findIndex(item=>!isUnpinnedMealSlot(item)&&!whatIfStopStarted(item,date,c));
 const boundary=day.items.findIndex((item,i)=>i>=firstRemaining&&fixed(item,life,c,plan,date));
 const firstSlot=dayTimeSlot(day.items[firstRemaining]?.time??'');
 if(boundary<=firstRemaining||!firstSlot)return first;
 const preferred=new Set(preferredIds);
 const candidates=day.items.slice(firstRemaining,boundary)
  .filter(item=>!isUnpinnedMealSlot(item)&&!fixed(item,life,c,plan,date)&&!preferred.has(item.id))
  .sort((a,b)=>{
   const x=dayTimeSlot(a.time),y=dayTimeSlot(b.time);
   return ((y?.until??0)-(y?.from??0))-((x?.until??0)-(x?.from??0))||a.id.localeCompare(b.id);
  }).slice(0,3);
 for(const candidate of candidates){
  const items=day.items.filter(item=>item.id!==candidate.id);
  const adjusted={...plan,days:plan.days.map(row=>row===day?{...row,items}:row)};
  const next=proposeSleep(adjusted,life,c,target);
  if(next.status==='ready')return {...next,summary:'Start at '+clock(target)+' and save '+candidate.title+' for later.'};
 }
 return first;
}

/** A hotel return deadline includes the checked final walking leg. Try at most
 * three retained endings, keeping original order and all protected visits. */
export async function proposeLessTimeWithStay(plan:SavedItinerary,life:Scope,c:SimulationContext,target:number,lookup:import('./walkLessSimulation.ts').WalkLookup,signal:AbortSignal):Promise<Result & {finishBy?:number}>{
 const baseline=proposeLessTime(plan,life,c,target);
 const hotel=c.stay?.return;
 if(!hotel||!clockValid(target))return baseline;
 const selected=whatIfDay(plan,life,c);
 if(!selected)return baseline;
 const {date,day}=selected;
 const {hotelLeg}=await import('./whatIfStayEvidence.ts');
 if(plan.transport.trim()&&!/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim()))return {...baseline,finishBy:target};
 const stops=day.items.filter(item=>!isUnpinnedMealSlot(item));
 const candidates=stops.filter(item=>{const t=itinerarySlot(item);return t&&t.until<=target;}).reverse().slice(0,3);
 for(const last of candidates){
  signal.throwIfAborted();
  const time=itinerarySlot(last)!;
  const after=day.items.slice(day.items.indexOf(last)+1);
  const removals=after.filter(item=>!isUnpinnedMealSlot(item));
  if(removals.some(item=>fixed(item,life,c,plan,date)))return no('A protected stop prevents an earlier return to the accommodation. Choose a later finish.');
  const leg=await hotelLeg(last,hotel,date,lookup,signal,'return');
  if(!leg)continue;
  const lastMealEnd=day.items.filter(isUnpinnedMealSlot).reduce((m,item)=>Math.max(m,itinerarySlot(item)?.until??0),0);
  const returnAt=Math.max(time.until,lastMealEnd,date===c.localToday?c.localMinute!:0)+Math.ceil(leg.seconds/60);
  if(returnAt>target)continue;
  if(removals.length===0)return no('The saved plan can return to '+hotel.name+' around '+clock(returnAt)+' by walking. No change is needed.');
  const candidate=proposeLessTime(plan,life,c,time.until);
  if(candidate.status==='ready')return {...candidate,finishBy:target,summary:'Return to '+hotel.name+' around '+clock(returnAt)+'.',details:[...(candidate.details??[]),'The final walking leg was checked; opening hours and real travel conditions may vary.']};
 }
 return baseline.status==='ready'?{...baseline,finishBy:target,previewOnly:'A return to the accommodation before the requested time could not be verified.'}:no('I couldn’t verify an earlier return without moving protected plans. Try another finish time.');
}
