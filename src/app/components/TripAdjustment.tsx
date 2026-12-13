import {useState} from 'react';
import type {EditableActivity,EditableDay,SavedItinerary} from '../../utils/pipItinerary';
import {newItineraryItemId} from '../../utils/pipItinerary.mjs';
import {reviewDayTimeConflicts,reviewRemainingStopReplacement} from '../../utils/itineraryEditor.mjs';
import {coordinate} from '../../utils/mapData.mjs';
import {distanceKm} from '../../utils/discovery.mjs';
import type {SavedPlace} from '../../utils/tripPlan';
import type {TripLifecycle} from '../../utils/tripLifecycle';

type Candidate=Parameters<typeof reviewRemainingStopReplacement>[4];
type Review=ReturnType<typeof reviewRemainingStopReplacement>;

export function destinationClock(zone:string){
 const now=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const part=(key:string)=>now.find(x=>x.type===key)?.value??'';
 return {date:part('year')+'-'+part('month')+'-'+part('day'),minute:Number(part('hour'))*60+Number(part('minute'))};
}
function candidateFor(place:SavedPlace,id:string):Candidate|null{
 const point=coordinate(place.latitude,place.longitude);
 return point&&place.kind!=='event'?{id,title:place.name,category:place.kind==='food'?'Food':'Activity',
  place:{id:place.id,name:place.name,latitude:point.lat,longitude:point.lng}}:null;
}
export function verifyTripAdjustment(plan:SavedItinerary, life:TripLifecycle, zone:string, date:string, dayId:string,
 review:Review, place:SavedPlace){
 const candidate=candidateFor(place,review.after.id);
 if(!candidate)throw Error('This saved place is no longer available. Review another option.');
 const fresh=reviewRemainingStopReplacement(plan,life,{dayId,date,stopId:review.before.id},destinationClock(zone),candidate);
 if(fresh.signature!==review.signature||fresh.conflicts.length)throw Error('This day changed. Review the options again before saving.');
 return plan.days.map(day=>day.id===dayId?{...day,items:day.items.map(stop=>stop.id===fresh.before.id?fresh.after:stop)}:day);
}
export function TripTimeConflicts({items}:{items:EditableActivity[]}){
 const {conflicts}=reviewDayTimeConflicts(items);
 if(!conflicts.length)return null;
 const title=(id:string)=>items.find(item=>item.id===id)?.title??'Stop';
 return <aside className="ww-trip-inline" aria-label="Overlapping times"><strong>Check overlapping stops</strong>
  <ul>{conflicts.map(({first,second})=><li key={first+':'+second}>{title(first)} and {title(second)}</li>)}</ul>
  <p className="ww-small">Only explicit 24-hour times are compared. No stops were changed.</p>
 </aside>;
}
export function tripAdjustmentOptions(plan:SavedItinerary,day:EditableDay,date:string,life:TripLifecycle,zone:string,places:SavedPlace[]){
 let clock:ReturnType<typeof destinationClock>;
 try{clock=destinationClock(zone);}catch{return null;}
 if(clock.date!==date||life.stage!=='traveling')return null;
 const pinned=places.filter(p=>candidateFor(p,'preview-option')&&!day.items.some(stop=>stop.place?.id===p.id));
 const example=pinned[0]&&candidateFor(pinned[0],'preview-option');
 const eligible=example?day.items.filter(stop=>{
  try{reviewRemainingStopReplacement(plan,life,{dayId:day.id,date,stopId:stop.id},clock,example);return true;}catch{return false;}
 }):[];
 return {clock,pinned,eligible};
}
export default function TripAdjustment({plan,day,date,life,zone,places,opened,onApply}:{
 plan:SavedItinerary;day:EditableDay;date:string;life:TripLifecycle;zone:string;places:SavedPlace[];opened:boolean;
 onApply:(review:Review,place:SavedPlace)=>boolean;
}){
 const [stopId,setStop]=useState(''),[placeId,setPlace]=useState('');
 const [review,setReview]=useState<Review|null>(null),[error,setError]=useState('');
 const available=tripAdjustmentOptions(plan,day,date,life,zone,places);
 if(!available)return null;
 const {clock,pinned,eligible}=available;
 const stop=eligible.find(row=>row.id===stopId),place=pinned.find(row=>row.id===placeId);
 const anchor=stop?.place&&coordinate(stop.place.latitude,stop.place.longitude);
 const km=(p:SavedPlace)=>{const pin=coordinate(p.latitude,p.longitude);return anchor&&pin?distanceKm(anchor,pin):null;};
 const options=[...pinned].sort((a,b)=>(km(a)??Infinity)-(km(b)??Infinity)||a.name.localeCompare(b.name));
 function clear(){setReview(null);setError('');}
 return <details className="ww-trip-inline ww-trip-day-favorites" open={opened||undefined}>
  <summary>Review an alternative for today</summary>
  <p className="ww-small">Choose a saved place in this destination to replace one upcoming stop. The time stays the same. Check opening hours and travel time yourself.</p>
  {!pinned.length?<p>No bookmarked places with a map pin to suggest for this day.</p>:!eligible.length?
   <p>No unvisited stops with a later, exact start time can be replaced.</p>:<>
    <label>Upcoming stop <select value={stopId} onChange={e=>{setStop(e.target.value);setPlace('');clear();}}>
     <option value="">Choose a stop</option>{eligible.map(row=><option value={row.id} key={row.id}>{row.time} · {row.title}</option>)}
    </select></label>
    <label>Alternative from Favorites <select disabled={!stop} value={placeId} onChange={e=>{setPlace(e.target.value);clear();}}>
     <option value="">Choose a saved place</option>{options.map(row=>{const distance=km(row);return <option key={row.id} value={row.id}>
      {row.name}{distance!==null?' · '+distance.toFixed(1)+' km straight line':''}
     </option>;})}
    </select></label>
    {place?.url&&<p><a href={place.url} target="_blank" rel="noopener noreferrer">Open saved listing for {place.name}</a></p>}
    {!review&&<button type="button" disabled={!stop||!place} onClick={()=>{
     if(!stop||!place)return;
     const candidate=candidateFor(place,newItineraryItemId());
     if(!candidate)return;
     try{setReview(reviewRemainingStopReplacement(plan,life,{dayId:day.id,date,stopId:stop.id},destinationClock(zone),candidate));setError('');}
     catch(e){setError(e instanceof Error?e.message:'Could not review this change.');}
    }}>Review change</button>}
    {review&&<div aria-label="Stop replacement review">
     <p><b>Before:</b> {review.before.time} · {review.before.title}</p>
     <p><b>After:</b> {review.after.time} · {review.after.title}</p>
     <p className="ww-small">Only this stop changes. Other stops, visits and expenses stay as they are. Add a new cost estimate if needed.</p>
     {review.conflicts.length>0&&<p>That time overlaps with another stop. Edit the times before replacing this stop.</p>}
     {review.uncheckable.length>0&&<p className="ww-small">Some stops don’t have exact times, so check the rest of this day yourself.</p>}
     <div className="ww-trip-actions">
      <button type="button" disabled={!place||review.conflicts.length>0} onClick={()=>{
       if(place&&onApply(review,place)){setStop('');setPlace('');clear();}
      }}>Confirm replacement</button>
      <button type="button" className="ww-secondary" onClick={clear}>Keep original stop</button>
     </div>
    </div>}
   </>}
  {error&&<p role="alert">{error}</p>}
 </details>;
}
