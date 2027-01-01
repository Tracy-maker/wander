import {dayTimeSlot} from './tripClockTime.ts';
import {editTripStop,slotsOverlap} from './itineraryEditor.ts';
import {tripDate,type EditableDay,type EditableActivity,type SavedItinerary} from './pipItinerary.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import {provisionalVisitTimes} from './whatIfTimeDraft.ts';
import {whatIfStopStarted} from './whatIfDay.ts';
import type {SimulationContext} from './whatIfSimulation.ts';
import type {TripLifecycle} from './tripLifecycle.ts';
import type {Expense} from './tripPlan.mjs';

type Life=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type StopTimeEntry={stop:EditableActivity;time:string};
type Scope={life:Life;context:SimulationContext;expenses:readonly Expense[]};
type Undo={tripId:string;startDate:string;before:EditableDay;after:EditableDay;ids:string[]};
const stable=(value:unknown):string=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v);
const selected=(plan:SavedItinerary,scope:Scope)=>{
 const index=plan.days.findIndex(day=>day.id===scope.context.dayId);
 if(index<0||scope.life.stage==='finished')return null;
 const date=tripDate(plan.startDate,index);
 if(date<scope.context.localToday||scope.life.reviewedDates.includes(date))return null;
 return {day:plan.days[index],date};
};
const protection=(plan:SavedItinerary,item:EditableActivity,date:string,scope:Scope)=>
 stopChangeProtection(item,scope.life,scope.context,plan,date,scope.expenses,{ignoreElapsed:true});
export function missingTimeEntryIds(plan:SavedItinerary,scope:Scope){
 const found=selected(plan,scope);
 return found?found.day.items.filter(item=>!item.time.trim()&&!protection(plan,item,found.date,scope)).map(item=>item.id):[];
}
export function proposeItineraryTimes(plan:SavedItinerary,scope:Scope,start:number,manual:Readonly<Record<string,string>>={}){
 const ids=missingTimeEntryIds(plan,scope);
 if(!ids.length||!Number.isInteger(start)||start<0||start>=1440)return {};
 const context={...scope.context,lockedIds:[...new Set([...scope.context.lockedIds,
  ...(selected(plan,scope)?.day.items.filter(item=>!item.time.trim()&&!ids.includes(item.id)).map(item=>item.id)??[])])]};
 const manualEdits=Object.fromEntries(Object.entries(manual).filter(([id,time])=>ids.includes(id)&&dayTimeSlot(time)));
 const edits=provisionalVisitTimes(plan,scope.life,context,manualEdits,start);
 // The shared calculator may estimate a duration for a start-only neighbor.
 // Never save or change an existing clock; only offer originally blank rows.
 const known=(selected(plan,scope)?.day.items??[]).flatMap(item=>{
  const slot=dayTimeSlot(manualEdits[item.id]??item.time);return slot?[slot]:[];
 });
 const selectedEdits:Record<string,string>={};
 for(const [id,time] of Object.entries(edits)){
  const slot=dayTimeSlot(time);
  if(!ids.includes(id)||Object.hasOwn(manual,id)||!slot||slot.from<start||known.some(other=>slotsOverlap(slot,other)))continue;
  selectedEdits[id]=time;known.push(slot);
 }
 return selectedEdits;
}
export function applyMissingTimes(plan:SavedItinerary,scope:Scope,expected:EditableDay,startDate:string,rows:readonly StopTimeEntry[]){
 const found=selected(plan,scope);
 if(!found||plan.startDate!==startDate||stable(found.day)!==stable(expected))throw Error('This day changed. Reopen the time editor before saving.');
 const eligible=new Set(missingTimeEntryIds(plan,scope)),ids=rows.map(row=>row.stop.id);
 if(!rows.length||new Set(ids).size!==ids.length||rows.some(row=>!eligible.has(row.stop.id)||!dayTimeSlot(row.time)||
  stable(found.day.items.find(item=>item.id===row.stop.id))!==stable(row.stop)))
  throw Error('One or more stops are protected, already timed, or have invalid times. No times were saved.');
 const days=rows.reduce((next,row)=>editTripStop(next,expected.id,row.stop.id,{time:row.time},row.stop),plan.days);
 const after=days.find(day=>day.id===expected.id)!;
 return {days,undo:{tripId:plan.id,startDate:plan.startDate,before:structuredClone(found.day),after:structuredClone(after),ids} satisfies Undo};
}
export type ItineraryTimeUndo=Undo;
export function undoMissingTimes(plan:SavedItinerary,scope:Scope,undo:Undo){
 const found=selected(plan,scope);
 if(!found||plan.id!==undo.tripId||plan.startDate!==undo.startDate||stable(found.day)!==stable(undo.after)||
  found.day.items.some(item=>undo.ids.includes(item.id)&&(protection(plan,item,found.date,scope)||whatIfStopStarted(item,found.date,scope.context))))
  throw Error('The day or its protected stops changed. The saved times were not undone.');
 return plan.days.map(day=>day.id===found.day.id?structuredClone(undo.before):day);
}
