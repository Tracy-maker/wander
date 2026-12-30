import type {KeyboardEvent,MouseEvent} from 'react';
import {FiArrowRight,FiEdit2,FiMapPin,FiMoreHorizontal,FiRepeat,FiTrash2} from 'react-icons/fi';
import type {EditableActivity,EditableDay} from '../../utils/pipItinerary.mjs';
import type {EventCity} from '../../utils/eventCities.mjs';
import type {TripLifecycle} from '../../utils/tripLifecycle.mjs';
import {eventDatesLabel} from '../../utils/tripPlan.mjs';
import {itineraryDisplayTitle} from '../../utils/itineraryDisplayTitle';
import {isPinOutsideTripCity} from '../../utils/itineraryDestination';

export function closeItineraryMenu(event: MouseEvent<HTMLButtonElement>){
 const menu=event.currentTarget.closest('details');
 if(menu){menu.open=false;menu.querySelector('summary')?.focus();}
}
function closeStopMenuOnEscape(event:KeyboardEvent<HTMLDetailsElement>){
 const menu=event.currentTarget;
 if(event.key!=='Escape'||!menu.open)return;
 event.preventDefault();
 event.stopPropagation();
 menu.open=false;
 menu.querySelector('summary')?.focus({preventScroll:true});
}
type StopEditor='confirmLocation'|'swapPlace'|'edit'|'moveStop'|'removeStop';
type StopRowProps={
 stop:EditableActivity;showOnMap:()=>void;visits:TripLifecycle['visits']|undefined;date:string;
 days:readonly EditableDay[];dayId:string;mapCity:EventCity|null;archived:boolean;preview:boolean;
 fixedEvent:boolean;canMove:boolean;onEdit:(kind:StopEditor,trigger?:HTMLElement)=>void;
};

/** Row presentation only: the itinerary workspace still owns every edit and map action. */
export default function ItineraryStopRow({stop,showOnMap,visits,date,days,dayId,mapCity,archived,preview,fixedEvent,canMove,onEdit}:StopRowProps){
 const display=itineraryDisplayTitle(stop.title);
 return <>
  <div className="ww-trip-stop-copy">
   <h3>{display.title}</h3>
   {display.needsReview&&<p className="ww-small">Place name needs review. {!archived&&!preview&&'Use Edit stop or Change place.'}</p>}
   <p>{[stop.time,stop.category].filter(Boolean).join(' · ')}</p>
    {stop.eventListing&&<p className="ww-small">Listed dates: {eventDatesLabel(stop.eventListing)}{stop.eventListing.url&&<> · <a href={stop.eventListing.url} target="_blank" rel="noopener noreferrer">{stop.eventListing.source||'Original listing'}</a></>}{!stop.eventListing.url&&stop.eventListing.source&&<> · {stop.eventListing.source}</>}</p>}
   {visits?.some(visit=>visit.id===stop.id)&&<p className="ww-small">Visited</p>}
   {visits?.some(visit=>visit.id!==stop.id&&visit.placeId&&visit.placeId===stop.place?.id&&visit.date<date)&&<p className="ww-small">Previously visited · revisit allowed</p>}
   {!archived&&stop.place&&days.some(day=>day.id!==dayId&&day.items.some(item=>item.place?.id===stop.place?.id))&&<p className="ww-small">Also planned on another day</p>}
   {(!stop.place||isPinOutsideTripCity(mapCity,stop.place))&&<p className="ww-itinerary-no-location">No confirmed map location</p>}
   <div className="ww-trip-stop-controls">
   {stop.place&&!isPinOutsideTripCity(mapCity,stop.place)?<button type="button" className="ww-trip-pin-link" aria-label={'Show on map: '+display.title} onClick={showOnMap}><FiMapPin aria-hidden="true"/> <span>Show on map</span></button>:!preview&&!archived&&
    <button type="button" className="ww-trip-pin-link" aria-label={'Confirm map location for '+display.title} onClick={()=>onEdit('confirmLocation')}>{stop.place?'Recheck map location':'Confirm map location'}</button>}
   {!preview&&!archived&&mapCity&&!fixedEvent&&!visits?.some(visit=>visit.id===stop.id)&&
    <button type="button" className="ww-trip-pin-link ww-trip-swap-link" aria-label={'Change place for '+display.title} onClick={event=>onEdit('swapPlace',event.currentTarget)}><FiRepeat aria-hidden="true"/> <span>Change place</span></button>}
   </div>
  </div>
  {!archived&&<details className="ww-trip-overflow ww-stop-options" onKeyDown={closeStopMenuOnEscape}>
   <summary aria-label={'Options for '+display.title} title="Stop options"><FiMoreHorizontal aria-hidden="true"/></summary>
   <div>
    <button type="button" onClick={event=>{closeItineraryMenu(event);onEdit('edit');}}><FiEdit2 aria-hidden="true"/> Edit stop</button>
    <button type="button" disabled={!canMove} onClick={event=>{closeItineraryMenu(event);onEdit('moveStop');}}><FiArrowRight aria-hidden="true"/> Move to another day</button>
    <button className="ww-stop-remove" type="button" onClick={event=>{closeItineraryMenu(event);onEdit('removeStop');}}><FiTrash2 aria-hidden="true"/> Remove stop</button>
   </div>
  </details>}
 </>;
}
