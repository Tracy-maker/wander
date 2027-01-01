import {useState,type KeyboardEvent,type MouseEvent} from 'react';
import {FiArrowRight,FiEdit2,FiInfo,FiMapPin,FiMoreHorizontal,FiRepeat,FiTrash2} from 'react-icons/fi';
import type {EditableActivity,EditableDay} from '../../utils/pipItinerary.mjs';
import type {EventCity} from '../../utils/eventCities.mjs';
import type {TripLifecycle} from '../../utils/tripLifecycle.mjs';
import {eventDatesLabel} from '../../utils/tripPlan.mjs';
import {itineraryDisplayTitle} from '../../utils/itineraryDisplayTitle';
import {isPinOutsideTripCity} from '../../utils/itineraryDestination';
import type {ItineraryPlacePhoto} from '../../utils/itineraryPlacePhotos';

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
 fixedEvent:boolean;canMove:boolean;editing:boolean;photo?:ItineraryPlacePhoto;onEdit:(kind:StopEditor,trigger?:HTMLElement)=>void;
};

/** Row presentation only: the itinerary workspace still owns every edit and map action. */
export default function ItineraryStopRow({stop,showOnMap,visits,date,days,dayId,mapCity,archived,preview,fixedEvent,canMove,editing,photo,onEdit}:StopRowProps){
 const display=itineraryDisplayTitle(stop.title);
 const [failedPhoto,setFailedPhoto]=useState('');
 const visiblePhoto=photo&&photo.url!==failedPhoto?photo:undefined;
 const pinned=!!stop.place&&!isPinOutsideTripCity(mapCity,stop.place);
 const canSwap=!preview&&!archived&&mapCity&&!fixedEvent&&!visits?.some(visit=>visit.id===stop.id);
 return <>
  <div className="ww-trip-stop-copy">
   <p className="ww-studio-stop-time"><strong>{stop.time||<span aria-label="Time not set">—</span>}</strong></p>
   <div className="ww-stop-detail"><h3 aria-label={display.title}>{pinned?<button className="ww-studio-stop-title" type="button" aria-label={'Show on map: '+display.title} onClick={showOnMap}>{display.title}</button>:display.title}</h3>
   <small className="ww-stop-category">{stop.category}</small></div>
   {display.needsReview&&<p className="ww-small">Place name needs review.</p>}
    {stop.eventListing&&<p className="ww-small">Listed dates: {eventDatesLabel(stop.eventListing)}{stop.eventListing.url&&<> · <a href={stop.eventListing.url} target="_blank" rel="noopener noreferrer">{stop.eventListing.source||'Original listing'}</a></>}{!stop.eventListing.url&&stop.eventListing.source&&<> · {stop.eventListing.source}</>}</p>}
   {visits?.some(visit=>visit.id===stop.id)&&<p className="ww-small">Visited</p>}
   {visits?.some(visit=>visit.id!==stop.id&&visit.placeId&&visit.placeId===stop.place?.id&&visit.date<date)&&<p className="ww-small">Previously visited · revisit allowed</p>}
   {!archived&&stop.place&&days.some(day=>day.id!==dayId&&day.items.some(item=>item.place?.id===stop.place?.id))&&<p className="ww-small">Also planned on another day</p>}
   {(!stop.place||isPinOutsideTripCity(mapCity,stop.place))&&<p className="ww-itinerary-no-location">{editing&&!archived&&!preview?<button type="button" className="ww-studio-stop-title" aria-label={'Confirm location for '+display.title} onClick={event=>onEdit('confirmLocation',event.currentTarget)}>Confirm map location</button>:"No confirmed map location"}</p>}

  </div>
  {(visiblePhoto||editing&&!archived)&&<div className="ww-stop-media">
  {visiblePhoto&&<details className="ww-trip-overflow ww-itinerary-photo" onKeyDown={closeStopMenuOnEscape}>
   <summary aria-label={'Photo information for '+display.title} title={visiblePhoto.author+' · '+visiblePhoto.license}>
    <img src={visiblePhoto.url} alt={stop.place?.name??display.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" width={112} height={72} onError={()=>setFailedPhoto(visiblePhoto.url)}/>
    <FiInfo aria-hidden="true"/>
   </summary>
   <div role="group" aria-label="Photo attribution" className="ww-small">
    <strong>{visiblePhoto.author}</strong>
    {visiblePhoto.licenseUrl?<a href={visiblePhoto.licenseUrl} target="_blank" rel="noreferrer">{visiblePhoto.license}</a>:<span>{visiblePhoto.license}</span>}
    <a href={visiblePhoto.source} target="_blank" rel="noreferrer">Original photo and attribution</a>
   </div>
  </details>}
  {editing&&!archived&&<details className="ww-trip-overflow ww-stop-options" onKeyDown={closeStopMenuOnEscape}>
   <summary aria-label={'Options for '+display.title} title="Stop options"><FiMoreHorizontal aria-hidden="true"/></summary>
   <div>
    {pinned&&<button type="button" onClick={event=>{closeItineraryMenu(event);showOnMap();}}><FiMapPin aria-hidden="true"/> Show on map</button>}
    {!pinned&&!preview&&<button type="button" aria-label={'Confirm map location for '+display.title} onClick={event=>{closeItineraryMenu(event);onEdit('confirmLocation');}}>{stop.place?'Recheck map location':'Confirm map location'}</button>}
    {canSwap&&<button type="button" aria-label={'Change place for '+display.title} onClick={event=>{closeItineraryMenu(event);onEdit('swapPlace');}}><FiRepeat aria-hidden="true"/> Change place</button>}
    <button type="button" onClick={event=>{closeItineraryMenu(event);onEdit('edit');}}><FiEdit2 aria-hidden="true"/> Edit stop</button>
    <button type="button" disabled={!canMove} onClick={event=>{closeItineraryMenu(event);onEdit('moveStop');}}><FiArrowRight aria-hidden="true"/> Move to another day</button>
    <button className="ww-stop-remove" type="button" onClick={event=>{closeItineraryMenu(event);onEdit('removeStop');}}><FiTrash2 aria-hidden="true"/> Remove stop</button>
   </div>
  </details>}
  </div>}
 </>;
}
