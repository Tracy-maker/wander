import {useState} from 'react';
import {StopForm} from '../ItineraryControls';
import {useTrip} from '../TripContext';
import {destinationSavedPlaces,exactDestinationCity} from '../../../utils/itineraryDestination';
import type {EventCity} from '../../../utils/eventCities.mjs';
import type {ItineraryActivity,ItineraryDraft} from '../../../utils/pipItinerary.mjs';

export default function PipDraftStops({draft,onConfirm}:{draft:ItineraryDraft;onConfirm:(dayIndex:number,stopIndex:number,stop:ItineraryActivity)=>void}){
 const {trip}=useTrip(),[choice,setChoice]=useState<EventCity|null>(null),[editing,setEditing]=useState<{day:number;stop:number}|null>(null);
 const city=exactDestinationCity(draft.destination)||choice;
 const places=destinationSavedPlaces(city,trip.saved);
 return <section aria-label="Review suggested stops" className="pip-draft-locations">
  <h4>Review suggested stops</h4>
  <p className="ww-small">Confirmed places are added to My favorites when you save. Unconfirmed activities can stay in the plan without a pin.</p>
  {draft.days.map((day,dayIndex)=><details key={dayIndex} open={dayIndex===0?true:undefined}>
   <summary>Day {dayIndex+1} · {day.items.length} stops</summary>
   <ul>{day.items.map((stop,stopIndex)=><li key={stopIndex}>
    <span>{[stop.time,stop.title].filter(Boolean).join(' · ')}</span>
    {stop.place?<small> · Location confirmed</small>:<button type="button" className="ww-secondary" aria-label={'Confirm map location for '+stop.title} onClick={()=>setEditing({day:dayIndex,stop:stopIndex})}>Confirm location</button>}
    {editing?.day===dayIndex&&editing.stop===stopIndex&&<StopForm locationOnly key={dayIndex+':'+stopIndex} stop={{...stop,id:dayIndex+':'+stopIndex}}
      places={places} currency={draft.currency} destination={draft.destination} city={city} showLookup={true}
      onExplore={()=>{}} onCity={setChoice} onCancel={()=>setEditing(null)} onSave={value=>{onConfirm(dayIndex,stopIndex,value);setEditing(null);}}/>}
   </li>)}</ul>
  </details>)}
 </section>;
}
