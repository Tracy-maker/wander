import {dayTimeSlot,slotsOverlap,editTripStop} from './itineraryEditor.ts';
import {tripDate,validDate} from './pipItinerary.mjs';
import type {EditableActivity,SavedItinerary} from './pipItinerary.mjs';
import type {TripLifecycle} from './tripLifecycle.mjs';

export type TimeRepairClock={date:string;minute:number};
export type TimeRepairScope={dayId:string;date:string;stopIds:readonly [string,string]};
export type TimeRepairLife=Pick<TripLifecycle,'stage'|'visits'>;
type TimeRepairPlan=Pick<SavedItinerary,'id'|'destination'|'startDate'|'days'>;

function activeConflict(plan:TimeRepairPlan,scope:TimeRepairScope,life:TimeRepairLife,clock:TimeRepairClock){
 const index=plan.days.findIndex(day=>day.id===scope.dayId),day=plan.days[index];
 if(life.stage==='finished'||!day||!validDate(scope.date)||scope.date!==tripDate(plan.startDate,index)||
    !validDate(clock.date)||!Number.isInteger(clock.minute)||clock.minute<0||clock.minute>=1440||scope.date<clock.date){
  throw Error('This day is no longer available for a time change.');
 }
 const [first,second]=scope.stopIds;
 const a=day.items.find(item=>item.id===first),b=day.items.find(item=>item.id===second);
 const from=a?dayTimeSlot(a.time):null,to=b?dayTimeSlot(b.time):null;
 if(first===second||!from||!to||!slotsOverlap(from,to)){
  throw Error('These stops no longer overlap. Recheck the day before changing a time.');
 }
 return day;
}
function movable(item:EditableActivity,scope:TimeRepairScope,life:TimeRepairLife,clock:TimeRepairClock){
 const slot=dayTimeSlot(item.time);
 return !!slot&&scope.stopIds.includes(item.id)&&!life.visits.some(visit=>visit.id===item.id)&&
  !item.eventListing&&!/^(?:events?|scheduled event)$/i.test(item.category.trim())&&
  (scope.date!==clock.date||slot.from>clock.minute);
}
function formatMinute(minute:number){
 return String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
}
function proposedTime(dayItems:readonly EditableActivity[],item:EditableActivity,scope:TimeRepairScope,clock:TimeRepairClock,newStart:number){
 const old=dayTimeSlot(item.time)!;
 const end=newStart+old.until-old.from;
 if(!Number.isInteger(newStart)||newStart<0||end>=1440||newStart===old.from||
    (scope.date===clock.date&&newStart<=clock.minute))return null;
 if(dayItems.some(other=>{
  if(other.id===item.id)return false;
  const range=dayTimeSlot(other.time);
  return !!range&&slotsOverlap({from:newStart,until:end},range);
 }))return null;
 return end===newStart?formatMinute(newStart):formatMinute(newStart)+'–'+formatMinute(end);
}

export function tripTimeRepairOptions(plan:TimeRepairPlan,scope:TimeRepairScope,life:TimeRepairLife,clock:TimeRepairClock){
 let day;
 try{day=activeConflict(plan,scope,life,clock);}catch{return [];}
 return day.items.filter(item=>movable(item,scope,life,clock)).map(item=>{
  const current=dayTimeSlot(item.time)!;
  // A bounded search over recorded times, not inferred transport or venue hours.
  const times=new Set<string>();
  for(let change=15;change<=120&&times.size<3;change+=15){
   for(const start of [current.from+change,current.from-change]){
    const time=proposedTime(day.items,item,scope,clock,start);
    if(time)times.add(time);
    if(times.size===3)break;
   }
  }
  return {id:item.id,title:item.title,times:[...times]};
 }).filter(item=>item.times.length);
}

export function reviewTripTimeRepair(plan:TimeRepairPlan,scope:TimeRepairScope,life:TimeRepairLife,clock:TimeRepairClock,stopId:string,requestedTime:string){
 const day=activeConflict(plan,scope,life,clock);
 const item=day.items.find(s=>s.id===stopId),requested=dayTimeSlot(requestedTime);
 if(!item||!requested||!movable(item,scope,life,clock))throw Error('Choose an unvisited future stop without a fixed event time.');
 const time=proposedTime(day.items,item,scope,clock,requested.from);
 if(!time||time!==requestedTime)throw Error('This time is no longer available. Choose another option.');
 const before={...item};
 const after={...item,time};
 const signature=JSON.stringify([plan.id,plan.destination,scope.date,day.id,scope.stopIds,day.items,life.stage,
  life.visits.filter(v=>day.items.some(s=>s.id===v.id)).map(v=>v.id).sort(),after]);
 return {tripId:plan.id,scope,before,after,signature,unchecked:day.items.filter(item=>!dayTimeSlot(item.time)).length};
}
export type TimeRepairReview=ReturnType<typeof reviewTripTimeRepair>;

export function applyTripTimeRepair(plan:TimeRepairPlan,life:TimeRepairLife,clock:TimeRepairClock,review:TimeRepairReview){
 if(plan.id!==review.tripId)throw Error('That preview belongs to a different trip.');
 const fresh=reviewTripTimeRepair(plan,review.scope,life,clock,review.before.id,review.after.time);
 if(fresh.signature!==review.signature)throw Error('The day changed after preview. Review the new plan before confirming.');
 return editTripStop(plan.days,review.scope.dayId,review.before.id,{time:review.after.time},review.before);
}
