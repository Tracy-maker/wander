import ServiceNotice from '../components/ServiceNotice';
import {Link,useLocation} from 'react-router-dom';
import {discoveryTripReturn} from '../../utils/discoveryTrip';
import {exactDestinationCity} from '../../utils/itineraryDestination';
import {distanceKm} from '../../utils/discovery.mjs';
import {publicExploreDestination,publicExploreLink} from '../../utils/pipDestination.mjs';
import {locationInputError} from '../../utils/locationValidation.mjs';
import React,{useCallback,useEffect,useId,useLayoutEffect,useState,useRef} from 'react';
import {EVENT_STORAGE,fetchLocalEventCity,normalizeEventCity,searchEventCities,localDate,fetchEvents,eventSearchUrl,fetchCityAttractions} from '../../utils/eventCities.mjs';
import {FiInfo,FiMapPin,FiGlobe,FiChevronLeft,FiChevronRight} from 'react-icons/fi';
import {SavePlace} from '../components/TripContext';
import {NearbyCityGuide,FavoriteCityGuide} from '../components/CityAttractionGuide';
import {eventDatesLabel,eventItem,eventOccursOn,monthCells,validDay,shiftMonth} from '../../utils/tripPlan.mjs';
import {coordinate,safeLink} from '../../utils/mapData.mjs';
import {curatedAttractions,mergeRecommendations} from '../../utils/curatedCityGuide.mjs';
import '../../wander.css';
import './events-calendar.css';
import type { FormEvent, Ref } from 'react';
import type { EventCity, EventFeed, EventListing, GuidePlace } from '../../utils/eventCities.mjs';
const chooseLocation='Search for a city or use your current location.';
type CalendarFeed=EventFeed & {range:string;loading:boolean;error:boolean;refreshing?:boolean;retryFailed?:boolean};
const isSingaporeCity=(city: EventCity | null)=>city?.country==='SG'&&city.zone==='Asia/Singapore';
const isKualaLumpurCity=(city: EventCity | null)=>city?.country==='MY'&&city.zone==='Asia/Kuala_Lumpur'&&/^kuala lumpur(?:,|$)/i.test(city.name);
type AgendaLink={label:string;summary?:string;url:string};
const singaporeAgendaSources:AgendaLink[]=[
 {label:'Visit Singapore events',summary:'Festivals, exhibitions and seasonal events',url:'https://www.visitsingapore.com/whats-happening/all-happenings/'},
 {label:'Catch.sg arts and culture',summary:'Performances, exhibitions and workshops',url:'https://www.catch.sg/'},
];
const kualaLumpurAgendaSources:AgendaLink[]=[
 {label:'VisitKL official calendar',summary:'City Hall programmes and events',url:'https://visitkl.dbkl.gov.my/web/'},
 {label:'Warisan KL events',summary:'Heritage, exhibitions and local culture',url:'https://www.warisankl.my/events'},
];
const localAgendaCalendars:Record<string,{names:string[];link:AgendaLink}[]>={
 ID:[
  {names:['jakarta'],link:{label:'Enjoy Jakarta events',summary:'Jakarta Tourism’s local events directory',url:'https://enjoy.jakarta.go.id/events'}},
  {names:['denpasar','bali'],link:{label:'Bali Tourism events',summary:'Events around Bali, including Denpasar',url:'https://disparda.baliprov.go.id/events'}},
 ],
 TH:[{names:['bangkok'],link:{label:'Visit Bangkok events',summary:'Bangkok’s municipal visitor calendar',url:'https://visit.bangkok.go.th/'}}],
 VN:[{names:['hanoi','hà nội'],link:{label:'HanoiGo events',summary:'Hanoi’s official tourism calendar',url:'https://hanoigo.hanoi.gov.vn/en/event'}}],
 PH:[{names:['manila'],link:{label:'Intramuros events',summary:'Official events in Manila’s historic district',url:'https://intramuros.gov.ph/events/'}}],
 NZ:[
  {names:['auckland','tāmaki makaurau'],link:{label:'Discover Auckland events',summary:'Auckland’s official concerts, festivals and local calendar',url:'https://www.aucklandnz.com/events'}},
  {names:['wellington'],link:{label:'WellingtonNZ events',url:'https://www.wellingtonnz.com/visit/events'}},
  {names:['christchurch'],link:{label:'ChristchurchNZ events',url:'https://www.christchurchnz.com/visit/whats-on'}},
  {names:['queenstown'],link:{label:'Visit Queenstown events',url:'https://www.queenstownnz.co.nz/things-to-do/events/event-calendar/'}},
  {names:['dunedin'],link:{label:'Dunedin events',url:'https://www.dunedinnz.com/visit/dunedin-events'}},
  {names:['rotorua'],link:{label:'Rotorua Lakes Council events',url:'https://www.rotorualakescouncil.nz/community/whats-on-in-rotorua'}},
  {names:['hamilton'],link:{label:'Hamilton City Council events',url:'https://hamilton.govt.nz/your-city/city-events/happening-in-hamilton'}},
  {names:['tauranga'],link:{label:'Tauranga City Council events',url:'https://www.tauranga.govt.nz/news-and-events/events'}},
  {names:['nelson'],link:{label:'Nelson City Council events',url:'https://www.nelson.govt.nz/5community/1festivals-and-events/events'}},
  {names:['napier','napier city'],link:{label:'Hawke’s Bay events',url:'https://www.hawkesbaynz.com/events/whats-on'}},
  {names:['whangarei','whangārei'],link:{label:'Whangārei District Council events',url:'https://www.wdc.govt.nz/Events/Whats-On'}},
  {names:['new plymouth'],link:{label:'Taranaki events',url:'https://gotaranaki.nz/events'}},
  {names:['palmerston north'],link:{label:'Palmerston North City Council events',url:'https://www.pncc.govt.nz/News-Events/Events'}},
  {names:['gisborne'],link:{label:'Tairāwhiti Gisborne events',url:'https://tairawhitigisborne.co.nz/events'}},
 ],
 IN:[
  {names:['goa','panaji','panjim'],link:{label:'Goa Tourism events calendar',summary:'Goa Department of Tourism',url:'https://goatourism.gov.in/events-calendar/'}},
  {names:['bengaluru','bangalore'],link:{label:'Karnataka Tourism events',summary:'Official state calendar, including Bengaluru',url:'https://karnatakatourism.org/en/events/'}},
 ],
 AU:[{names:['sydney'],link:{label:'City of Sydney events',url:'https://whatson.cityofsydney.nsw.gov.au/events'}}],
 FR:[{names:['paris'],link:{label:'City of Paris events',url:'https://www.paris.fr/quefaire'}}],
 NC:[{names:['noumea','nouméa'],link:{label:'Nouméa city calendar',url:'https://www.noumea.nc/noumea-dynamique/webzine/agenda'}}],
 PG:[{names:['port moresby'],link:{label:'Port Moresby city events',url:'https://www.ncdc.gov.pg/events/'}}],
};
const regionalDirectories:Record<string,AgendaLink>={
 IN:{label:'Incredible India festivals and events',summary:'Official India-wide calendar with state and month filters',url:'https://www.incredibleindia.gov.in/en/festivals-and-events'},
 NZ:{label:'New Zealand events by region',summary:'Tourism New Zealand’s regional directory',url:'https://www.newzealand.com/nz/feature/events-by-region/'},
 FJ:{label:'Tourism Fiji events',summary:'Official Fiji-wide calendar',url:'https://www.fiji.travel/fiji-guide/events'},
 VU:{label:'Vanuatu Tourism events',summary:'Official Vanuatu-wide calendar',url:'https://www.vanuatu.travel/en/things-to-do/events'},
 WS:{label:'Samoa Tourism events',summary:'Official Samoa-wide calendar',url:'https://www.samoa.travel/whats-on/events-calendar'},
 TO:{label:'Tonga Tourism events',summary:'Official Tonga-wide calendar',url:'https://www.tongatourism.travel/plan/calendar-events'},
 SB:{label:'Tourism Solomons events',summary:'Official Solomon Islands calendar',url:'https://www.visitsolomons.com.sb/things-to-do/events/'},
 CK:{label:'Cook Islands Tourism events',summary:'Official Cook Islands calendar',url:'https://cookislands.travel/experiences/events'},
 BN:{label:'Brunei Tourism events',summary:'Official Brunei-wide calendar',url:'https://www.bruneitourism.com/events/'},
};
function linkedLocalCalendar(city:EventCity){
 const name=city.name.split(',')[0].normalize('NFKC').trim().toLowerCase();
 return localAgendaCalendars[city.country]?.find(option=>option.names.includes(name))?.link||regionalDirectories[city.country];
}
function AgendaDiscoveryLinks({city,links,empty}: {city:EventCity;links:AgendaLink[];empty:boolean}){
 const name=city.name.split(',')[0];
 const explore={label:city.name,lat:city.lat,lng:city.lng};
 return <section className="ww-agenda-discovery-links" aria-label={'More '+name+' events'}>
   <h4>Local event calendars</h4>
   <p className="ww-small">{empty?'Check local calendars for listings not shown here.':'For a wider selection, check the local calendars.'}</p>
   <div className="ww-agenda-discovery-sources">{links.map(source=><a key={source.url} href={source.url} target="_blank" rel="noreferrer">
    <strong>{source.label} <span aria-hidden="true">↗</span></strong>{source.summary&&<small>{source.summary}</small>}
   </a>)}</div>
   {empty&&<p className="ww-small ww-agenda-discovery-attractions">Looking for sights, not events? <Link to={publicExploreLink(explore)}>{'Explore '+name}</Link></p>}
  </section>;
}
const attractionsPageSize=2;
function AgendaAttractions({city}: {city:EventCity}){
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
 const pages=Math.ceil(places.length/attractionsPageSize),current=Math.min(page,pages-1),start=current*attractionsPageSize,
   end=Math.min(start+attractionsPageSize,places.length),range=start+1===end?String(end):(start+1)+'–'+end;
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
  {pages>1&&<nav aria-label="Attraction pages" className="ww-agenda-attractions-pagination">
   <button type="button" disabled={current===0} aria-label="Previous attractions" onClick={()=>setPage(current-1)}>‹ Prev</button>
   <span aria-live="polite">{range} of {places.length}</span>
   <button type="button" disabled={current===pages-1} aria-label="Next attractions" onClick={()=>setPage(current+1)}>Next ›</button>
  </nav>}
 </section>;
}
function loadPrefs(){
 try{
  const p=JSON.parse(localStorage.getItem(EVENT_STORAGE)!);
  const primary=p?.manual?normalizeEventCity(p.primary):null;
  return {primary,favorite:normalizeEventCity(p?.favorite),manual:Boolean(primary)};
 }catch{return {primary:null,favorite:null,manual:false};}
}
function EventCard({event,city,date}: {event: EventListing; city: EventCity; date: string}){
 const detailsId=useId(),[detailsOpen,setDetailsOpen]=useState(false);
 const item=eventItem(event,city),detailsUrl=safeLink(event.url),regionalProvider=event.source==='Come Alone / Meet & Mint',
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
   {website&&<a href={website} target="_blank" rel="noreferrer" aria-label={regionalProvider?"Organiser website":"Visit website"}><FiGlobe aria-hidden="true"/><span>{regionalProvider?"Organiser":"Website"}</span></a>}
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
 const [selected,setSelected]=useState(initialDate||today),[feed,setState]=useState<CalendarFeed>({range:'',loading:true,events:[],error:false}),[retry,setRetry]=useState<{range:string;attempt:number}|null>(null),[page,setPage]=useState(0),[admission,setAdmission]=useState('all'),[category,setCategory]=useState('all');
 const month=selected.slice(0,7),cells=monthCells(month),days=cells.filter((day): day is string => day !== null);
 const first=days[0],last=days.at(-1)!,pageSize=3;
 const state:CalendarFeed=feed.range===first?feed:{range:first,loading:true,events:[],error:false};
 useEffect(()=>{
  const controller=new AbortController();
  let active=true;
  const timer=setTimeout(()=>controller.abort('timeout'),25000);
  // A retry of a partial month can keep that month's evidence. A new month must never inherit it.
  const sameSnapshot=(old:CalendarFeed)=>old.range===first && (old.events.length>0||old.partial===true||old.stale===true||old.coverage==='single-source');
  setState(old=>sameSnapshot(old)?{...old,refreshing:true,retryFailed:false}:{range:first,loading:true,events:[],error:false});
  fetchEvents(city,first,last,controller.signal,retry?.range===first).then(data=>{
   if(!active||controller.signal.aborted)return;
   const seen=new Set<string>();
   const listings=data.events.filter(e=>{
    if(!e||typeof e.id!=='string'||!e.id.trim()||!validDay(e.start)||typeof e.title!=='string'||!e.title.trim())return false;
    const end=e.end??e.start,key=JSON.stringify([e.id,e.start,end]);
    if(!validDay(end)||end<e.start||end<first||e.start>last||seen.has(key))return false;
    seen.add(key);
    return true;
   });
   const sources=Array.isArray(data.sources)?data.sources.filter(s=>typeof s==='string'&&s.trim()):[];
   setState({range:first,loading:false,events:listings,partial:data.partial===true||listings.length!==data.events.length,
    stale:data.stale===true,truncated:data.truncated,coverage:data.coverage==='single-source'?data.coverage:undefined,sources,retrievedAt:data.retrievedAt,error:false});
  }).catch(()=>{
   if(!active||(controller.signal.aborted&&controller.signal.reason!=='timeout'))return;
   setState(old=>sameSnapshot(old)?{...old,refreshing:false,retryFailed:true}:{range:first,loading:false,events:[],error:true});
  }).finally(()=>clearTimeout(timer));
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[city,first,last,retry]);
 const onDay=(day: string)=>state.events.filter(e=>eventOccursOn(e,day));
 const daily=onDay(selected),categories=[...new Set(daily.map(e=>e.category||'Event'))].sort(),filtered=daily.filter(e=>(admission==='all'||e.cost===admission)&&(category==='all'||(e.category||'Event')===category)),pages=Math.max(1,Math.ceil(filtered.length/pageSize)),current=Math.min(page,pages-1);
 const singleSource=state.coverage==='single-source';
 const singapore=isSingaporeCity(city),kualaLumpur=isKualaLumpurCity(city);
 const regional=singapore||kualaLumpur;
 const incomplete=Boolean(state.partial||state.stale||state.truncated||singleSource||regional);
 const emptyDay=!state.loading&&!state.error&&!daily.length;
 const comingDates=emptyDay?
    days.filter(day=>day>selected&&day>=today&&onDay(day).length>0).slice(0,3):[];
 const regionalOnlyTicketFairy=regional&&state.sources?.length===1&&state.sources[0]==='Ticket Fairy';
 const isRome=city.country==='IT'&&city.zone==='Europe/Rome'&&/^(rome|roma)$/i.test(city.name.split(',')[0].trim());
 const isTokyo=city.name==='Tokyo'&&city.zone==='Asia/Tokyo';
 const guide=isRome?{label:'Official Rome events calendar',url:'https://turismoroma.it/it/romalive'}:
  isTokyo?{label:'Official Tokyo calendar',url:'https://www.gotokyo.org/en/calendar/index.html'}:
  {label:'Explore more '+city.name+' events',url:eventSearchUrl(city,first,last)};
 const localCalendar=linkedLocalCalendar(city);
 const showLocalLinks=!state.loading&&(state.error||!daily.length||regional);
 const links=singapore?singaporeAgendaSources:kualaLumpur?kualaLumpurAgendaSources:localCalendar?[localCalendar]:[guide];
 const dayCountLabel=(count:number)=>state.loading?'listings loading':state.error?'listings unavailable':incomplete&&!count?'coverage incomplete':count+(incomplete?' known':' listed')+' events';
 const format=(day: string,options: Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('en-AU',{...options,timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
 function choose(day: string){if(day.slice(0,7)!==month)setRetry(null);setSelected(day);setCategory('all');setPage(0);}
 function retryListings(){setRetry(previous=>({range:first,attempt:(previous?.attempt??0)+1}));}
 function jumpToAgenda(){
  agendaHeading.current?.focus({preventScroll:true});
  agendaHeading.current?.scrollIntoView({block:'start',behavior:'instant'});
 }
 function selectMonth(value: string){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)||!validDay(value+'-01'))return;choose(value===today.slice(0,7)?today:value+'-01');}
 return <section className="ww-panel ww-month-panel" aria-label="Travel city monthly events calendar">
  <div className="ww-month-layout">
   <div className="ww-month-left">
    <header className="ww-month-heading"><h2 ref={headingRef} tabIndex={-1} title={`${city.name} events · ${format(first,{month:'long',year:'numeric'})}`}>{city.name} events · {format(first,{month:'long',year:'numeric'})}</h2></header>
    <div className="ww-month-picker">
    <div className="ww-calendar-controls">
     <div className="ww-event-month-jump">
      <button type="button" aria-label="Previous event month" disabled={month==='0001-01'} onClick={()=>selectMonth(shiftMonth(month,-1))}><FiChevronLeft aria-hidden="true"/></button>
      <label><span className="sr-only">Event month</span><input type="month" aria-label="Event month" value={month} min="0001-01" max="9999-12" onChange={e=>selectMonth(e.target.value)}/></label>
      <button type="button" aria-label="Next event month" disabled={month==='9999-12'} onClick={()=>selectMonth(shiftMonth(month,1))}><FiChevronRight aria-hidden="true"/></button>
     </div>
     <button className="ww-month-today" type="button" onClick={()=>choose(today)}>Back to today</button>
    </div>
    <div className="ww-month-grid" aria-label="Choose a date">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><small className="ww-month-weekday" key={d}>{d}</small>)}{cells.map((d,i)=>d?<button className="ww-month-day" key={d} type="button" aria-label={d+' · '+dayCountLabel(onDay(d).length)} aria-pressed={selected===d} aria-current={d===today?'date':undefined} onClick={()=>choose(d)}><span>{Number(d.slice(-2))}</span>{onDay(d).length>0&&<small>{onDay(d).length}<span className="sr-only"> events</span></small>}</button>:<span key={'blank'+i}/>)}</div>
    <button type="button" className="ww-secondary ww-mobile-agenda-jump" aria-controls={agendaId} onClick={jumpToAgenda}>View selected day’s events <span aria-hidden="true">↓</span></button>
    </div>
    {(state.sources?.includes('Live Music Locator')||state.sources?.includes('Headliner'))&&<p className="ww-small ww-calendar-credits" aria-label="Event data sources">{state.sources?.includes('Live Music Locator')&&<span>Data courtesy of <a href="https://lml.live/" target="_blank" rel="noreferrer">Live Music Locator</a></span>}{state.sources?.includes('Live Music Locator')&&state.sources?.includes('Headliner')&&<span aria-hidden="true">·</span>}{state.sources?.includes('Headliner')&&<a href="https://headliner.guide/melbourne" target="_blank" rel="noreferrer">Events provided by Headliner.guide</a>}</p>}
    <p className="ww-month-note">{state.sources?.length?'Checked sources: '+state.sources.map(source=>source==='joino'?'Joino':source).join(', ')+'.':''} {state.retrievedAt&&Number.isFinite(Date.parse(state.retrievedAt))?<time dateTime={state.retrievedAt}>Listings checked {new Intl.DateTimeFormat('en-AU',{dateStyle:'medium',timeStyle:'short',timeZone:city.zone}).format(new Date(state.retrievedAt))} ({city.zone}). </time>:null}{state.loading?'Finding '+city.name+' events…':state.error?'Listings unavailable.':regionalOnlyTicketFairy&&!state.events.length?'Ticket Fairy had no listings this month. Other sources may have more.':singleSource&&!state.events.length?'No listings from the one connected source. This does not mean the city has no events.':incomplete&&!state.events.length?'Coverage incomplete. No listings were verified in this check.':state.events.length+(incomplete?' known':'')+(state.events.length===1?' listing':' listings')+' this month · Select a date to explore.'}{state.stale?' Live listings are unavailable. Showing previously checked events; confirm details before you go.':state.partial?' Some sources or dates unavailable.':''}{state.truncated?' Results limited.':''}{singleSource&&state.events.length?' Only one event source is connected for this search.':''}</p>
    {(state.partial||state.stale)&&!state.error&&<div className="ww-event-refresh">
     <button type="button" className="ww-secondary" disabled={state.refreshing} onClick={retryListings}>{state.refreshing?'Checking listings…':'Retry event listings'}</button>
     <p className="ww-small" role="status">{state.refreshing?'Keeping this month’s available listings while checking again.':state.retryFailed?'Couldn’t refresh. The last check is still shown.':''}</p>
    </div>}
    {!regional&&!showLocalLinks&&!(city.name==='Melbourne'&&city.zone==='Australia/Melbourne')&&<a className="ww-month-guide" href={(localCalendar||guide).url} target="_blank" rel="noreferrer">{(localCalendar||guide).label} <span aria-hidden="true">↗</span></a>}
   </div>
   <div className="ww-month-agenda" id={agendaId} aria-label="Selected day events">
    <div className="ww-month-agenda-heading"><div><h3 ref={agendaHeading} tabIndex={-1}>{selected===today?'Today':format(selected,{weekday:'long',day:'numeric',month:'long'})}</h3>{selected===today&&<p className="ww-agenda-date">{format(selected,{weekday:'long',day:'numeric',month:'long'})}</p>}<p className="ww-small" aria-live="polite">{state.loading||state.error||!daily.length?null:admission==='all'&&category==='all'?`${daily.length}${incomplete?' known':''} ${daily.length===1?'event':'events'}`:`Showing ${filtered.length} of ${daily.length}${incomplete?' known':''} ${daily.length===1?'event':'events'}`}</p></div>{(!regional||daily.length>0)&&<label className="ww-month-admission"><span className="sr-only">Daily admission</span><select aria-label="Daily admission" value={admission} onChange={e=>{setAdmission(e.target.value);setPage(0);}}><option value="all">All events</option><option value="free">Free</option><option value="paid">Paid</option><option value="unknown">Check admission</option></select></label>}</div>
    {categories.length>1&&<label className="ww-event-filter">Category<select aria-label="Daily event category" value={category} onChange={e=>{setCategory(e.target.value);setPage(0);}}><option value="all">All categories</option>{categories.map(name=><option key={name}>{name}</option>)}</select></label>}
    {state.loading?<p role="status">Loading {city.name} events…</p>:state.error?<ServiceNotice kind="unavailable" title={city.name+" event listings are unavailable."} message="The selected date stays the same. Try loading the listings again." retryLabel="Retry" onRetry={retryListings}/>:filtered.length?<><p className="ww-agenda-instructions">Save keeps an event in Favorites. To schedule it, choose a listed day in My Trip.</p><ul className="ww-month-agenda-list">{filtered.slice(current*pageSize,(current+1)*pageSize).map(event=><li key={JSON.stringify([event.id,event.start,event.end])}><EventCard key={selected} event={event} city={city} date={selected}/></li>)}</ul>{pages>1&&<nav className="ww-month-pagination" aria-label="Daily event pages"><button type="button" disabled={current===0} onClick={()=>setPage(current-1)} aria-label="Previous daily events">‹ Prev</button><span aria-live="polite">{current*pageSize+1}–{Math.min((current+1)*pageSize,filtered.length)} of {filtered.length}</span><button type="button" disabled={current+1>=pages} onClick={()=>setPage(current+1)} aria-label="Next daily events">Next ›</button></nav>}</>:emptyDay?<ServiceNotice kind="empty" compact title={'No verified listings for '+(selected===today?'today':'this date')+'.'}/>:
     <ServiceNotice kind="empty" compact title="No listings match these filters." message="Change the filters or choose another date."/>}
    {comingDates.length>0&&<div className="ww-agenda-upcoming">
     <h4>Next listed dates</h4>
     <div>{comingDates.map(day=><button key={day} type="button" onClick={()=>{choose(day);jumpToAgenda();}}>
      {format(day,{weekday:'short',day:'numeric',month:'short'})} <small>{onDay(day).length}</small>
     </button>)}</div>
    </div>}
    {emptyDay&&<AgendaAttractions city={city}/>}
    {state.events.some(event=>event.source==='Come Alone / Meet & Mint')&&<p className="ww-small ww-agenda-local-attribution">Events by <a href="https://comealone.app/" target="_blank" rel="noreferrer">Come Alone / Meet &amp; Mint</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>}
    {showLocalLinks&&<AgendaDiscoveryLinks city={city} links={links} empty={state.error||!daily.length}/>}
   </div>
  </div>
 </section>;
}
export default function Events(){
 const linkedSearch=useLocation().search;
 const linkedParams=new URLSearchParams(linkedSearch);
 const linked=publicExploreDestination(linkedParams),requestedDate=linkedParams.get('date'),tripReturn=linked&&discoveryTripReturn(linkedParams);
 const [prefs,setPrefs]=useState(loadPrefs),[query,setQuery]=useState(''),[choices,setChoices]=useState<EventCity[]>([]),[searching,setSearching]=useState(false),[status,setStatus]=useState(''),[locating,setLocating]=useState(false);
 const cityChoiceId=useId(),cityField=useRef<HTMLInputElement>(null),calendarHeading=useRef<HTMLHeadingElement>(null);
 const afterChoice=useRef<'primary'|'favorite'|null>(null);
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
 const setPrimary=useCallback((c: EventCity,manual=true)=>{setPrefs(p=>({...p,primary:c,manual,favorite:p.favorite&&p.favorite.name===c.name?null:p.favorite}));},[]);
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
 useEffect(()=>{try{localStorage.setItem(EVENT_STORAGE,JSON.stringify({...prefs,primary:prefs.manual?prefs.primary:null}));}catch{}},[prefs]);
 useLayoutEffect(()=>{
  if(afterChoice.current==='primary')calendarHeading.current?.focus();
  if(afterChoice.current==='favorite')cityField.current?.focus();
  afterChoice.current=null;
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
 function choose(city: EventCity,kind: 'primary'|'favorite'){
  afterChoice.current=kind;
  if(kind==='primary'){
   setVisit({search:linkedSearch,city:null});cancelLocation();setLocating(false);setPrimary(city);
   setStatus('Showing events for '+city.name+'.');
  }else{
   setPrefs(p=>({...p,favorite:city}));
   setStatus('Added '+city.name+' as your favorite city.');
  }
  cancelSearch();setQuery('');
 }
 const searchFailed=/^(Enter|No |We couldn|City search)/.test(status);
 const singleCityState=isSingaporeCity(shownCity);
 const focusedAgenda=singleCityState||isKualaLumpurCity(shownCity)||Boolean(shownCity&&linkedLocalCalendar(shownCity));
 return <main className="ww-page ww-events"><div className="ww-shell">
  <header className="ww-heading"><div><span className="ww-kicker">YOUR TRAVEL CALENDAR</span><h1>What’s happening nearby?</h1><p>See events near you when you allow location, or choose any travel city.</p></div></header>
  <section className="ww-panel ww-search">
   <form noValidate onSubmit={search}>
    <input ref={cityField} aria-label="Find event city" value={query} onChange={e=>editQuery(e.target.value)} aria-invalid={searchFailed} aria-describedby={status?'location-search-status':undefined} placeholder="Search city or country" required maxLength={100}/>
    <button disabled={searching}>{searching?'Searching…':'Find city'}</button>
    <button type="button" className="ww-secondary" onClick={locate} disabled={locating}>◎ {locating?'Finding location…':'Current location'}</button>
   </form>
   {status&&<p id="location-search-status" role={searchFailed?"alert":"status"}>{status}</p>}
   {choices.length>0&&<div className={choices.length>4?'ww-events-city-options ww-events-city-options-scroll':'ww-events-city-options'} aria-label="Matching cities" role="region" tabIndex={choices.length>4?0:undefined}>{choices.map((city,index)=>{
    const descriptionId=cityChoiceId+'-'+index;
    return <div className="ww-city-result" key={city.name+city.zone}>
     <div id={descriptionId}><b>{city.name}</b><small>{city.zone}</small></div>
     <button type="button" aria-describedby={descriptionId} onClick={()=>choose(city,'primary')}>Set travel city</button>
     {(!isSingaporeCity(city)||(shownCity&&!singleCityState))&&<button type="button" aria-describedby={descriptionId} className="ww-secondary" disabled={city.name===prefs.primary?.name} onClick={()=>choose(city,'favorite')}>Add favorite city</button>}
    </div>;
   })}</div>}
   {!prefs.primary&&!status&&!choices.length&&!searching&&<p>{chooseLocation}</p>}
  </section>
  {tripReturn&&<p className="ww-small"><Link to={tripReturn}>Back to this trip day</Link></p>}
  {shownCity&&<TravelCityCalendar key={JSON.stringify([shownCity.name,shownCity.zone,shownCity.country,shownCity.lat,shownCity.lng,activeTripCity?linkedSearch:''])} city={shownCity} initialDate={activeTripCity&&validDay(requestedDate)?requestedDate:undefined} headingRef={calendarHeading}/>}
  {((shownCity&&!focusedAgenda)||prefs.favorite)&&<div className="ww-events-grid ww-events-guides">{shownCity&&!focusedAgenda&&<NearbyCityGuide primary={shownCity}/>} {(!focusedAgenda||prefs.favorite)&&<FavoriteCityGuide city={prefs.favorite} remove={()=>setPrefs(p=>({...p,favorite:null}))}/>}</div>}
  <p className="ww-small mt-4">Event dates and prices can change. Check the organizer’s website before heading out.</p>
 </div></main>;
}
