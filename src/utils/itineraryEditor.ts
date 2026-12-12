import {MAX_DAY_STOPS,MAX_TRIP_DAYS,MAX_TRIP_STOPS,newItineraryItemId} from './pipItinerary.mjs';
import type {EditableDay,EditableActivity,ItineraryActivity} from './pipItinerary.mjs';

function findDay(days: EditableDay[],id: string){
 const index=days.findIndex(d=>d.id===id);
 if(index<0)throw Error('That day is no longer in the trip.');
 return index;
}
function findStop(items: EditableActivity[],id: string){
 const index=items.findIndex(stop=>stop.id===id);
 if(index<0)throw Error('That stop is no longer on this day.');
 return index;
}
export function addTripDay(days: EditableDay[],id=newItineraryItemId()){
 if(days.length>=MAX_TRIP_DAYS)throw Error('A trip can have up to '+MAX_TRIP_DAYS+' days.');
 return [...days,{id,day:days.length+1,items:[]}];
}
export function removeTripDay(days: EditableDay[],dayId: string,confirmedStopIds: string[]=[]){
 const index=findDay(days,dayId);
 if(days.length===1)throw Error('A trip needs at least one day.');
 const stopIds=days[index].items.map(item=>item.id);
 if(stopIds.length!==confirmedStopIds.length||stopIds.some((id,i)=>id!==confirmedStopIds[i]))throw Error('This day has changed. Check the stops before removing it.');
 return days.filter((_,i)=>i!==index).map((day,i)=>({...day,day:i+1}));
}
export function addTripStop(days: EditableDay[],dayId: string,fields: ItineraryActivity,id=newItineraryItemId()){
 const index=findDay(days,dayId);
 if(days[index].items.length>=MAX_DAY_STOPS)throw Error('This day already has '+MAX_DAY_STOPS+' stops.');
 if(days.reduce((total,d)=>total+d.items.length,0)>=MAX_TRIP_STOPS)throw Error('This trip already has '+MAX_TRIP_STOPS+' stops.');
 return days.map((day,i)=>i===index?{...day,items:[...day.items,{...fields,id}]}:day);
}
function checkStopSnapshot(current: EditableActivity,expected?: EditableActivity){
 if(expected&&JSON.stringify(current)!==JSON.stringify(expected))throw Error('This stop changed in another tab. Cancel and reopen it before saving.');
}
export function editTripStop(days: EditableDay[],dayId: string,stopId: string,fields: Partial<ItineraryActivity>,expected?: EditableActivity){
 const index=findDay(days,dayId),stopIndex=findStop(days[index].items,stopId);
 checkStopSnapshot(days[index].items[stopIndex],expected);
 return days.map((day,i)=>i===index?{...day,items:day.items.map((stop,j)=>j===stopIndex?{...stop,...fields,id:stop.id}:stop)}:day);
}
export function removeTripStop(days: EditableDay[],dayId: string,stopId: string,expected?: EditableActivity){
 const index=findDay(days,dayId),stopIndex=findStop(days[index].items,stopId);
 checkStopSnapshot(days[index].items[stopIndex],expected);
 return days.map((day,i)=>i===index?{...day,items:day.items.filter((_,j)=>j!==stopIndex)}:day);
}
export function moveTripStops(days: EditableDay[],fromId: string,toId: string,stopId?: string){
 const from=findDay(days,fromId),to=findDay(days,toId);
 if(from===to)throw Error('Choose another day.');
 const source=days[from].items,target=days[to].items;
 const index=stopId===undefined?null:findStop(source,stopId);
 const moved=index===null?source:[source[index]];
 if(!moved.length)throw Error('There are no stops to move.');
 if(target.length+moved.length>MAX_DAY_STOPS)throw Error('Choose another day with room for these stops.');
 return days.map((day,i)=>{
  if(i===from)return {...day,items:index===null?[]:source.filter((_,j)=>j!==index)};
  if(i===to)return {...day,items:[...target,...moved]};
  return day;
 });
}

// Change only the sequence in the chosen day; keep stable item IDs, pins,
// costs, and editable time labels. Anchors are resolved against current data.
export function reorderTripStop(days: EditableDay[],dayId: string,stopId: string,anchorId: string,side: 'before'|'after'){
 const dayIndex=findDay(days,dayId),items=days[dayIndex].items;
 const from=findStop(items,stopId),anchor=findStop(items,anchorId);
 if(from===anchor)return days;
 const remaining=items.filter((_,index)=>index!==from);
 const destination=remaining.findIndex(stop=>stop.id===anchorId)+(side==='after'?1:0);
 if(destination===from)return days;
 remaining.splice(destination,0,items[from]);
 return days.map((day,index)=>index===dayIndex?{...day,items:remaining}:day);
}
