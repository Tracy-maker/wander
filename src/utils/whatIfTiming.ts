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
 if(!items.length)return {reason:'Add a stop to this day in My Plan first.'};
 const slots:Slot[]=[];
 for(const item of items){
  const slot=dayTimeSlot(item.time),previous=slots.at(-1);
  if(!slot||(requireDuration&&slot.from===slot.until))return {reason:'Add start and end times to the stops in My Plan.'};
  if(previous&&(previous.from>=slot.from||previous.until>slot.from))
   return {reason:'Fix the overlapping or out-of-order times in My Plan first.'};
  slots.push(slot);
 }
 if(plan.arrival?.date===date&&plan.arrival.planThatDay){
  const arrival=dayTimeSlot(plan.arrival.time??'');
  if(!arrival||arrival.until>slots[0].from)return {reason:'Check the arrival and first stop times in My Plan.'};
 }
 return {items,slots,date};
}
const shiftFailure={
 'invalid-selection':'Choose a later local start time.',
 'protected-day':protectedWhatIfDay,
 'uncertain-clock':'Check the saved activity and arrival times in My Plan.',
 'existing-conflict':'Fix the overlapping or out-of-order times in My Plan first.',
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
 const startIndex=items.findIndex(item=>!whatIfStopStarted(item,date,c));
 if(startIndex<0)return no('There are no timed stops left to move today.');
 const first=slots[startIndex].from;
 if(target<=first)return no('Choose a start later than '+clock(first)+'.');
 const movableIds=items.filter(item=>!fixed(item,life,c,plan,date)).map(item=>item.id);
 const base=simulateDay(plan,life,{...c,movableIds},{scenarios:['sleep-more'],startAtOrAfter:target});
 if(base.status==='conflict'){
  const failed=items.find(item=>item.id===base.stopId);
  if(base.reason==='protected-stop'&&failed&&!fixed(failed,life,c,plan,date)&&!coordinate(failed.place?.latitude,failed.place?.longitude))
   return no('Confirm the map pin for '+failed.title+' in My Plan, then try again.');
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
  ...(unknownDuration?{previewOnly:'Add start and end times in My Plan before applying.'}:{})};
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
 const cut=slots.findIndex(slot=>slot.until>target);
 if(cut===-1)return no('The saved plan already ends by '+clock(target)+'.');
 if(items.slice(cut).some(item=>fixed(item,life,c,plan,date)))
  return no('A fixed stop ends after '+clock(target)+'. Choose a later finish to keep it.');
 if(cut===0)return no('No full stop would fit before '+clock(target)+'. Try a later finish.');
 const kept=items.slice(0,cut);
 return {status:'ready',items:kept,summary:'Finish the last stop at '+clock(slots[cut-1].until)+' and keep '+kept.length+' '+(kept.length===1?'stop.':'stops.'),
  details:['Leave out: '+items.slice(cut).map(item=>item.title).join(', ')+'.','Saved times and stop order stay the same.']};
}
