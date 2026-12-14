import type {EditableActivity,EditableDay,SavedItinerary} from './pipItinerary';
import type {TripLifecycle} from './tripLifecycle';
import {coordinate} from './mapData.mjs';
import {distanceKm} from './discovery.mjs';

export const replanningLimit=6;
export const replanStyles={relaxed:'a relaxed, easy-paced day',explore:'a day focused on sightseeing',food:'a day focused on food stops'} as const;
export type ReplanStyle=keyof typeof replanStyles;
export type ReplanChoice={key:string;activity:EditableActivity;external:boolean};
export const lockedForReplan=(stop:EditableActivity,life:TripLifecycle)=>
 Boolean(stop.eventListing||stop.time.trim()||!stop.place||!coordinate(stop.place.latitude,stop.place.longitude)||
  life.visits.some(visit=>visit.id===stop.id));

export function dayReplanSnapshot(plan:SavedItinerary,day:EditableDay,life:TripLifecycle){
 return JSON.stringify([plan.id,plan.destination,plan.startDate,plan.budgetIntent,plan.arrival,plan.days.findIndex(d=>d.id===day.id),day,
  life.stage,life.visits.filter(v=>day.items.some(stop=>stop.id===v.id)).map(v=>v.id).sort()]);
}
export function parseReplanOrder(answer:unknown,size:number):number[]|null{
 if(typeof answer!=='string'||answer.length>400)return null;
 const data=answer.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu,'$1');
 try{
  const ids:unknown=JSON.parse(data);
  return Array.isArray(ids)&&ids.length===size&&new Set(ids).size===size&&ids.every(id=>
   Number.isInteger(id)&&id>=1&&id<=size)?ids.map(id=>id-1):null;
 }catch{return null;}
}
export function closestReplanOrder(choices:ReplanChoice[]){
 const options=choices.map(({activity},i)=>({i,point:coordinate(activity.place?.latitude,activity.place?.longitude)}));
 if(options.length<2||options.some(x=>!x.point))return options.map(x=>x.i);
 const result=[options.shift()!];
 while(options.length){
  const chosen=result.at(-1)!.point!;
  const next=options.reduce((best,current,i)=>distanceKm(chosen,current.point!)<distanceKm(chosen,options[best].point!)?i:best,0);
  result.push(options.splice(next,1)[0]);
 }
 return result.map(o=>o.i);
}
// Keep timed, visited and dated stops as anchors. Suggested choices only occupy
// flexible slots or append when there is room. Nothing here writes to storage.
export function proposedDayItems(day:EditableDay,life:TripLifecycle,choices:ReplanChoice[],order:number[]){
 const selected=order.map(index=>choices[index].activity);
 const queue=[...selected];
 const result=day.items.flatMap(stop=>lockedForReplan(stop,life)?[stop]:queue.length?[queue.shift()!]:[]);
 return [...result,...queue];
}
