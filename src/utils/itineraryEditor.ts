import {MAX_DAY_STOPS,MAX_TRIP_DAYS,MAX_TRIP_STOPS,newItineraryItemId,tripDate,validDate} from './pipItinerary.mjs';
import {coordinate} from './mapData.mjs';
import type {ConfirmedPlace,EditableDay,EditableActivity,ItineraryActivity,SavedItinerary} from './pipItinerary.mjs';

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


type TimeSlot = {from:number; until:number};
// Use only exact same-day, 24-hour times. "Morning", blank, ambiguous, and
// overnight labels are deliberately not converted into times or durations.
export function dayTimeSlot(value:string):TimeSlot|null {
 const match=/^(\d{1,2}):([0-5]\d)(?:\s*(?:-|–|—|to)\s*(\d{1,2}):([0-5]\d))?$/i.exec(value.trim());
 if(!match||Number(match[1])>23||(match[3]!==undefined&&Number(match[3])>23))return null;
 const from=Number(match[1])*60+Number(match[2]);
 const until=match[3]===undefined?from:Number(match[3])*60+Number(match[4]);
 return (match[3]!==undefined&&until<=from)?null:{from,until};
}
export const slotsOverlap=(a:TimeSlot,b:TimeSlot)=>a.from===b.from||(a.from<b.from?b.from<a.until:a.from<b.until);

export function reviewDayTimeConflicts(items:readonly Pick<EditableActivity,'id'|'time'>[]){
 const recognised=items.flatMap(item=>{const slot=dayTimeSlot(item.time);return slot?[{id:item.id,slot}]:[];});
 const conflicts:{first:string;second:string}[]=[];
 recognised.forEach(({id,slot},i)=>{
  for(const next of recognised.slice(i+1)){
   if(slotsOverlap(slot,next.slot))conflicts.push({first:id,second:next.id});
  }
 });
 const checkable=new Set(recognised.map(({id})=>id));
 return {conflicts,uncheckable:items.filter(item=>!checkable.has(item.id)).map(item=>item.id)};
}

type ReplacementScope = {dayId:string; date:string; stopId:string};
type ReviewClock = {date:string; minute:number};
type ReplacementCandidate = {id:string; title:string; category:string; place:ConfirmedPlace};
type StopDiffLifecycle = {stage:'planning'|'traveling'|'finished'; visits:readonly {id:string}[]};

// Only produce a reviewable replacement, never a write. The caller must supply
// a provider-verified, user-selected candidate and the destination's local clock.
// "Indoor", opening hours, price, weather and travel time are not inferred here.
export function reviewRemainingStopReplacement(plan:Pick<SavedItinerary,'id'|'destination'|'startDate'|'days'>,
 life:StopDiffLifecycle, scope:ReplacementScope, clock:ReviewClock, candidate:ReplacementCandidate){
 if(life.stage!=='traveling')throw Error('Only a trip in progress can be adjusted.');
 const index=findDay(plan.days,scope.dayId),day=plan.days[index];
 if(!validDate(scope.date)||scope.date!==tripDate(plan.startDate,index)||clock.date!==scope.date||
    !Number.isInteger(clock.minute)||clock.minute<0||clock.minute>=1440)throw Error('Check the selected day and destination time.');
 const itemIndex=findStop(day.items,scope.stopId),before=day.items[itemIndex],slot=dayTimeSlot(before.time);
 if(life.visits.some(visit=>visit.id===before.id)||!slot||slot.from<=clock.minute)throw Error('Choose an unvisited stop with a confirmed later time.');
 const {place}=candidate,point=coordinate(place.latitude,place.longitude);
 if(!candidate.title.trim()||!place.name.trim()||!place.id.trim()||!point||
    !/^[A-Za-z0-9:_-]{1,64}$/.test(candidate.id)||plan.days.some(d=>d.items.some(item=>item.id===candidate.id))||
    life.visits.some(visit=>visit.id===candidate.id))throw Error('Choose a verified replacement with a new stop ID.');
 if(day.items.some(item=>item.place?.id===place.id))throw Error('That place is already planned on this day.');
 const after:EditableActivity={id:candidate.id,title:candidate.title.trim().slice(0,180),category:candidate.category.trim().slice(0,40)||'Activity',
  time:before.time,estimate:null,place:{id:place.id,name:place.name,latitude:point.lat,longitude:point.lng}};
 const review=reviewDayTimeConflicts(day.items.map((item,i)=>i===itemIndex?after:item));
 const dst={...before,...(before.place?{place:{...before.place}}:{})};
 // Recompute and compare this exact signature immediately before confirmation,
 // supplying fresh trip + lifecycle + clock. Different days are not changed.
 const signature=JSON.stringify([plan.id,plan.destination,scope.date,day.id,day.items,
  life.visits.filter(visit=>day.items.some(item=>item.id===visit.id)).map(visit=>visit.id).sort(),after]);
 return {tripId:plan.id,dayId:day.id,date:scope.date,before:dst,after,signature,
  conflicts:review.conflicts.filter(pair=>pair.first===after.id||pair.second===after.id),uncheckable:review.uncheckable};
}
