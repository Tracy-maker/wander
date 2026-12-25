import {Link} from 'react-router-dom';
import {publicDestinationLink} from '../../../utils/pipDestination.mjs';
import {tripDate} from '../../../utils/pipItinerary.mjs';
import ScrollablePanel from '../ScrollablePanel';
import {useState} from 'react';
import {StopForm} from '../ItineraryControls';
import {useTrip} from '../TripContext';
import {destinationSavedPlaces,exactDestinationCity} from '../../../utils/itineraryDestination';
import type {EventCity} from '../../../utils/eventCities.mjs';
import type {ItineraryActivity,EditableItinerary} from '../../../utils/pipItinerary.mjs';
import type {DraftStopAction} from '../../../utils/pipDraftEdits';
import {buildBudgetAllocation} from '../../../utils/budgetAllocation';
import BudgetDaySummary from '../BudgetDaySummary';
import BudgetDailyRange from '../BudgetDailyRange';
import type {BudgetCurrencyQuote} from '../BudgetCurrencyProjection';

export default function PipDraftStops({draft,onConfirm,onChange,destinationCity,unverifiedModelSuggestions=false,quote}:{draft:EditableItinerary;quote?:BudgetCurrencyQuote;unverifiedModelSuggestions?:boolean;destinationCity?:EventCity|null;onConfirm:(dayIndex:number,stopIndex:number,stop:ItineraryActivity)=>void;onChange:(action:DraftStopAction)=>boolean}){
 const {trip}=useTrip(),[choice,setChoice]=useState<EventCity|null>(null),[editing,setEditing]=useState<{day:string;stop:string;mode:'location'|'edit'}|null>(null);
 const city=destinationCity||exactDestinationCity(draft.destination)||choice;
 const places=destinationSavedPlaces(city,trip.saved);
 const budget=buildBudgetAllocation(draft);
 const scheduled=draft.days.flatMap((day,index)=>day.items.length?[{day,index}]:[]);
 const unplanned=draft.days.flatMap((day,index)=>day.items.length?[]:[index+1]);
 return <section aria-label="Review suggested stops" className="pip-draft-locations">
  {scheduled.length?<p className="ww-small">Check map locations, edit the activities or change their order. Only this draft changes.</p>:<p>No stops planned yet. You can add them after saving.</p>}
  <ScrollablePanel label="Draft days" initialItems={3} mobileOnly>{scheduled.map(({day,index:dayIndex},position)=><details key={day.id} data-scroll-item open={position===0?true:undefined}>
   <summary>Day {dayIndex+1} · {day.items.length} {day.items.length===1?'stop':'stops'}</summary>
   {draft.budget>0&&<BudgetDaySummary row={budget.days[dayIndex]} currency={draft.currency} quote={quote} showRange={false}/>}
   <ul>{day.items.map((stop,stopIndex)=><li key={stop.id}>
    <span>{[stop.time,stop.title].filter(Boolean).join(' · ')}</span>
    {stop.place?<small> · Location confirmed{unverifiedModelSuggestions?' · opening hours and access not verified':''}</small>:<><small> · Location unverified{unverifiedModelSuggestions?' · AI candidate, check opening hours and access':''}</small><button type="button" className="ww-secondary" aria-label={'Confirm map location for '+stop.title} onClick={()=>setEditing({day:day.id,stop:stop.id,mode:'location'})}>Find on map</button></>}
    {(unverifiedModelSuggestions||stop.estimate!==null||stop.priceEvidence)&&<small> · {stop.priceEvidence?.kind==='listed-free-admission'?'Free admission · '+stop.priceEvidence.source+' listing'+(stop.priceEvidence.recordedAt?' · selected '+stop.priceEvidence.recordedAt.slice(0,10):'')+'; confirm current admission and extras':stop.estimate===null?'Price unavailable':stop.estimate===0?'Price unknown; free status unverified':'Estimated cost '+(stop.optionalUnpaidEstimateCurrency??draft.currency)+' '+stop.estimate+' ('+(stop.priceEvidence?.source??'saved estimate; source not recorded')+(stop.priceEvidence?.recordedAt?' · entered '+stop.priceEvidence.recordedAt.slice(0,10):'')+'; not verified)'}</small>}
    {/(?:event|festival|concert|performance)/i.test(stop.category)&&!stop.eventListing&&<small> · Event suggestion; date and availability not verified.
     {city&&<Link to={publicDestinationLink('/events',{lat:city.lat,lng:city.lng,label:city.name})+'&date='+encodeURIComponent(tripDate(draft.startDate,dayIndex))}> Check Agenda listings</Link>}
    </small>}
    <details className="ww-trip-lookup"><summary aria-label={'Edit options for '+stop.title}>Edit options</summary>
     <div className="ww-trip-actions">
      <button type="button" className="ww-secondary" aria-label={'Edit '+stop.title} onClick={()=>setEditing({day:day.id,stop:stop.id,mode:'edit'})}>Edit stop</button>
      <button type="button" className="ww-secondary" aria-label={'Move earlier '+stop.title} disabled={stopIndex===0} onClick={()=>onChange({kind:'earlier',dayId:day.id,stopId:stop.id})}>Move earlier</button>
      <button type="button" className="ww-secondary" aria-label={'Move later '+stop.title} disabled={stopIndex===day.items.length-1} onClick={()=>onChange({kind:'later',dayId:day.id,stopId:stop.id})}>Move later</button>
      <button type="button" className="ww-secondary" aria-label={'Remove '+stop.title} onClick={()=>{if(window.confirm('Remove “'+stop.title+'” from this draft only?'))onChange({kind:'remove',dayId:day.id,stopId:stop.id});}}>Remove stop</button>
     </div>
    </details>
    {editing?.day===day.id&&editing.stop===stop.id&&<StopForm locationOnly={editing.mode==='location'} key={day.id+':'+stop.id+':'+editing.mode} stop={stop}
      places={places} currency={draft.currency} destination={draft.destination} city={city} showLookup={true}
      onExplore={()=>{}} onCity={setChoice} onCancel={()=>setEditing(null)} onSave={value=>{if(editing.mode==='location'){onConfirm(dayIndex,stopIndex,value);setEditing(null);}else if(onChange({kind:'edit',dayId:day.id,stopId:stop.id,fields:value}))setEditing(null);}}/>}
   </li>)}</ul>
   {draft.budget>0&&<BudgetDailyRange row={budget.days[dayIndex]} currency={draft.currency} quote={quote}/>}
  </details>)}</ScrollablePanel>
  {unplanned.length>0&&<details className="ww-pip-unplanned-days">
   <summary>{unplanned.length} {unplanned.length===1?'day':'days'} without stops</summary>
   <ul>{unplanned.map(day=><li key={day}>Day {day}{draft.budget>0&&<BudgetDaySummary row={budget.days[day-1]} currency={draft.currency} quote={quote} details={false}/>}</li>)}</ul>
  </details>}
 </section>;
}
