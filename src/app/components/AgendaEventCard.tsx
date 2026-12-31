import {useId,useState} from 'react';
import {FiInfo,FiMapPin,FiGlobe} from 'react-icons/fi';
import {eventSearchUrl} from '../../utils/eventCities.mjs';
import type {EventCity,EventListing} from '../../utils/eventCities.mjs';
import {eventDatesLabel,eventHoursForDate,eventItem,eventListedClock} from '../../utils/tripPlan.mjs';
import {safeLink} from '../../utils/mapData.mjs';
import {agendaEventCredits} from '../../utils/regionalEventCalendars';
import {SavePlace} from './TripContext';

export default function EventCard({event,city,date}: {event: EventListing; city: EventCity; date: string}){
 const detailsId=useId(),[detailsOpen,setDetailsOpen]=useState(false);
 const item=eventItem(event,city),detailsUrl=safeLink(event.url),regionalProvider=agendaEventCredits.some(source=>source.name===event.source&&source.useListingLink),
  publisher=safeLink(event.publisherWebsite),
  venueWebsite=regionalProvider?detailsUrl:safeLink(event.venueWebsite),website=venueWebsite||publisher,dates=eventDatesLabel(event);
 const visitHours=eventHoursForDate(event,date);
 const reviewedAustralian=event.source==='Reviewed Australian event listings';
 const websiteLabel=regionalProvider?'Organiser':!venueWebsite&&publisher?'Tourism office':'Website';
 const venue=event.venue||city.name;
 const address=event.address&&event.address!==event.venue&&!String(event.venue||'').includes(event.address)?event.address:'';
 const directions='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(
  Number.isFinite(event.latitude)&&Number.isFinite(event.longitude)?event.latitude+','+event.longitude:
   [event.venue||event.title,event.address,city.name].filter(Boolean).join(' '));
 return <article className="ww-event-card ww-agenda-card">
  <h3>{event.title}</h3>
  <div className="ww-agenda-meta">
   <div className="ww-agenda-place">
    <p className="ww-event-location"><FiMapPin aria-hidden="true"/><span>{venue}{address?' · '+address:''}</span></p>
    {item&&eventListedClock(item)&&<p className="ww-event-listed-dates"><strong>Listed time:</strong> {eventListedClock(item)} local {item.listedTime?.end?'':'(end not listed)'}</p>}
    {visitHours&&<p className="ww-event-listed-dates"><strong>Local visit hours:</strong> {visitHours.opens}–{visitHours.closes}</p>}
    {dates&&<p className="ww-event-listed-dates"><strong>Listed dates:</strong> {dates}</p>}
   </div>
   <div className="ww-event-tags"><span>{event.category||'Event'}</span>{event.cost==='paid'?<span className="ww-paid" aria-label="Paid admission">🎟 Paid{event.price?' · '+event.price:''}</span>:event.cost==='free'?<span>Free</span>:<span>Check admission</span>}</div>
  </div>
  {reviewedAustralian&&event.caution&&<p className="ww-small ww-event-caution">{event.caution}</p>}
  <div className="ww-event-actions ww-card-action-row" role="group" aria-label="Event actions">
   <button type="button" aria-label={'Details for '+event.title} aria-expanded={detailsOpen} aria-controls={detailsId}
    onClick={()=>setDetailsOpen(open=>!open)}><FiInfo aria-hidden="true"/><span>Details</span></button>
   {reviewedAustralian&&detailsUrl?<a href={detailsUrl} target="_blank" rel="noreferrer" aria-label="Open official event listing"><FiGlobe aria-hidden="true"/><span>Listing</span></a>:website?<a href={website} target="_blank" rel="noreferrer" aria-label={websiteLabel==='Website'?'Visit website':websiteLabel+' website'}><FiGlobe aria-hidden="true"/><span>{websiteLabel}</span></a>
    :<button type="button" aria-label="Website unavailable" title="No website listed" disabled><FiGlobe aria-hidden="true"/><span>Website</span></button>}
   <a href={directions} target="_blank" rel="noreferrer"><FiMapPin aria-hidden="true"/><span>Directions</span></a>
   <SavePlace item={item}/>
  </div>
  <div id={detailsId} className="ww-agenda-details" hidden={!detailsOpen}>
   {detailsOpen&&visitHours&&event.verifiedSchedule&&<p className="ww-small"><a href={event.verifiedSchedule.sourceUrl} target="_blank" rel="noreferrer">Verified opening hours</a> · checked {event.verifiedSchedule.checkedOn}</p>}
   {detailsOpen&&!reviewedAustralian&&event.caution&&<p className="ww-event-caution">{event.caution}</p>}
   {detailsOpen&&typeof event.source==='string'&&event.source.trim()&&<p className="ww-small">Listing source: {event.source}</p>}
   {detailsOpen&&<a className="ww-agenda-details-link" href={detailsUrl||eventSearchUrl(city,date,date)} target="_blank" rel="noreferrer" aria-label={detailsUrl?'View event details':'Search for event'}>{detailsUrl?'View the listing':'Look up this event'} <span aria-hidden="true">↗</span></a>}
  </div>
 </article>;
}
