import type {SavedItinerary} from './pipItinerary.mjs';
import {tripDate} from './pipItinerary.mjs';
import type {TripLifecycle} from './tripLifecycle.mjs';

// Read-only view of the saved plan and explicitly recorded visits. Removed
// stops are not evidence of cancellation; no cancellation history is stored.
export function tripMemories(plan:SavedItinerary,life:TripLifecycle){
 const visits=[...life.visits].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 const visitedById=new Map(visits.map(visit=>[visit.id,visit]));
 const rows=plan.days.flatMap((day,index)=>day.items.map(stop=>({
  id:stop.id,title:stop.title,plannedDate:tripDate(plan.startDate,index),plannedTime:stop.time,
  actualVisit:visitedById.get(stop.id)??null,
 })));
 const plannedIds=new Set(rows.map(row=>row.id));
 return {rows,visits,offPlanVisits:visits.filter(visit=>!plannedIds.has(visit.id)),
  notes:[...life.notes].sort((a,b)=>a.date.localeCompare(b.date)),cancellationHistory:null,
  summary:life.report};
}

/** Keep the saved date for planned rows and the actual date for visit records. */
export function memoriesByDay(memories:ReturnType<typeof tripMemories>){
 type Day={date:string;planned:typeof memories.rows;recorded:typeof memories.visits;otherVisits:typeof memories.visits};
 const dates=new Map<string,Day>();
 const at=(date:string)=>{
  let day=dates.get(date);
  if(!day){day={date,planned:[],recorded:[],otherVisits:[]};dates.set(date,day);}
  return day;
 };
 const plannedDates=new Map(memories.rows.map(row=>[row.id,row.plannedDate]));
 for(const row of memories.rows)at(row.plannedDate).planned.push(row);
 for(const visit of memories.visits){
  const day=at(visit.date);
  day.recorded.push(visit);
  if(plannedDates.get(visit.id)!==visit.date)day.otherVisits.push(visit);
 }
 return [...dates.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
