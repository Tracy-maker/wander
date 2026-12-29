import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import type {Holiday} from '../../utils/holidays/types';
import {CitySearchInput,citySuggestionLabel} from '../components/CitySearchInput';
import {withCitySearchDeadline} from '../../utils/citySearchFlow';
import {holidayLabel,publicHolidays} from '../../utils/publicHolidays';
import ScrollablePanel from '../components/ScrollablePanel';
import NearbyAgendaEvents from '../components/NearbyAgendaEvents';
import ServiceNotice from '../components/ServiceNotice';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {discoveryTripReturn} from '../../utils/discoveryTrip';
import {exactDestinationCity} from '../../utils/itineraryDestination';
import {distanceKm} from '../../utils/discovery.mjs';
import {publicAccommodationLink,publicExploreDestination} from '../../utils/pipDestination.mjs';
import {locationInputError} from '../../utils/locationValidation.mjs';
import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useState,useRef} from 'react';
import {EVENT_STORAGE,countryCodeForName,fetchLocalEventCity,normalizeEventCity,searchEventCities,localDate,fetchEvents,eventSearchUrl,fetchCityAttractions,nearbyGuideAllowed} from '../../utils/eventCities.mjs';
import {FiMapPin,FiChevronLeft,FiChevronRight,FiMessageCircle,FiSearch,FiNavigation} from 'react-icons/fi';
import EventCard from '../components/AgendaEventCard';
import {NearbyCityGuide} from '../components/CityAttractionGuide';
import {eventOccursOn,monthCells,validDay,shiftMonth} from '../../utils/tripPlan.mjs';
import {coordinate,safeLink} from '../../utils/mapData.mjs';
import {curatedAttractions,mergeRecommendations} from '../../utils/curatedCityGuide.mjs';
import '../../wander.css';
import './events-calendar.css';
import {agendaEventCredits,linkedLocalCalendar,singaporeAgendaSources,kualaLumpurAgendaSources} from '../../utils/regionalEventCalendars';
import {agendaFeedForMonth,agendaListingKey,failAgendaFeed,listingFailure,normalizeAgendaFeed,startAgendaFeed} from '../../utils/agendaMonthFeed';
import type {AgendaMonthFeed} from '../../utils/agendaMonthFeed';
import type {AgendaLink} from '../../utils/regionalEventCalendars';
import type { FormEvent, Ref } from 'react';
import type { EventCity, GuidePlace } from '../../utils/eventCities.mjs';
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
 const [places,setPlaces]=useState<GuidePlace[]>(()=>curatedAttractions(city));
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
 return <section className="ww-agenda-attractions" aria-label="Other things to do">
  <h4>Other things to do</h4>
  <p className="ww-small">Nearby sights, not scheduled events. Check opening hours before visiting.</p>
  <ul>{places.map(place=>{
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
 </section>;
}
function loadPrefs(){
 const localStorage=workspaceLocalStorage();
 try{
  const p=JSON.parse(localStorage.getItem(EVENT_STORAGE)!);
  const primary=p?.manual?normalizeEventCity(p.primary):null;
  return {primary,manual:Boolean(primary)};
 }catch{return {primary:null,manual:false};}
}
function TravelCityCalendar({city,initialDate,headingRef}: {city: EventCity; initialDate?: string; headingRef: Ref<HTMLHeadingElement>}){
 const [today,setToday]=useState(()=>localDate(city.zone));
 // Destination-midnight is a source validity boundary, even when this month
 // remains open. A suspended tab also rechecks the day on return.
 useEffect(()=>{
  const updateDay=()=>setToday(localDate(city.zone));
  const timer=window.setInterval(updateDay,30000);
  window.addEventListener('focus',updateDay);
  document.addEventListener('visibilitychange',updateDay);
  return()=>{window.clearInterval(timer);window.removeEventListener('focus',updateDay);document.removeEventListener('visibilitychange',updateDay);};
 },[city.zone]);
 const agendaId=useId(),agendaHeading=useRef<HTMLHeadingElement>(null);
 const location=useLocation(),navigate=useNavigate();
 const dateContext=JSON.stringify([city.name,city.country,city.zone]);
 const restored=location.state?.agendaStayDate;
 const resumeDate=restored?.context===dateContext&&validDay(restored?.day)?restored.day:undefined;
 const country=/^[A-Z]{2}$/.test(city.country)?countryNames.of(city.country):undefined;
 const stayLabel=country&&!city.name.toLowerCase().includes(country.toLowerCase())?city.name+', '+country:city.name;
 const stayLink=publicAccommodationLink({label:stayLabel,lat:city.lat,lng:city.lng});
 const [selected,setSelected]=useState(resumeDate||initialDate||today),[feed,setState]=useState<AgendaMonthFeed>({range:'',loading:true,events:[],error:false}),[retry,setRetry]=useState<{range:string;attempt:number}|null>(null),[eventFilter,setEventFilter]=useState(resumeDate&&['all','free','paid','unknown'].includes(location.state?.agendaStayFilter)?String(location.state.agendaStayFilter):'all');
 const [categoryFilter,setCategoryFilter]=useState(resumeDate&&typeof location.state?.agendaStayCategory==='string'&&location.state.agendaStayCategory.length<=240?location.state.agendaStayCategory:'');
 const month=selected.slice(0,7),cells=monthCells(month),days=cells.filter((day): day is string => day !== null);
 const first=days[0],last=days.at(-1)!;
 const monthHolidays=useMemo(()=>publicHolidays(city,first,last),[city,first,last]);
 const holidayYear=month.slice(0,4);
 const yearHasHolidayData=useMemo(()=>publicHolidays(city,holidayYear+'-01-01',holidayYear+'-12-31').length>0,[city,holidayYear]);
 const [ruleAvailability,setRuleAvailability]=useState<{year:string;rows:Holiday[]}>();
 useEffect(()=>{
  if(yearHasHolidayData)return;
  let current=true;
  // Reviewed destinations never download the offline rule catalogue.
  import('../../utils/agendaHolidayEstimates').then(({agendaHolidayEstimates})=>{
   if(current)setRuleAvailability({year:holidayYear,rows:agendaHolidayEstimates(city,holidayYear+'-01-01',holidayYear+'-12-31')});
  }).catch(()=>{if(current)setRuleAvailability({year:holidayYear,rows:[]});});
  return()=>{current=false;};
 },[city,holidayYear,yearHasHolidayData]);
 const monthEstimates=!yearHasHolidayData&&ruleAvailability&&ruleAvailability.year===holidayYear
  ?ruleAvailability.rows.filter(row=>row.day>=first&&row.day<=last):[];
 const holidaysByDay=new Map<string,typeof monthHolidays>();
 for(const holiday of [...monthHolidays,...monthEstimates]){
  const existing=holidaysByDay.get(holiday.day)??[];
  holidaysByDay.set(holiday.day,[...existing,holiday]);
 }
 const selectedHolidays=holidaysByDay.get(selected)??[];

 const sourceScope=first+':'+today;
 // Keep retry evidence only within the same month AND source validity day.
 const state=agendaFeedForMonth(feed,sourceScope);
 useEffect(()=>{
  const controller=new AbortController();
  let active=true;
  const timer=setTimeout(()=>controller.abort('timeout'),25000);
  setState(old=>startAgendaFeed(old,sourceScope));
  fetchEvents(city,first,last,controller.signal,retry?.range===first).then(data=>{
   if(!active||controller.signal.aborted)return;
   setState({...normalizeAgendaFeed(data,first,last),range:sourceScope});
  }).catch(error=>{
   if(!active||(controller.signal.aborted&&controller.signal.reason!=='timeout'))return;
   setState(old=>failAgendaFeed(old,sourceScope,listingFailure(error,controller.signal)));
  }).finally(()=>clearTimeout(timer));
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[city,first,last,retry,sourceScope]);
 const onDay=(day: string)=>state.events.filter(e=>eventOccursOn(e,day));
 const daily=onDay(selected),categoryOf=(event:typeof daily[number])=>typeof event.category==='string'&&event.category.trim()?event.category.trim():'Event';
 const categories=[...new Set(daily.map(categoryOf))].sort((a,b)=>a.localeCompare(b));
 const activeCategory=categories.includes(categoryFilter)?categoryFilter:'';
 // Preserve a reader's category across dates or a stored stay-return until a
 // successful check proves it is absent. Loading/outage is not that proof.
 useEffect(()=>{
  if(!state.loading&&!state.error&&categoryFilter&&!activeCategory)setCategoryFilter('');
 },[state.loading,state.error,categoryFilter,activeCategory]);
 const filtered=daily.filter(e=>(eventFilter==='all'||eventFilter===e.cost)&&(!activeCategory||categoryOf(e)===activeCategory));
 const dateReferences=state.events.filter(e=>e.scheduleUnverified===true&&e.start<=selected&&(e.end??e.start)>=selected&&safeLink(e.url)).slice(0,6);
 const singleSource=state.coverage==='single-source';
 const singapore=isSingaporeCity(city),kualaLumpur=isKualaLumpurCity(city);
 const regional=singapore||kualaLumpur;
 const incomplete=Boolean(state.partial||state.stale||state.truncated||state.limitedScope||singleSource||regional);
 const emptyDay=!state.loading&&!state.error&&!daily.length;
 const regionalOnlyTicketFairy=regional&&state.sources?.length===1&&state.sources[0]==='Ticket Fairy';
 const guide={label:'Search for local events in '+city.name,url:eventSearchUrl(city,first,last)};
 const timorIsland=(city.country==='ID'||city.country==='TL')&&/^timor(?:[,，]|$)/i.test(city.name.trim());
 const localCalendar=linkedLocalCalendar(city);
 const hasVisitorCalendar=Boolean(localCalendar||regional);
 const emptyMessage=state.quotaLimited?'An event source has reached its free allowance. '+(hasVisitorCalendar?'Check the official local calendar or try again after it resets.':'Try again after it resets.'):timorIsland?'Timor is an island. Search Kupang for Indonesian West Timor, or Dili for Timor-Leste.':state.timedOut?'Some event sources timed out. No listings could be verified in this check.':state.sourceThrottled?'Some event sources are temporarily limiting requests. No listings could be verified in this check.':state.sourceUnavailable?'Some event sources are temporarily unavailable. No listings could be verified in this check.':incomplete?(hasVisitorCalendar?'Local event coverage is limited. Explore the official local event calendar for more activities.':'Local event coverage is limited. Other sources may have more events.'):'No records were returned by the connected sources for this date. Other events may exist.';
 const failureTitle=state.failure==='timeout'?'Event listings timed out.':state.failure==='source-throttled'?'Event sources are temporarily limiting requests.':state.failure==='throttled'?'Too many event checks just now.':city.name+" event listings are unavailable.";
 const failureMessage=state.failure==='timeout'?'The event sources did not respond in time. Try again shortly.':(state.failure==='throttled'||state.failure==='source-throttled')?'Wait a little before trying again.':'We couldn’t check the event sources.';
 const localCredits=agendaEventCredits.filter(credit=>state.events.some(event=>event.source===credit.name));
 const showLocalLinks=!state.loading&&(state.error||!daily.length||state.quotaLimited||regional||incomplete&&hasVisitorCalendar);
 const links=singapore?singaporeAgendaSources:kualaLumpur?kualaLumpurAgendaSources:localCalendar?[localCalendar]:[guide];
 const dayCountLabel=(count:number)=>state.loading?'listings loading':state.error?(state.failure==='timeout'?'listings timed out':state.failure==='source-throttled'||state.failure==='throttled'?'listings temporarily limited':'listings unavailable'):state.quotaLimited&&!count?'event source allowance reached':incomplete&&!count?'coverage incomplete':count+(incomplete?' known':' listed')+' events';
 const format=(day: string,options: Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('en-AU',{...options,timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
 const countryName=city.country?countryNames.of(city.country):undefined;
 const nameParts=city.name.split(/[,，]/u).map(part=>part.trim()).filter(Boolean);
 const hasCountry=nameParts.length>1&&countryCodeForName(nameParts.at(-1))===city.country;
 const calendarCity=countryName&&!hasCountry?city.name+', '+countryName:city.name;
 const calendarTitle=calendarCity+' · '+format(first,{month:'long',year:'numeric'});
 function choose(day: string){if(day.slice(0,7)!==month)setRetry(null);if(day!==selected)setEventFilter('all');setSelected(day);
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
      {holidays.length>0&&<span className={holidays.every(h=>h.kind==='rule-estimate')?"ww-holiday-dot ww-holiday-estimate-dot":"ww-holiday-dot"} aria-hidden="true"/>}<span>{Number(d.slice(-2))}</span>{count>0&&<small>{count}<span className="sr-only"> events</span></small>}
     </button>;
    })}</div>
    <p className="ww-holiday-legend">
     {(monthHolidays.length>0||monthEstimates.length>0)&&<span className={monthEstimates.length?'ww-holiday-dot ww-holiday-estimate-dot':'ww-holiday-dot'} aria-hidden="true"/>}
     <span>{yearHasHolidayData?<>{monthHolidays.length>0&&<>Holidays &amp; observances. </>}Unmarked dates may still be holidays.</>:monthEstimates.length?'Rule-based holiday estimates. Check official local dates before travel.':'Holiday dates are not verified for this location and year.'}</span>
    </p>
    <button type="button" className="ww-secondary ww-mobile-agenda-jump" aria-controls={agendaId} onClick={jumpToAgenda}>View selected day’s events <span aria-hidden="true">↓</span></button>
    </div>
   </div>
   <div className="ww-month-agenda-slot"><section className="ww-month-agenda" id={agendaId} aria-label="Selected day events">
    <div className="ww-month-agenda-heading"><div className="ww-agenda-daybook"><span className="ww-agenda-day-number" aria-hidden="true">{Number(selected.slice(-2))}</span><div><span className="ww-kicker">{format(selected,{weekday:'long'})}</span><h3 ref={agendaHeading} tabIndex={-1} aria-label={selected===today?'Today':format(selected,{weekday:'long',day:'numeric',month:'long'})}>{format(selected,{month:'long'})}</h3><p className="ww-agenda-date">{calendarCity} · local date{selected===today?<><span className="sr-only"> · {format(selected,{weekday:'long',day:'numeric',month:'long'})}</span> · Today</>:null}</p></div></div><div className="ww-agenda-list-heading"><div><strong>What’s happening {selected===today?'today':'that day'}</strong><p className="ww-small" aria-live="polite">{state.loading||state.error||!daily.length?null:eventFilter==='all'&&!activeCategory?`${daily.length}${incomplete?' known':''} ${daily.length===1?'event':'events'}`:`Showing ${filtered.length} of ${daily.length}${incomplete?' known':''} ${daily.length===1?'event':'events'}`}</p></div>{daily.length>0&&<><label className="ww-month-admission"><span className="sr-only">Filter events</span><select aria-label="Filter events" value={eventFilter} onChange={e=>setEventFilter(e.target.value)}><option value="all">All events</option><option value="free">Free</option><option value="paid">Paid</option><option value="unknown">Check admission</option></select></label>{categories.length>1&&<label className="ww-month-admission"><span className="sr-only">Daily event category</span><select aria-label="Daily event category" value={activeCategory} onChange={e=>setCategoryFilter(e.target.value)}><option value="">All categories</option>{categories.map(category=><option key={category} value={category}>{category}</option>)}</select></label>}</>}</div></div>
    <ScrollablePanel label="Calendar day listings" initialItems={3} compactOnMobile resetKey={selected+':'+eventFilter+':'+activeCategory}>
    {selectedHolidays.length>0&&<section className="ww-holiday-info" aria-label="Holiday information">
     {selectedHolidays.map(holiday=><article key={holiday.name} data-scroll-item>
      <p className="ww-holiday-kind"><span className="ww-holiday-dot" aria-hidden="true"/> {holidayLabel[holiday.kind]} · {holiday.scope}</p>
      <h4>{holiday.name}</h4>
      <p className="ww-small">{holiday.detail} <a href={holiday.source} target="_blank" rel="noreferrer" aria-label={(holiday.kind==='rule-estimate'?'Rule source for ':'Official source for ')+holiday.name}>{holiday.kind==='rule-estimate'?'Rule source':'Official source'} <span aria-hidden="true">↗</span></a></p>
     </article>)}
     <p className="ww-small">Check local opening hours before visiting.</p>
    </section>}
    {state.loading?<ServiceNotice kind="loading" title={'Loading '+city.name+' events…'}/>:state.error?<ServiceNotice kind="unavailable" title={failureTitle} message={failureMessage} retryLabel="Retry" onRetry={retryListings}/>:filtered.length?<ul className="ww-month-agenda-list">{filtered.map(event=><li data-scroll-item key={agendaListingKey(event)}><EventCard key={selected} event={event} city={city} date={selected}/></li>)}</ul>:emptyDay?<ServiceNotice kind="empty" compact title={'No verified listings for '+(selected===today?'today':'this date')+'.'} message={emptyMessage}/>:
     <ServiceNotice kind="empty" compact title="No listings match these filters." message="Choose another filter or date."/>}
    {!state.loading&&!state.error&&dateReferences.length>0&&<details className="ww-small">
     <summary>More leads · dates or venue not verified</summary>
     <ul>{dateReferences.map(event=><li data-scroll-item key={agendaListingKey(event)}><a href={safeLink(event.url)??undefined} target="_blank" rel="noreferrer">{event.title}</a></li>)}</ul>
    </details>}
    {!state.loading&&!state.quotaLimited&&!state.sourceThrottled&&state.failure!=='source-throttled'&&state.failure!=='throttled'&&(state.error||emptyDay)&&nearbyGuideAllowed(city)&&<NearbyAgendaEvents key={selected} city={city} day={selected}/>}
    {!state.quotaLimited&&daily.length>0&&(state.timedOut||state.sourceThrottled||state.sourceUnavailable)&&<ServiceNotice kind="partial" compact title={state.timedOut?'Some event sources timed out.':state.sourceThrottled?'Some event sources are temporarily limiting requests.':'Some event sources are temporarily unavailable.'} message="Available listings are still shown."/>}
    {state.quotaLimited&&daily.length>0&&<ServiceNotice kind="unavailable" compact title="An event source has reached its free allowance." message="Available listings are still shown."/>}
    {emptyDay&&<AgendaAttractions city={city}/>}
    {(showLocalLinks||localCredits.length>0)&&<div className="ww-agenda-resources">
     {showLocalLinks&&<AgendaDiscoveryLinks city={city} links={links}/>}
     {localCredits.length>0&&<div className="ww-agenda-source-notes" aria-label="Local listing credits">
      <strong>Listing sources</strong>
      {localCredits.map(credit=><p key={credit.name} className="ww-small ww-agenda-local-attribution"><a href={credit.source} target="_blank" rel="noreferrer">{credit.name}</a>{credit.license&&<> <span aria-hidden="true">·</span> <a href={credit.license} target="_blank" rel="noreferrer">{credit.licenseLabel||'CC BY 4.0'}</a></>}</p>)}
     </div>}
    </div>}
    </ScrollablePanel>
   </section></div>
   </div>
   <div className="ww-calendar-source-footer">
    {(state.sources?.includes('Live Music Locator')||state.sources?.includes('Headliner'))&&<p className="ww-small ww-calendar-credits" aria-label="Event data sources">{state.sources?.includes('Live Music Locator')&&<span>Data courtesy of <a href="https://lml.live/" target="_blank" rel="noreferrer">Live Music Locator</a></span>}{state.sources?.includes('Live Music Locator')&&state.sources?.includes('Headliner')&&<span aria-hidden="true">·</span>}{state.sources?.includes('Headliner')&&<a href="https://headliner.guide/melbourne" target="_blank" rel="noreferrer">Events provided by Headliner.guide</a>}</p>}
    <p className="ww-month-note">{state.sources?.length?'Checked sources: '+state.sources.map(source=>source==='joino'?'Joino':source).join(', ')+'.':''} {state.retrievedAt&&Number.isFinite(Date.parse(state.retrievedAt))?<time dateTime={state.retrievedAt}>Listings checked {new Intl.DateTimeFormat('en-AU',{dateStyle:'medium',timeStyle:'short',timeZone:city.zone}).format(new Date(state.retrievedAt))} ({city.zone}). </time>:null}{state.loading?'Finding '+city.name+' events…':state.error?(state.failure==='timeout'?'Listings timed out.':state.failure==='source-throttled'?'Event sources temporarily limiting requests.':state.failure==='throttled'?'Event checks temporarily limited.':'Listings unavailable.'):state.quotaLimited&&!state.events.length?'An event source paused until its allowance resets.':state.sourceThrottled&&!state.events.length?'Some event sources are temporarily limiting requests.':regionalOnlyTicketFairy&&!state.events.length?'Ticket Fairy had no listings this month. Other sources may have more.':singleSource&&!state.events.length?'No listings from the one connected source. This does not mean the city has no events.':incomplete&&!state.events.length?'Coverage incomplete. No listings were verified in this check.':state.events.length+(incomplete?' known':'')+(state.events.length===1?' listing':' listings')+' this month · Select a date to explore.'}{state.stale?' Showing previously checked events'+(state.staleSources?.length?' from '+state.staleSources.map(source=>source==='joino'?'Joino':source).join(', '):'')+' alongside any new results. Confirm details before you go.':state.partial?' Some sources or dates unavailable.':''}{state.truncated?' Results limited.':''}{state.limitedScope?' Local sources cover selected listings only.':''}{singleSource&&state.events.length?' Only one event source is connected for this search.':''}</p>
    {(state.partial||state.stale||singleSource&&!state.events.length)&&!state.quotaLimited&&!state.loading&&!state.error&&<div className="ww-event-refresh">
     <button type="button" className="ww-secondary" disabled={state.refreshing} onClick={retryListings}>{state.refreshing?'Checking listings…':'Retry event listings'}</button>
     <p className="ww-small" role="status">{state.refreshing?'Keeping this month’s available listings while checking again.':state.retryFailed?(state.failure==='timeout'?'Refresh timed out. The last check is still shown.':'Couldn’t refresh. The last check is still shown.'):''}</p>
    </div>}
    {!regional&&!showLocalLinks&&!(city.name==='Melbourne'&&city.zone==='Australia/Melbourne')&&<a className="ww-month-guide" href={(localCalendar||guide).url} target="_blank" rel="noreferrer">{(localCalendar||guide).label} <span aria-hidden="true">↗</span></a>}
   {stayLink&&<p className="ww-small ww-agenda-stay-link"><Link to={stayLink} state={{agendaStayReturn:{search:location.search,hash:location.hash,city,agendaStayDate:{context:dateContext,day:selected},agendaStayFilter:eventFilter,agendaStayCategory:activeCategory}}}>Find a stay near {city.name}</Link></p>}
   </div>
   <NearbyCityGuide primary={city} day={selected}/>
  </div>
 </section>;
}
export default function Events(){
 const localStorage=workspaceLocalStorage();
 const route=useLocation(),linkedSearch=route.search;
 const returnedCity=useMemo(()=>normalizeEventCity(route.state?.agendaStayCity),[route.state?.agendaStayCity]);
 const linkedParams=new URLSearchParams(linkedSearch);
 const linked=publicExploreDestination(linkedParams),requestedDate=linkedParams.get('date'),tripReturn=linked&&discoveryTripReturn(linkedParams);
 const [prefs,setPrefs]=useState(loadPrefs),[query,setQuery]=useState(''),[choices,setChoices]=useState<EventCity[]>([]),[searching,setSearching]=useState(false),[status,setStatus]=useState(''),[locating,setLocating]=useState(false);
 const cityChoiceId=useId(),calendarHeading=useRef<HTMLHeadingElement>(null);
 const afterChoice=useRef(false);
 const [visit,setVisit]=useState<{search:string;city:EventCity|null}|null>(()=>returnedCity?{search:linkedSearch,city:returnedCity}:null);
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
  if(returnedCity){cancelLocation();setVisit({search:linkedSearch,city:returnedCity});setLocating(false);setStatus('');return;}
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
 },[autoLocate,cancelLocation,lifecycle,linkedSearch,locate,setPrimary,returnedCity]);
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
  try{
   const found=await withCitySearchDeadline(request,signal=>searchEventCities(query,signal));
   if(isCurrent()&&!request.signal.aborted){setChoices(found);if(!found.length)setStatus('No matching city found. Try a different name.');}
  }catch{
   if(isCurrent()&&(!request.signal.aborted||request.signal.reason==='timeout'))setStatus('We couldn’t find that city right now. Try again.');
  }finally{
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
  <div className="ww-agenda-mast"><header className="ww-heading"><div><span className="ww-kicker">YOUR TRAVEL CALENDAR</span><h1>Agenda</h1><p>Find local events and check public holidays at your destination.</p></div><button type="button" className="ww-secondary ww-agenda-pip" onClick={event=>window.dispatchEvent(new CustomEvent('pip-open',{detail:{trigger:event.currentTarget}}))}><FiMessageCircle aria-hidden="true"/> Ask Pip</button></header>
  <section className="ww-panel ww-search">
   <form noValidate onSubmit={search}>
    <CitySearchInput onCityPick={choose} hideSuggestions={searching||choices.length>0} aria-label="Find event city" value={query} onChange={e=>editQuery(e.target.value)} aria-invalid={searchFailed} aria-describedby={status?'location-search-status':undefined} placeholder={shownCity?citySuggestionLabel(shownCity):"Search city or country"} required maxLength={100}/>
    <button aria-label="Find city" title={searching?'Searching…':'Find city'} disabled={searching}><FiSearch aria-hidden="true"/><span className="sr-only">{searching?'Searching…':'Find city'}</span></button>
    <button type="button" className="ww-secondary" aria-label="Current location" title={locating?'Finding location…':'Current location'} onClick={locate} disabled={locating}><FiNavigation aria-hidden="true"/><span className="sr-only">{locating?'Finding location…':'Current location'}</span></button>
   </form>
   {searching&&<p role="status">Searching for cities…</p>}
   {status&&<p id="location-search-status" role={searchFailed?"alert":"status"}>{status}</p>}
   {choices.length>0&&<ScrollablePanel label="Matching cities" initialItems={4} compactOnMobile><div className="ww-events-city-options">{choices.map((city,index)=>{
    const descriptionId=cityChoiceId+'-'+index;
    return <div className="ww-city-result" data-scroll-item key={city.name+city.zone}>
     <div id={descriptionId}><b>{citySuggestionLabel(city)}</b><small>{city.zone}</small></div>
     <button type="button" aria-describedby={descriptionId} onClick={()=>choose(city)}>Set travel city</button>
    </div>;
   })}</div></ScrollablePanel>}
   {!prefs.primary&&!status&&!choices.length&&!searching&&<p>{chooseLocation}</p>}
  </section></div>
  {tripReturn&&<p className="ww-small"><Link to={tripReturn}>Back to this trip day</Link></p>}
  {shownCity&&<TravelCityCalendar key={JSON.stringify([shownCity.name,shownCity.zone,shownCity.country,shownCity.lat,shownCity.lng,activeTripCity?linkedSearch:''])} city={shownCity} initialDate={activeTripCity&&validDay(requestedDate)?requestedDate:undefined} headingRef={calendarHeading}/>}
  <p className="ww-small mt-4">Event dates and prices can change. Check the organizer’s website before heading out.</p>
 </div></main>;
}

