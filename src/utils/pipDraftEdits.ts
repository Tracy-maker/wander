import {validateBudgetScope} from './budgetScope.ts';
import {assertArrivalChanges,assertScheduledEventChanges,tripDate,validateEditableItinerary} from './pipItinerary.mjs';
import type {EditableItinerary,ItineraryActivity} from './pipItinerary.mjs';
import {editTripStop,removeTripStop,reorderTripStop,reviewDayTimeConflicts,dayTimeSlot} from './itineraryEditor.mjs';

export type DraftStopAction={kind:'edit';dayId:string;stopId:string;fields:ItineraryActivity}
 |{kind:'remove'|'earlier'|'later';dayId:string;stopId:string};
const titleKey=(name:string)=>name.normalize('NFKC').trim().toLocaleLowerCase();
export function editPipDraftStop(plan:EditableItinerary,action:DraftStopAction){
 const day=plan.days.find(value=>value.id===action.dayId),stop=day?.items.find(value=>value.id===action.stopId);
 if(!day||!stop)throw Error('This draft stop has changed. Open the latest draft.');
 let days=plan.days;
 if(action.kind==='edit'){
  const fields={...action.fields};
  // An existing event listing must not silently become evidence for an unrelated stop.
  if(stop.eventListing&&(fields.title!==stop.title||fields.category!==stop.category||fields.place?.id!==stop.place?.id))
   throw Error('This is a listed event. Keep its identity and edit its time, or explicitly remove it.');
  const identityChanged=fields.title!==stop.title||fields.place?.id!==stop.place?.id;
  if(identityChanged&&fields.place?.id===stop.place?.id&&fields.place&&titleKey(fields.title)!==titleKey(fields.place.name))fields.place=undefined;
  const matches=(other:typeof stop,candidate:ItineraryActivity)=>other.id!==stop.id&&(
   titleKey(other.title)===titleKey(candidate.title)||Boolean(candidate.place&&other.place?.id===candidate.place.id));
  if(identityChanged&&day.items.some(other=>matches(other,fields)))throw Error('That stop is already on this day. Choose a different place.');
  days=editTripStop(days,day.id,stop.id,fields,stop);
 }else if(action.kind==='remove')days=removeTripStop(days,day.id,stop.id,stop);
 else {
  const index=day.items.indexOf(stop),anchor=day.items[index+(action.kind==='earlier'?-1:1)];
  if(!anchor)return plan;
  days=reorderTripStop(days,day.id,stop.id,anchor.id,action.kind==='earlier'?'before':'after');
  const moved=days.find(value=>value.id===day.id)!;
  const recognized=moved.items.flatMap(item=>{const slot=dayTimeSlot(item.time);return slot?[slot.from]:[]});
  if(recognized.some((value,i)=>i>0&&value<recognized[i-1]))throw Error('Edit the local times before moving these scheduled stops out of order.');
 }
 const next=validateEditableItinerary({...plan,days});
 const changed=next.days.find(value=>value.id===day.id)!;
 const before=reviewDayTimeConflicts(day.items).conflicts;
 const prior=new Set(before.map(pair=>[pair.first,pair.second].sort().join('\u0000')));
 if(reviewDayTimeConflicts(changed.items).conflicts.some(pair=>!prior.has([pair.first,pair.second].sort().join('\u0000'))))
  throw Error('This time overlaps another stop. Choose a different local time.');
 assertScheduledEventChanges(plan,next);assertArrivalChanges(plan,next);
 return next;
}


// Keep only activities on exactly the same destination/date; never move a
// verified event to another date or infer an arrival-day time. Omitted stops
// remain available in a separate draft, as decided by the caller.
export function carryPipDraftDates(previous:EditableItinerary,next:EditableItinerary){
 if(previous.destination!==next.destination)return {plan:next,omitted:previous.days.reduce((n,d)=>n+d.items.length,0),clearedEstimates:0};
 const byDate=new Map(previous.days.map((day,i)=>[tripDate(previous.startDate,i),day]));
 const carried=next.days.map((_,i)=>byDate.get(tripDate(next.startDate,i)));
 const budgetScope=validateBudgetScope(previous.budgetScope,next.currency,next.travelerCount??1);
 let plan={...next,name:previous.name,...(budgetScope?{budgetScope}:{}),days:next.days.map((day,i)=>carried[i]?.items.length?carried[i]!:day)};
 try{assertArrivalChanges(undefined,plan);}catch{
  // Do not re-assign or silently retime stops that conflict with a changed
  // arrival. A separate retained draft protects them before the update.
  carried[0]=undefined;
  plan={...plan,days:plan.days.map((day,i)=>i===0?next.days[0]:day)};
 }
 const kept=carried.flatMap(day=>day?.items.map(stop=>stop.id)??[]);
 const old=previous.days.flatMap(day=>day.items.map(stop=>stop.id));
 let clearedEstimates=0;
 if(previous.currency!==next.currency){
  const retained=new Set(kept);
  plan={...plan,days:plan.days.map(day=>({...day,items:day.items.map(item=>{
   if(!retained.has(item.id))return item;
   if(item.estimate!==null)clearedEstimates++;
   return {...item,estimate:null,optionalUnpaidEstimateCurrency:undefined,priceEvidence:undefined};
  })}))};
 }
 return {plan:validateEditableItinerary(plan),omitted:old.filter(id=>!kept.includes(id)).length,clearedEstimates};
}
