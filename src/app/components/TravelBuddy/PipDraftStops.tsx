import {Link} from 'react-router-dom';
import {publicDestinationLink} from '../../../utils/pipDestination.mjs';
import {tripDate} from '../../../utils/pipItinerary.mjs';
import ScrollablePanel from '../ScrollablePanel';
import {useState} from 'react';
import {StopForm} from '../ItineraryControls';
import {useTrip} from '../TripContext';
import {destinationSavedPlaces,exactDestinationCity} from '../../../utils/itineraryDestination';
import type {EventCity} from '../../../utils/eventCities.mjs';
import type {ItineraryActivity,ItineraryDraft} from '../../../utils/pipItinerary.mjs';

export default function PipDraftStops({draft,onConfirm,destinationCity}:{draft:ItineraryDraft;destinationCity?:EventCity|null;onConfirm:(dayIndex:number,stopIndex:number,stop:ItineraryActivity)=>void}){
 const {trip}=useTrip(),[choice,setChoice]=useState<EventCity|null>(null),[editing,setEditing]=useState<{day:number;stop:number}|null>(null);
 const city=destinationCity||exactDestinationCity(draft.destination)||choice;
 const places=destinationSavedPlaces(city,trip.saved);
 const scheduled=draft.days.flatMap((day,index)=>day.items.length?[{day,index}]:[]);
 const unplanned=draft.days.flatMap((day,index)=>day.items.length?[]:[index+1]);
 return <section aria-label="Review suggested stops" className="pip-draft-locations">
  {scheduled.length?<p className="ww-small">Check or edit map locations if you like.</p>:<p>No stops planned yet. You can add them after saving.</p>}
  <ScrollablePanel label="Draft days" initialItems={3} mobileOnly>{scheduled.map(({day,index:dayIndex},position)=><details key={dayIndex} data-scroll-item open={position===0?true:undefined}>
   <summary>Day {dayIndex+1} · {day.items.length} {day.items.length===1?'stop':'stops'}</summary>
   <ul>{day.items.map((stop,stopIndex)=><li key={stopIndex}>
    <span>{[stop.time,stop.title].filter(Boolean).join(' · ')}</span>
    {stop.place?<small> · Location confirmed</small>:<button type="button" className="ww-secondary" aria-label={'Confirm map location for '+stop.title} onClick={()=>setEditing({day:dayIndex,stop:stopIndex})}>Find on map</button>}
    {/(?:event|festival|concert|performance)/i.test(stop.category)&&!stop.eventListing&&<small> · Event suggestion; date and availability not verified.
     {city&&<Link to={publicDestinationLink('/events',{lat:city.lat,lng:city.lng,label:city.name})+'&date='+encodeURIComponent(tripDate(draft.startDate,dayIndex))}> Check Agenda listings</Link>}
    </small>}
    {editing?.day===dayIndex&&editing.stop===stopIndex&&<StopForm locationOnly key={dayIndex+':'+stopIndex} stop={{...stop,id:dayIndex+':'+stopIndex}}
      places={places} currency={draft.currency} destination={draft.destination} city={city} showLookup={true}
      onExplore={()=>{}} onCity={setChoice} onCancel={()=>setEditing(null)} onSave={value=>{onConfirm(dayIndex,stopIndex,value);setEditing(null);}}/>}
   </li>)}</ul>
  </details>)}</ScrollablePanel>
  {unplanned.length>0&&<details className="ww-pip-unplanned-days">
   <summary>{unplanned.length} {unplanned.length===1?'day':'days'} without stops</summary>
   <ul>{unplanned.map(day=><li key={day}>Day {day}</li>)}</ul>
  </details>}
 </section>;
}
