import {tripDate,validDate,type EditableActivity,type SavedItinerary} from './pipItinerary.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import type {TripLifecycle} from './tripLifecycle.ts';
import type {SimulationContext} from './whatIfSimulation.ts';

type Life=Pick<TripLifecycle,'stage'|'reviewedDates'>;
export const protectedWhatIfDay='Choose today or a future, unreviewed day in an active trip.';
const validMinute=(n:unknown):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<1440;
export function whatIfDay(plan:SavedItinerary,life:Life,c:SimulationContext){
 const index=plan.days.findIndex(d=>d.id===c.dayId);
 if(index<0||!validDate(plan.startDate)||!validDate(c.localToday))return null;
 const date=tripDate(plan.startDate,index);
 if(!validDate(date)||life.stage==='finished'||date<c.localToday||life.reviewedDates.includes(date)||
   (date===c.localToday&&!validMinute(c.localMinute))||
   (plan.arrival?.date===date&&!plan.arrival.planThatDay))return null;
 return {index,date,day:plan.days[index]};
}
export function whatIfStopStarted(stop:EditableActivity,date:string,c:SimulationContext){
 if(date>c.localToday)return false;
 const slot=dayTimeSlot(stop.time);
 return date<c.localToday||!validMinute(c.localMinute)||!slot||slot.from<=c.localMinute;
}
/** The context fingerprint intentionally excludes the minute: ticking normally
 * is harmless. At Apply and Undo compare both versions of every changed stop
 * against the fresh local clock, including stops removed by the proposal. */
export function whatIfTransitionOpen(plan:SavedItinerary,life:Life,c:SimulationContext,from:readonly EditableActivity[],to:readonly EditableActivity[]){
 const selection=whatIfDay(plan,life,c);
 if(!selection)return false;
 const previous=new Map(from.map(item=>[item.id,item])), next=new Map(to.map(item=>[item.id,item]));
 for(const id of new Set([...previous.keys(),...next.keys()])){
  const a=previous.get(id),b=next.get(id);
  if(JSON.stringify(a)===JSON.stringify(b))continue;
  if((a&&whatIfStopStarted(a,selection.date,c))||(b&&whatIfStopStarted(b,selection.date,c)))return false;
 }
 return true;
}
