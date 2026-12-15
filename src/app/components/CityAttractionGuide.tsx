import {useEffect,useId,useMemo,useRef,useState} from 'react';
import type {EventCity,GuidePlace} from '../../utils/eventCities.mjs';
import {fetchNearbyCities,mergeNearbyCities,nearbyGuideAllowed} from '../../utils/eventCities.mjs';
import {FiInfo,FiGlobe,FiMapPin} from 'react-icons/fi';
import {distanceKm,reusableGuidePhoto} from '../../utils/discovery.mjs';
import {curatedAttractions,mergeRecommendations} from '../../utils/curatedCityGuide.mjs';
import {coordinate,safeLink} from '../../utils/mapData.mjs';
import {placeItem} from '../../utils/tripPlan.mjs';
import {SavePlace} from './TripContext';
import ScrollablePanel from './ScrollablePanel';
import {Link} from 'react-router-dom';
import {publicAccommodationLink} from '../../utils/pipDestination';
import {FiChevronDown} from 'react-icons/fi';
import EventCard from './AgendaEventCard';
import {loadNearbyCityListings,nearbyCityListingKey,nearbyCityTabs} from '../../utils/nearbyCityListings';
import type {NearbyCityResult,NearbyCityTab} from '../../utils/nearbyCityListings';

const key=(c:EventCity)=>[c.country,c.name,c.lat.toFixed(4),c.lng.toFixed(4)].join(':');

function NearbyPlaceCard({place,city,tab}: {place:GuidePlace;city:EventCity;tab:NearbyCityTab}){
 const [failed,setFailed]=useState(false),[expanded,setExpanded]=useState(false),detailsId=useId(),titleId=useId();
 const photo=place.guidePhoto,url=safeLink(photo?.url),source=safeLink(photo?.source),licenseUrl=safeLink(photo?.licenseUrl);
 const author=typeof photo?.author==='string'?photo.author.trim():'';
 const license=typeof photo?.license==='string'?photo.license.trim():'';
 const showPhoto=!failed&&reusableGuidePhoto(photo);
 const guide=safeLink(place.guideUrl),website=safeLink(place.officialWebsite||place.website)||guide;
 const point=coordinate(place.latitude,place.longitude);
 const map='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(point?point.lat+','+point.lng:place.name+' '+city.name);
 const hours=typeof place.hours==='string'?place.hours.trim():'',summary=place.summary||place.description;
 const placeType=place.kind?.replaceAll('_',' '),placeSubtitle=place.address||placeType;
 const listedHours=hours&&!/^(?:unknown|by appointment only|none|n\/a|not specified)$/i.test(hours)?(hours==='24/7'?'Open 24 hours':hours):'';
 return <article className="ww-event-card ww-agenda-card ww-nearby-place-card" data-card-photo={showPhoto||undefined} aria-labelledby={titleId}>
  <div className="ww-nearby-sight-copy">
   <h4 id={titleId} title={place.name}>{place.name}</h4>
   {placeSubtitle&&<p className="ww-small" title={placeSubtitle}>{placeSubtitle}</p>}
  </div>
  {showPhoto&&<div className="ww-nearby-image">
   <img className="ww-nearby-picture" src={url!} alt={place.name} width={320} height={180} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>
  </div>}
  <div className="ww-event-actions ww-card-action-row" role="group" aria-label={tab==='sights'?'Attraction links':'Place links'}>
   <button type="button" className="ww-nearby-details-button" aria-expanded={expanded} aria-controls={detailsId} onClick={()=>setExpanded(!expanded)}><FiInfo aria-hidden="true"/><span>Details</span></button>
   {website?<a className="ww-nearby-website" href={website} target="_blank" rel="noreferrer"><FiGlobe aria-hidden="true"/><span>{website===guide?'Guide':'Website'}</span></a>
    :<button type="button" className="ww-nearby-website" aria-label="Website unavailable" title="No website listed" disabled><FiGlobe aria-hidden="true"/><span>Website</span></button>}
   <a className="ww-nearby-directions" href={map} target="_blank" rel="noreferrer"><FiMapPin aria-hidden="true"/><span>Directions</span></a>
   {tab!=='stays'&&<SavePlace item={placeItem({...place,website},tab==='food'?'food':'attraction')}/>}
  </div>
  <div className="ww-agenda-details ww-nearby-details" id={detailsId} hidden={!expanded}>
   <strong className="ww-nearby-full-name">{place.name}</strong>
   {place.address&&<p className="ww-small">{place.address}</p>}
   {listedHours&&<p className="ww-small">Hours: {listedHours}</p>}
   {summary&&<p className="ww-small">{summary}</p>}
   {guide&&guide!==website&&<a className="ww-agenda-details-link" href={guide} target="_blank" rel="noreferrer">Visitor guide</a>}
   {showPhoto?<p className="ww-small"><a href={source!} target="_blank" rel="noreferrer">{author}</a> · {licenseUrl?<a href={licenseUrl} target="_blank" rel="noreferrer">{license}</a>:license}</p>:null}
  </div>
 </article>;
}

const cacheTtl=5*60_000,cacheLimit=32;
type ListingCache=Map<string,{expires:number;result:NearbyCityResult}>;
const emptyResult:NearbyCityResult={places:[],events:[]};

function NearbyListings({city,day,tab,cache}: {city:EventCity;day:string;tab:NearbyCityTab;cache:ListingCache}){
 const query=nearbyCityListingKey(city,tab,day);
 const [attempt,retry]=useState(0);
 const [state,setState]=useState<{phase:'loading'|'ready'|'failed';data:NearbyCityResult}>({phase:'loading',data:emptyResult});
 const fallback=useMemo(()=>tab==='sights'?curatedAttractions(city):[],[city,tab]);
 useEffect(()=>{
  const cached=cache.get(query);
  if(cached&&cached.expires>Date.now()){setState({phase:'ready',data:cached.result});return;}
  setState({phase:'loading',data:emptyResult});
  const controller=new AbortController();
  let active=true;
  const timer=setTimeout(()=>controller.abort('timeout'),12000);
  loadNearbyCityListings(city,tab,day,controller.signal).then(data=>{
   if(!active||controller.signal.aborted)return;
   if(!data.stale){
    cache.delete(query);
    if(cache.size>=cacheLimit)cache.delete(cache.keys().next().value!);
    cache.set(query,{expires:Date.now()+cacheTtl,result:data});
   }
   setState({phase:'ready',data});
  }).catch(()=>{if(active)setState({phase:'failed',data:emptyResult});}).finally(()=>clearTimeout(timer));
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 // The query key includes day only for events; other tabs should not refetch on calendar clicks.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[query,attempt,cache]);
 const {phase,data}=state;
 const places=tab==='sights'?mergeRecommendations(fallback,data.places):data.places;
 const caption=nearbyCityTabs.find(([id])=>id===tab)![1];
 const records=tab==='events'?data.events.length:places.length;
 return <div className="ww-nearby-guide-places">
  {tab==='events'&&<p className="ww-small">Near {city.name} · <time dateTime={day}>{day}</time> (local date)</p>}
  {phase==='loading'&&!records&&<p className="ww-small" role="status">Checking nearby listings…</p>}
  {phase==='failed'&&<div><p className="ww-small" role="status">{caption} listings are temporarily unavailable.{records>0?' Showing known sightseeing suggestions.':''}</p>
   <button type="button" className="ww-secondary" onClick={()=>retry(count=>count+1)}>Retry</button></div>}
  {phase==='ready'&&data.stale&&<p className="ww-small" role="status">Live listings unavailable. Check details before you go.</p>}
  {phase==='ready'&&!records&&<p className="ww-small" role="status">{data.stale?'No results in the cached listings.':tab==='events'?'No verified events found for this date in the sources checked.':'No matching listings found in the sources checked.'}</p>}
  {phase==='ready'&&data.partial&&<p className="ww-small">Event coverage is limited; other listings may be available.</p>}
  {records>0&&<ScrollablePanel label={caption+' in '+city.name} initialItems={2}>
   {tab==='events'?<ul aria-label="Nearby events">{data.events.map(event=><li data-scroll-item key={JSON.stringify([event.source,event.id,event.url])}>
    <EventCard event={event} city={city} date={day}/>
   </li>)}</ul>:<ul aria-label="Nearby places">{places.map(place=><li data-scroll-item key={place.id}><NearbyPlaceCard key={place.guidePhoto?.url} place={place} city={city} tab={tab}/></li>)}</ul>}
  </ScrollablePanel>}
 </div>;
}

function NearbyCityTabs({city,day,cache}: {city:EventCity;day:string;cache:ListingCache}){
 const [tab,select]=useState<NearbyCityTab>('sights'),[focusTab,focus]=useState<NearbyCityTab>('sights'),id=useId();
 const buttons=useRef<Partial<Record<NearbyCityTab,HTMLButtonElement|null>>>({});
 return <>
  <div className="ww-nearby-tabs" role="tablist" aria-label={'Discover near '+city.name}>
   {nearbyCityTabs.map(([key,label],index)=><button key={key} ref={button=>{buttons.current[key]=button;}}
    type="button" role="tab" id={id+'-'+key} aria-selected={tab===key} aria-controls={id+'-results-'+key} tabIndex={focusTab===key?0:-1} onFocus={()=>focus(key)}
    onClick={()=>select(key)} onKeyDown={event=>{
     const last=nearbyCityTabs.length-1;
     const next=event.key==='ArrowRight'?(index===last?0:index+1):event.key==='ArrowLeft'?(index===0?last:index-1):event.key==='Home'?0:event.key==='End'?last:-1;
     if(next<0)return;
     event.preventDefault();
     // Manual activation: arrowing across tabs must not fetch.
     buttons.current[nearbyCityTabs[next][0]]?.focus();
    }}>{label}</button>)}
  </div>
  {nearbyCityTabs.map(([key])=><div key={key} id={id+'-results-'+key} role="tabpanel" aria-labelledby={id+'-'+key} hidden={tab!==key} tabIndex={0}>
   {tab===key&&<NearbyListings key={nearbyCityListingKey(city,tab,day)} city={city} day={day} tab={tab} cache={cache}/>}
  </div>)}
 </>;
}

export function NearbyCityGuide({primary,day}: {primary:EventCity;day:string}){
 const [remote,setRemote]=useState<unknown[]>([]),[selected,setSelected]=useState<string|null>('');
 const groupId=useId(),cache=useRef<ListingCache>(new Map());
 useEffect(()=>{
  if(!nearbyGuideAllowed(primary))return;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort('timeout'),8500);
  fetchNearbyCities(primary,controller.signal).then(rows=>{if(!controller.signal.aborted)setRemote(rows);}).catch(()=>{}).finally(()=>clearTimeout(timer));
  return()=>{clearTimeout(timer);controller.abort();};
 },[primary]);
 const choices=useMemo(()=>{
  const rows=mergeNearbyCities(primary,remote);
  if(primary.name.split(',')[0]!=='Melbourne')return rows;
  const priority=['Geelong','Ballarat','Bendigo','Torquay'];
  const rank=(name:string)=>priority.includes(name)?priority.indexOf(name):99;
  return [...rows].sort((a,b)=>rank(a.name)-rank(b.name));
 },[primary,remote]);
 if(!choices.length)return null;
 const active=selected===''?key(choices[0]):selected;
 return <aside className="ww-calendar-nearby" aria-label="Nearby City attractions, food, events and stays">
  <header className="ww-month-heading"><h2>Nearby City</h2></header>
  <div className="ww-calendar-nearby-panel">
   {choices.map((city,index)=>{
    const cityId=key(city),open=active===cityId,trigger=groupId+'-city-'+index,panel=trigger+'-panel';
    const selectedCity={label:city.name,lat:city.lat,lng:city.lng},stay=publicAccommodationLink(selectedCity);
    const context=new URLSearchParams({destination:city.name,lat:String(city.lat),lng:String(city.lng)});
    const food=new URLSearchParams(context);food.set('view','food');
    const agenda=new URLSearchParams(context);agenda.set('date',day);
    return <section key={cityId} className="ww-nearby-city-group">
     <h3 className="ww-nearby-town"><button type="button" id={trigger} aria-expanded={open} aria-controls={panel}
      onClick={()=>setSelected(open?null:cityId)}>
      <span>{city.name}</span><span className="ww-small">{Math.round(distanceKm(primary,city))} km</span><FiChevronDown aria-hidden="true"/>
     </button></h3>
     <div id={panel} className="ww-nearby-city-body" role="region" aria-labelledby={trigger} hidden={!open}>
      {open&&<>
       <NearbyCityTabs city={city} day={day} cache={cache.current}/>
       <nav className="ww-nearby-city-links" aria-label={'More in '+city.name}>
        <Link to={'/attractions?'+food}>All food listings</Link>
        <Link to={'/events?'+agenda}>City calendar</Link>
        {stay&&<Link to={stay}>All stays</Link>}
       </nav>
      </>}
     </div>
    </section>;
   })}
  </div>
 </aside>;
}
