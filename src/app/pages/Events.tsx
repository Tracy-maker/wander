import {CitySearchInput,citySuggestionLabel} from '../components/CitySearchInput';
import {holidayLabel,publicHolidays} from '../../utils/publicHolidays';
import CompactPager,{pageWindow} from '../components/CompactPager';
import NearbyAgendaEvents from '../components/NearbyAgendaEvents';
import ServiceNotice from '../components/ServiceNotice';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {discoveryTripReturn} from '../../utils/discoveryTrip';
import {exactDestinationCity} from '../../utils/itineraryDestination';
import {distanceKm} from '../../utils/discovery.mjs';
import {publicAccommodationLink,publicExploreDestination} from '../../utils/pipDestination.mjs';
import {locationInputError} from '../../utils/locationValidation.mjs';
import React,{useCallback,useEffect,useId,useLayoutEffect,useMemo,useState,useRef} from 'react';
import {EVENT_STORAGE,countryCodeForName,fetchLocalEventCity,normalizeEventCity,searchEventCities,localDate,fetchEvents,eventSearchUrl,fetchCityAttractions,nearbyGuideAllowed} from '../../utils/eventCities.mjs';
import {FiInfo,FiMapPin,FiGlobe,FiChevronLeft,FiChevronRight} from 'react-icons/fi';
import {SavePlace} from '../components/TripContext';
import {NearbyCityGuide} from '../components/CityAttractionGuide';
import {eventDatesLabel,eventItem,eventOccursOn,monthCells,validDay,shiftMonth} from '../../utils/tripPlan.mjs';
import {coordinate,safeLink} from '../../utils/mapData.mjs';
import {curatedAttractions,mergeRecommendations} from '../../utils/curatedCityGuide.mjs';
import '../../wander.css';
import './events-calendar.css';
import {agendaEventCredits,linkedLocalCalendar,singaporeAgendaSources,kualaLumpurAgendaSources} from '../../utils/regionalEventCalendars';
import {agendaFeedForMonth,failAgendaFeed,normalizeAgendaFeed,startAgendaFeed} from '../../utils/agendaMonthFeed';
import type {AgendaMonthFeed} from '../../utils/agendaMonthFeed';
import type {AgendaLink} from '../../utils/regionalEventCalendars';
import type { FormEvent, Ref } from 'react';
import type { EventCity, EventListing, GuidePlace } from '../../utils/eventCities.mjs';
const countryNames=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
const chooseLocation='Search for a city or use your current location.';

const isSingaporeCity=(city: EventCity | null)=>city?.country==='SG'&&city.zone==='Asia/Singapore';
const isKualaLumpurCity=(city: EventCity | null)=>city?.country==='MY'&&city.zone==='Asia/Kuala_Lumpur'&&/^kuala lumpur(?:,|$)/i.test(city.name);
function AgendaDiscoveryLinks({city,links}: {city:EventCity;links:AgendaLink[]}){
 const name=city.name.split(',')[0];
 return <nav className="ww-agenda-discovery-links" aria-label={'More '+name+' events'}>
   <h4>Explore local calendars</h4>
   {links.map(source=><a key={source.url} href={source.url} target="_blank" rel="noreferrer">
    <span>{source.label}</span><span aria-hidden="true">↗</span>
   </a>)}
  </nav>;
}
function AgendaAttractions({city}: {city:EventCity}){
 const attractionsPageSize=nearbyGuideAllowed(city)?2:3;
 const [places,setPlaces]=useState<GuidePlace[]>(()=>curatedAttractions(city)),[page,setPage]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  let active=true;
  const timer=setTimeout(()=>controller.abort(),12000);
  fetchCityAttractions(city,controller.signal).then(data=>{
   if(!active||controller.signal.aborted)return;
   const local=data.filter(place=>{
    if(!place||typeof place.id!=='string'||!place.id.trim()||typeof place.name!=='string'||!place.name.trim())return false;
    const point=coordinate(place.latitude,place.longitude);
    return point&&distanceKm(city,point)<=25;
   });
   setPlaces(mergeRecommendations(curatedAttractions(city),local));
  }).catch(()=>{/* Official calendars still work without the optional sightseeing data. */})
    .finally(()=>clearTimeout(timer));
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[city]);
 if(!places.length)return null;
 const {start,end}=pageWindow(page,attractionsPageSize,places.length);
 return <section className="ww-agenda-attractions" aria-label="Other things to do">
  <h4>Other things to do</h4>
  <p className="ww-small">Nearby sights, not scheduled events. Check opening hours before visiting.</p>
  <ul>{places.slice(start,end).map(place=>{
   const point=coordinate(place.latitude,place.longitude);
   const destination=point?point.lat+','+point.lng:place.name+', '+city.name;
   const link=safeLink(place.officialWebsite||place.guideUrl||place.website);
   const kind=typeof place.kind==='string'&&place.kind.trim()?place.kind.replaceAll('_',' '):'Attraction';
   return <li key={place.id}><div>
    <h5>{place.name}</h5>
    <p className="ww-small">{kind}{typeof place.source==='string'&&place.source.trim()?' · '+place.source:''}</p>
   </div>
   <div className="ww-agenda-attraction-actions">
    {link&&<a href={link} target="_blank" rel="noreferrer" aria-label={'About '+place.name}>Info</a>}
    <a href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(destination)} target="_blank" rel="noreferrer" aria-label={'Directions to '+place.name}><FiMapPin aria-hidden="true"/> Directions</a>
   </div></li>;
  })}</ul>
  <CompactPager page={page} pageSize={attractionsPageSize} total={places.length} label="Attraction pages" previousLabel="Previous attractions" nextLabel="Next attractions" onPageChange={setPage}/>
 </section>;
}
function loadPrefs(){
 try{
  const p=JSON.parse(localStorage.getItem(EVENT_STORAGE)!);
  const primary=p?.manual?normalizeEventCity(p.primary):null;
  return {primary,manual:Boolean(primary)};
 }catch{return {primary:null,manual:false};}
}
function EventCard({event,city,date}: {event: EventListing; city: EventCity; date: string}){
 const detailsId=useId(),[detailsOpen,setDetailsOpen]=useState(false);
 const item=eventItem(event,city),detailsUrl=safeLink(event.url),regionalProvider=agendaEventCredits.some(source=>source.name===event.source&&source.useListingLink),
  website=regionalProvider?detailsUrl:safeLink(event.venueWebsite),dates=eventDatesLabel(event);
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
    {dates&&<p className="ww-event-listed-dates"><strong>Listed dates:</strong> {dates}</p>}
   </div>
   <div className="ww-event-tags"><span>{event.category||'Event'}</span>{event.cost==='paid'?<span className="ww-paid" aria-label="Paid admission">🎟 Paid{event.price?' · '+event.price:''}</span>:event.cost==='free'?<span>Free</span>:<span>Check admission</span>}</div>
  </div>
  <div className="ww-event-actions ww-card-action-row" role="group" aria-label="Event actions">
   <button type="button" aria-label={'Details for '+event.title} aria-expanded={detailsOpen} aria-controls={detailsId}
    onClick={()=>setDetailsOpen(open=>!open)}><FiInfo aria-hidden="true"/><span>Details</span></button>
   {website?<a href={website} target="_blank" rel="noreferrer" aria-label={regionalProvider?"Organiser website":"Visit website"}><FiGlobe aria-hidden="true"/><span>{regionalProvider?"Organiser":"Website"}</span></a>
    :<button type="button" aria-label="Website unavailable" title="No website listed" disabled><FiGlobe aria-hidden="true"/><span>Website</span></button>}
   <a href={directions} target="_blank" rel="noreferrer"><FiMapPin aria-hidden="true"/><span>Directions</span></a>
   <SavePlace item={item}/>
  </div>
  <div id={detailsId} className="ww-agenda-details" hidden={!detailsOpen}>
   {detailsOpen&&event.caution&&<p className="ww-event-caution">{event.caution}</p>}
   {detailsOpen&&typeof event.source==='string'&&event.source.trim()&&<p className="ww-small">Listing source: {event.source}</p>}
   {detailsOpen&&<a className="ww-agenda-details-link" href={detailsUrl||eventSearchUrl(city,date,date)} target="_blank" rel="noreferrer" aria-label={detailsUrl?'View event details':'Search for event'}>{detailsUrl?'View the listing':'Look up this event'} <span aria-hidden="true">↗</span></a>}
  </div>
 </article>;
}
function TravelCityCalendar({city,initialDate,headingRef}: {city: EventCity; initialDate?: string; headingRef: Ref<HTMLHeadingElement>}){
 const today=localDate(city.zone);
 const agendaId=useId(),agendaHeading=useRef<HTMLHeadingElement>(null);
 const location=useLocation(),navigate=useNavigate();
 const dateContext=JSON.stringify([city.name,city.country,city.zone]);
 const restored=location.state?.agendaStayDate;
 const resumeDate=restored?.context===dateContext&&validDay(restored?.day)?restored.day:undefined;
 const country=/^[A-Z]{2}$/.test(city.country)?countryNames.of(city.country):undefined;
 const stayLabel=country&&!city.name.toLowerCase().includes(country.toLowerCase())?city.name+', '+country:city.name;
 const stayLink=publicAccommodationLink({label:stayLabel,lat:city.lat,lng:city.lng});
 const [selected,setSelected]=useState(resumeDate||initialDate||today),[feed,setState]=useState<AgendaMonthFeed>({range:'',loading:true,events:[],error:false}),[retry,setRetry]=useState<{range:string;attempt:number}|null>(null),[page,setPage]=useState(0),[eventFilter,setEventFilter]=useState('all');
 const month=selected.slice(0,7),cells=monthCells(month),days=cells.filter((day): day is string => day !== null);
 const first=days[0],last=days.at(-1)!,pageSize=3;
 const monthHolidays=useMemo(()=>publicHolidays(city,first,last),[city,first,last]);
 const holidayYear=month.slice(0,4);
 const yearHasHolidayData=useMemo(()=>publicHolidays(city,holidayYear+'-01-01',holidayYear+'-12-31').length>0,[city,holidayYear]);
 const holidaysByDay=new Map<string,typeof monthHolidays>();
 for(const holiday of monthHolidays){
  const existing=holidaysByDay.get(holiday.day)??[];
  holidaysByDay.set(holiday.day,[...existing,holiday]);
 }
 const selectedHolidays=holidaysByDay.get(selected)??[];

 const state=agendaFeedForMonth(feed,first);
 useEffect(()=>{
  const controller=new AbortController();
  let active=true;
  const timer=setTimeout(()=>controller.abort('timeout'),25000);
  setState(old=>startAgendaFeed(old,first));
  fetchEvents(city,first,last,controller.signal,retry?.range===first).then(data=>{
   if(!active||controller.signal.aborted)return;
   setState(normalizeAgendaFeed(data,first,last));
  }).catch(()=>{
   if(!active||(controller.signal.aborted&&controller.signal.reason!=='timeout'))return;
   setState(old=>failAgendaFeed(old,first));
  }).finally(()=>clearTimeout(timer));
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[city,first,last,retry]);
 const onDay=(day: string)=>state.events.filter(e=>eventOccursOn(e,day));
 const daily=onDay(selected),filtered=daily.filter(e=>eventFilter==='all'||eventFilter===e.cost);
 const {start,end}=pageWindow(page,pageSize,filtered.length);
 const singleSource=state.coverage==='single-source';
 const singapore=isSingaporeCity(city),kualaLumpur=isKualaLumpurCity(city);
 const regional=singapore||kualaLumpur;
 const incomplete=Boolean(state.partial||state.stale||state.truncated||state.limitedScope||singleSource||regional);
 const emptyDay=!state.loading&&!state.error&&!daily.length;
 const regionalOnlyTicketFairy=regional&&state.sources?.length===1&&state.sources[0]==='Ticket Fairy';
 const isRome=city.country==='IT'&&city.zone==='Europe/Rome'&&/^(rome|roma)$/i.test(city.name.split(',')[0].trim());
 const isTokyo=city.name==='Tokyo'&&city.zone==='Asia/Tokyo';
 const guide=isRome?{label:'Official Rome events calendar',url:'https://turismoroma.it/it/romalive'}:
  isTokyo?{label:'Official Tokyo calendar',url:'https://www.gotokyo.org/en/calendar/index.html'}:
  {label:'Explore more '+city.name+' events',url:eventSearchUrl(city,first,last)};
 const timorIsland=(city.country==='ID'||city.country==='TL')&&/^timor(?:[,，]|$)/i.test(city.name.trim());
 const localCalendar=linkedLocalCalendar(city);
 const localCredits=agendaEventCredits.filter(credit=>state.events.some(event=>event.source===credit.name));
 const showLocalLinks=!state.loading&&(state.error||!daily.length||regional||state.limitedScope&&Boolean(localCalendar));
 const links=singapore?singaporeAgendaSources:kualaLumpur?kualaLumpurAgendaSources:localCalendar?[localCalendar]:[guide];
 const dayCountLabel=(count:number)=>state.loading?'listings loading':state.error?'listings unavailable':incomplete&&!count?'coverage incomplete':count+(incomplete?' known':' listed')+' events';
 const format=(day: string,options: Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('en-AU',{...options,timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
 const countryName=city.country?countryNames.of(city.country):undefined;
 const nameParts=city.name.split(/[,，]/u).map(part=>part.trim()).filter(Boolean);
 const hasCountry=nameParts.length>1&&countryCodeForName(nameParts.at(-1))===city.country;
 const calendarCity=countryName&&!hasCountry?city.name+', '+countryName:city.name;
 const calendarTitle=calendarCity+' · '+format(first,{month:'long',year:'numeric'});
 function choose(day: string){if(day.slice(0,7)!==month)setRetry(null);if(day!==selected)setEventFilter('all');setSelected(day);setPage(0);
  if(day!==selected)navigate({pathname:location.pathname,search:location.search,hash:location.hash},
   {replace:true,preventScrollReset:true,state:{...location.state,agendaStayDate:{context:dateContext,day}}});
 }
 function retryListings(){setRetry(previous=>({range:first,attempt:(previous?.attempt??0)+1}));}
 function jumpToAgenda(){
  agendaHeading.current?.focus({preventScroll:true});
  agendaHeading.current?.scrollIntoView({block:'start',behavior:'instant'});
 }
 function selectMonth(value: string){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)||!validDay(value+'-01'))return;choose(value===today.slice(0,7)?today:value+'-01');}
 return <section className="ww-panel ww-month-panel" aria-label="Travel city monthly events calendar">
  <div className="ww-month-layout">
   <div className="ww-calendar-flow">
   <div className="ww-month-left">
    <header className="ww-month-heading"><h2 ref={headingRef} tabIndex={-1} title={calendarTitle}>{calendarTitle}</h2></header>
    <div className="ww-month-picker">
    <div className="ww-calendar-controls">
     <div className="ww-event-month-jump">
      <button type="button" aria-label="Previous event month" disabled={month==='0001-01'} onClick={()=>selectMonth(shiftMonth(month,-1))}><FiChevronLeft aria-hidden="true"/></button>
      <label><span className="sr-only">Event month</span><input type="month" aria-label="Event month" value={month} min="0001-01" max="9999-12" onChange={e=>selectMonth(e.target.value)}/></label>
      <button type="button" aria-label="Next event month" disabled={month==='9999-12'} onClick={()=>selectMonth(shiftMonth(month,1))}><FiChevronRight aria-hidden="true"/></button>
     </div>
     <button className="ww-month-today" type="button" onClick={()=>choose(today)}>Back to today</button>
    </div>
    <div className="ww-month-grid" aria-label="Choose a date">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><small className="ww-month-weekday" key={d}>{d}</small>)}{cells.map((d,i)=>{
     if(!d)return <span key={'blank'+i}/>;
     const count=onDay(d).length,holidays=holidaysByDay.get(d)??[];
     const suffix=holidays.map(h=>holidayLabel[h.kind]+': '+h.name).join('; ');
     return <button className="ww-month-day" key={d} type="button" aria-label={d+' · '+dayCountLabel(count)+(suffix?' · '+suffix:'')} aria-pressed={selected===d} aria-current={d===today?'date':undefined} onClick={()=>choose(d)}>
      {holidays.length>0&&<span className="ww-holiday-dot" aria-hidden="true"/>}<span>{Number(d.slice(-2))}</span>{count>0&&<small>{count}<span className="sr-only"> events</span></small>}
     </button>;
    })}</div>
    <p className="ww-holiday-legend">
     {monthHolidays.length>0&&<span className="ww-holiday-dot" aria-hidden="true"/>}
     <span>{yearHasHolidayData?<>{monthHolidays.length>0&&<>Holidays &amp; observances. </>}Unmarked dates may still be holidays.</>:'Holiday dates are not verified for this location and year.'}</span>
    </p>
    <button type="button" className="ww-secondary ww-mobile-agenda-jump" aria-controls={agendaId} onClick={jumpToAgenda}>View selected day’s events <span aria-hidden="true">↓</span></button>
    </div>
    {(state.sources?.includes('Live Music Locator')||state.sources?.includes('Headliner'))&&<p className="ww-small ww-calendar-credits" aria-label="Event data sources">{state.sources?.includes('Live Music Locator')&&<span>Data courtesy of <a href="https://lml.live/" target="_blank" rel="noreferrer">Live Music Locator</a></span>}{state.sources?.includes('Live Music Locator')&&state.sources?.includes('Headliner')&&<span aria-hidden="true">·</span>}{state.sources?.includes('Headliner')&&<a href="https://headliner.guide/melbourne" target="_blank" rel="noreferrer">Events provided by Headliner.guide</a>}</p>}
    <p className="ww-month-note">{state.sources?.length?'Checked sources: '+state.sources.map(source=>source==='joino'?'Joino':source).join(', ')+'.':''} {state.retrievedAt&&Number.isFinite(Date.parse(state.retrievedAt))?<time dateTime={state.retrievedAt}>Listings checked {new Intl.DateTimeFormat('en-AU',{dateStyle:'medium',timeStyle:'short',timeZone:city.zone}).format(new Date(state.retrievedAt))} ({city.zone}). </time>:null}{state.loading?'Finding '+city.name+' events…':state.error?'Listings unavailable.':regionalOnlyTicketFairy&&!state.events.length?'Ticket Fairy had no listings this month. Other sources may have more.':singleSource&&!state.events.length?'No listings from the one connected source. This does not mean the city has no events.':incomplete&&!state.events.length?'Coverage incomplete. No listings were verified in this check.':state.events.length+(incomplete?' known':'')+(state.events.length===1?' listing':' listings')+' this month · Select a date to explore.'}{state.stale?' Showing previously checked events'+(state.staleSources?.length?' from '+state.staleSources.map(source=>source==='joino'?'Joino':source).join(', '):'')+' alongside any new results. Confirm details before you go.':state.partial?' Some sources or dates unavailable.':''}{state.truncated?' Results limited.':''}{state.limitedScope?' Local sources cover selected listings only.':''}{singleSource&&state.events.length?' Only one event source is connected for this search.':''}</p>
    {(state.partial||state.stale||singleSource&&!state.events.length)&&!state.loading&&!state.error&&<div className="ww-event-refresh">
     <button type="button" className="ww-secondary" disabled={state.refreshing} onClick={retryListings}>{state.refreshing?'Checking listings…':'Retry event listings'}</button>
     <p className="ww-small" role="status">{state.refreshing?'Keeping this month’s available listings while checking again.':state.retryFailed?'Couldn’t refresh. The last check is still shown.':''}</p>
    </div>}
    {!regional&&!showLocalLinks&&!(city.name==='Melbourne'&&city.zone==='Australia/Melbourne')&&<a className="ww-month-guide" href={(localCalendar||guide).url} target="_blank" rel="noreferrer">{(localCalendar||guide).label} <span aria-hidden="true">↗</span></a>}
   </div>
   <div className="ww-month-agenda" id={agendaId} aria-label="Selected day events">
    <div className="ww-month-agenda-heading"><div><h3 ref={agendaHeading} tabIndex={-1}>{selected===today?'Today':format(selected,{weekday:'long',day:'numeric',month:'long'})}</h3>{selected===today&&<p className="ww-agenda-date">{format(selected,{weekday:'long',day:'numeric',month:'long'})}</p>}<p className="ww-small" aria-live="polite">{state.loading||state.error||!daily.length?null:eventFilter==='all'?`${daily.length}${incomplete?' known':''} ${daily.length===1?'event':'events'}`:`Showing ${filtered.length} of ${daily.length}${incomplete?' known':''} ${daily.length===1?'event':'events'}`}</p></div>{daily.length>0&&<label className="ww-month-admission"><span className="sr-only">Filter events</span><select aria-label="Filter events" value={eventFilter} onChange={e=>{setEventFilter(e.target.value);setPage(0);}}><option value="all">All events</option><option value="free">Free</option><option value="paid">Paid</option><option value="unknown">Check admission</option></select></label>}</div>
    {selectedHolidays.length>0&&<section className="ww-holiday-info" aria-label="Holiday information">
     {selectedHolidays.map(holiday=><article key={holiday.name}>
      <p className="ww-holiday-kind"><span className="ww-holiday-dot" aria-hidden="true"/> {holidayLabel[holiday.kind]} · {holiday.scope}</p>
      <h4>{holiday.name}</h4>
      <p className="ww-small">{holiday.detail} <a href={holiday.source} target="_blank" rel="noreferrer" aria-label={'Official source for '+holiday.name}>Official source <span aria-hidden="true">↗</span></a></p>
     </article>)}
     <p className="ww-small">Check local opening hours before visiting.</p>
    </section>}
    {state.loading?<ServiceNotice kind="loading" title={'Loading '+city.name+' events…'}/>:state.error?<ServiceNotice kind="unavailable" title={city.name+" event listings are unavailable."} message="We couldn’t check the event sources." retryLabel="Retry" onRetry={retryListings}/>:filtered.length?<><p className="ww-agenda-instructions">Save keeps an event in Favorites. To schedule it, choose a listed day in My Trip.</p><ul className="ww-month-agenda-list">{filtered.slice(start,end).map(event=><li key={JSON.stringify([event.id,event.start,event.end])}><EventCard key={selected} event={event} city={city} date={selected}/></li>)}</ul><CompactPager page={page} pageSize={pageSize} total={filtered.length} label="Daily event pages" previousLabel="Previous daily events" nextLabel="Next daily events" onPageChange={setPage}/></>:emptyDay?<ServiceNotice kind="empty" compact title={'No verified listings for '+(selected===today?'today':'this date')+'.'} message={timorIsland?'Timor is an island. Search Kupang for Indonesian West Timor, or Dili for Timor-Leste.':'Other sources may have more events.'}/>:
     <ServiceNotice kind="empty" compact title="No listings match these filters." message="Choose another filter or date."/>}
    {!state.loading&&(state.error||emptyDay)&&nearbyGuideAllowed(city)&&<NearbyAgendaEvents key={selected} city={city} day={selected}/>}
    {emptyDay&&<AgendaAttractions city={city}/>}
    {(showLocalLinks||localCredits.length>0)&&<div className="ww-agenda-resources">
     {showLocalLinks&&<AgendaDiscoveryLinks city={city} links={links}/>}
     {localCredits.length>0&&<div className="ww-agenda-source-notes" aria-label="Local listing credits">
      <strong>Listing sources</strong>
      {localCredits.map(credit=><p key={credit.name} className="ww-small ww-agenda-local-attribution"><a href={credit.source} target="_blank" rel="noreferrer">{credit.name}</a>{credit.license&&<> <span aria-hidden="true">·</span> <a href={credit.license} target="_blank" rel="noreferrer">CC BY 4.0</a></>}</p>)}
     </div>}
    </div>}
   </div>
   </div>
   {stayLink&&<p className="ww-small"><Link to={stayLink}>Find a stay near {city.name}</Link></p>}
   <NearbyCityGuide primary={city}/>
  </div>
 </section>;
}
export default function Events(){
 const linkedSearch=useLocation().search;
 const linkedParams=new URLSearchParams(linkedSearch);
 const linked=publicExploreDestination(linkedParams),requestedDate=linkedParams.get('date'),tripReturn=linked&&discoveryTripReturn(linkedParams);
 const [prefs,setPrefs]=useState(loadPrefs),[query,setQuery]=useState(''),[choices,setChoices]=useState<EventCity[]>([]),[searching,setSearching]=useState(false),[status,setStatus]=useState(''),[locating,setLocating]=useState(false);
 const cityChoiceId=useId(),calendarHeading=useRef<HTMLHeadingElement>(null);
 const afterChoice=useRef(false);
 const [visit,setVisit]=useState<{search:string;city:EventCity|null}|null>(null);
 const activeTripCity=visit?.search===linkedSearch?visit.city:null;
 const shownCity=activeTripCity||(linked&&visit?.search!==linkedSearch?null:prefs.primary);
 const lifecycle=useRef<{geo: number; search: AbortController | null; location: AbortController | null; active: boolean}>({geo:0,search:null,location:null,active:true}).current;
 const autoLocate=useRef(!prefs.manual).current;
 const cancelLocation=useCallback(()=>{
  lifecycle.geo++;lifecycle.location?.abort();lifecycle.location=null;
 },[lifecycle]);
 const cancelSearch=useCallback(()=>{
  lifecycle.search?.abort();lifecycle.search=null;setSearching(false);setChoices([]);
 },[lifecycle]);
 const setPrimary=useCallback((c: EventCity,manual=true)=>{setPrefs(p=>({...p,primary:c,manual}));},[]);
 const locate=useCallback(()=>{
  setVisit({search:linkedSearch,city:null});
  cancelLocation();
  const id=lifecycle.geo,isCurrent=()=>lifecycle.active&&id===lifecycle.geo;
  cancelSearch();
  const unavailable=()=>{if(isCurrent()){setLocating(false);setStatus('Couldn’t find your location. Search for a city instead.');}};
  if(!navigator.geolocation?.getCurrentPosition){unavailable();return;}
  setLocating(true);setStatus('Finding events near you…');
  navigator.geolocation.getCurrentPosition(async p=>{
   if(!isCurrent())return;
   const request=new AbortController();lifecycle.location=request;
   const timer=setTimeout(()=>request.abort(),8500);
   try{
    const city=await fetchLocalEventCity(p.coords,request.signal);
    if(!isCurrent())return;
    if(city&&!request.signal.aborted){setPrimary(city,false);setStatus('Showing events near '+city.name+'.');}
    else unavailable();
   }catch{unavailable();}
   finally{
    clearTimeout(timer);
    if(lifecycle.location===request)lifecycle.location=null;
    if(isCurrent())setLocating(false);
   }
  },unavailable,{enableHighAccuracy:false,timeout:10000,maximumAge:60000});
 },[cancelLocation,cancelSearch,lifecycle,setPrimary,linkedSearch]);
 useEffect(()=>{
  lifecycle.active=true;
  const linked=publicExploreDestination(new URLSearchParams(linkedSearch));
  let timer: ReturnType<typeof setTimeout> | undefined;
  if(linked){
   cancelLocation();
   const exact=exactDestinationCity(linked.label);
   if(exact&&distanceKm(exact,linked)<=25){setVisit({search:linkedSearch,city:exact});setLocating(false);setStatus('');return;}

   const request=new AbortController();lifecycle.location=request;
   timer=setTimeout(()=>request.abort(),8500);
   setLocating(true);setStatus('Finding events for '+linked.label+'…');
   fetchLocalEventCity({latitude:linked.lat,longitude:linked.lng},request.signal).then(city=>{
    if(!lifecycle.active||lifecycle.location!==request||request.signal.aborted)return;
    if(city&&distanceKm(city,linked)<=100){setVisit({search:linkedSearch,city:{...city,...linked,name:linked.label}});setStatus('');}
    else setStatus('Couldn’t look up that location. Search for the city here.');
   }).catch(()=>{
    if(lifecycle.active&&lifecycle.location===request)setStatus('Couldn’t look up that location. Search for the city here.');
   }).finally(()=>{clearTimeout(timer);if(lifecycle.location===request){lifecycle.location=null;setLocating(false);}});
  }else if(autoLocate)locate();
  return()=>{clearTimeout(timer);lifecycle.active=false;cancelLocation();lifecycle.search?.abort();};
 },[autoLocate,cancelLocation,lifecycle,linkedSearch,locate,setPrimary]);
 useEffect(()=>{
  try{
   // Retire the old shortcut without reading it into active state or erasing
   // an existing device's stored preferences.
   let stored={};
   try{const old=JSON.parse(localStorage.getItem(EVENT_STORAGE)||'null');if(old&&typeof old==='object'&&!Array.isArray(old))stored=old;}catch{}
   localStorage.setItem(EVENT_STORAGE,JSON.stringify({...stored,...prefs,primary:prefs.manual?prefs.primary:null}));
  }catch{}
 },[prefs]);
 useLayoutEffect(()=>{
  if(afterChoice.current)calendarHeading.current?.focus();
  afterChoice.current=false;
 });
 function editQuery(value: string){
  // A result is only actionable while it belongs to the current field value.
  cancelSearch();setQuery(value);setStatus('');
 }
 async function search(e: FormEvent<HTMLFormElement>){
  e.preventDefault();cancelSearch();
  const invalid=locationInputError(query);
  if(invalid){setStatus(invalid);return;}
  cancelLocation();setLocating(false);
  const request=new AbortController();lifecycle.search=request;setSearching(true);setStatus('');
  const isCurrent=()=>lifecycle.active&&lifecycle.search===request;
  const timer=setTimeout(()=>request.abort('timeout'),12000);
  try{
   const found=await searchEventCities(query,request.signal);
   if(isCurrent()&&!request.signal.aborted){setChoices(found);if(!found.length)setStatus('No matching city found. Try a different name.');}
  }catch{
   if(isCurrent()&&(!request.signal.aborted||request.signal.reason==='timeout'))setStatus('We couldn’t find that city right now. Try again.');
  }finally{
   clearTimeout(timer);
   if(isCurrent()){lifecycle.search=null;setSearching(false);}
  }
 }
 function choose(city:EventCity){
  afterChoice.current=true;
  setVisit({search:linkedSearch,city:null});cancelLocation();setLocating(false);setPrimary(city);
  setStatus('Showing events for '+city.name+'.');
  cancelSearch();setQuery('');
 }
 const searchFailed=/^(Enter|No |We couldn|City search)/.test(status);
 return <main className="ww-page ww-events"><div className="ww-shell">
  <header className="ww-heading"><div><span className="ww-kicker">YOUR TRAVEL CALENDAR</span><h1>Make a day of it.</h1><p>Find local events and check public holidays at your destination.</p></div></header>
  <section className="ww-panel ww-search">
   <form noValidate onSubmit={search}>
    <CitySearchInput onCityPick={choose} hideSuggestions={searching||choices.length>0} aria-label="Find event city" value={query} onChange={e=>editQuery(e.target.value)} aria-invalid={searchFailed} aria-describedby={status?'location-search-status':undefined} placeholder="Search city or country" required maxLength={100}/>
    <button disabled={searching}>{searching?'Searching…':'Find city'}</button>
    <button type="button" className="ww-secondary" onClick={locate} disabled={locating}>◎ {locating?'Finding location…':'Current location'}</button>
   </form>
   {status&&<p id="location-search-status" role={searchFailed?"alert":"status"}>{status}</p>}
   {choices.length>0&&<div className={choices.length>4?'ww-events-city-options ww-events-city-options-scroll':'ww-events-city-options'} aria-label="Matching cities" role="region" tabIndex={choices.length>4?0:undefined}>{choices.map((city,index)=>{
    const descriptionId=cityChoiceId+'-'+index;
    return <div className="ww-city-result" key={city.name+city.zone}>
     <div id={descriptionId}><b>{citySuggestionLabel(city)}</b><small>{city.zone}</small></div>
     <button type="button" aria-describedby={descriptionId} onClick={()=>choose(city)}>Set travel city</button>
    </div>;
   })}</div>}
   {!prefs.primary&&!status&&!choices.length&&!searching&&<p>{chooseLocation}</p>}
  </section>
  {tripReturn&&<p className="ww-small"><Link to={tripReturn}>Back to this trip day</Link></p>}
  {shownCity&&<TravelCityCalendar key={JSON.stringify([shownCity.name,shownCity.zone,shownCity.country,shownCity.lat,shownCity.lng,activeTripCity?linkedSearch:''])} city={shownCity} initialDate={activeTripCity&&validDay(requestedDate)?requestedDate:undefined} headingRef={calendarHeading}/>}
  <p className="ww-small mt-4">Event dates and prices can change. Check the organizer’s website before heading out.</p>
 </div></main>;
}

