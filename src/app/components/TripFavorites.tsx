import ScrollablePanel from './ScrollablePanel';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {FiCalendar,FiInfo,FiMapPin,FiTrash2} from 'react-icons/fi';
import {groupFavoriteCities,groupFavoriteCountries,OTHER_CITY} from '../../utils/favoriteCities.mjs';
import type {SavedPlace} from '../../utils/tripPlan.mjs';
import {eventDatesLabel} from '../../utils/tripPlan.mjs';
import {readItineraries} from '../../utils/pipItinerary.mjs';
import {readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import {favoriteTripDay} from '../../utils/itineraryFavorites';
import {favoriteTripEntry} from '../../utils/favoriteTripEntry';
import './trip-favorites-entry.css';

const labels={food:'Food',attraction:'Attraction',event:'Event'};
const directions=(p: SavedPlace)=>'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)?p.latitude+','+p.longitude:[p.name,p.address].filter(Boolean).join(' '));
function FavoriteCard({place:p,onRemove}: {place:SavedPlace; onRemove:(id:string)=>void}){
 const dates=p.kind==='event'?eventDatesLabel(p):'';
 const [matching,setMatching]=useState<{id:string;name:string;date:string}[]>([]);
 function findDays(){
  setMatching(readItineraries().flatMap(plan=>{
   if(readTripLifecycle(plan.id).stage==='finished')return [];
   const date=favoriteTripDay(plan,p);
   return date?[{id:plan.id,name:plan.name,date}]:[];
  }));
 }
 return <article className="ww-favorite-card" data-scroll-item>
  <div className="ww-favorite-top"><small>{labels[p.kind]}{p.admission==='free'?' · Free admission':p.admission==='paid'?' · Paid admission':''}</small>
   <button type="button" className="ww-secondary ww-favorite-remove" aria-label={'Remove saved '+p.name} title="Remove favorite" onClick={()=>{if(window.confirm('Remove this favorite?'))onRemove(p.id);}}><FiTrash2 aria-hidden="true"/></button>
  </div>
  <h5>{p.name}</h5><p className="ww-event-location"><FiMapPin aria-hidden="true"/><span>{p.address||'Street address unavailable'}</span></p>
  {dates&&<small className="ww-favorite-date"><FiCalendar aria-hidden="true"/>Listed dates: {dates}</small>}
  <div className="ww-favorite-actions">
   <a href={p.url||'https://www.google.com/search?q='+encodeURIComponent([p.name,p.address].filter(Boolean).join(' '))} target="_blank" rel="noreferrer"><FiInfo aria-hidden="true"/>{p.url?'Details':'Search details'}</a>
   {(p.address||(Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)))&&<a href={directions(p)} target="_blank" rel="noreferrer"><FiMapPin aria-hidden="true"/>Directions</a>}
  </div>
  <details className="ww-favorite-plan" onToggle={event=>{if(event.currentTarget.open)findDays();}}>
   <summary>Find a trip day<span className="sr-only"> for {p.name}</span></summary>
   {matching.length?<><p className="ww-small">Open a matching day, then decide whether to add it.</p><ul>{matching.map(({id,name,date})=>
    <li key={id}><Link to={'/trip/pip/'+encodeURIComponent(id)+'?date='+date} state={{favoriteId:p.id}}>Open {name} · {date}</Link></li>)}</ul></>:
    <p className="ww-small">No matching day in your current trips. <Link to="/trip#trip-plans">Find or make a trip</Link>.</p>}
  </details>
 </article>;
}
export default function TripFavorites({places,onRemove}: {places:SavedPlace[]; onRemove:(id:string)=>void}){
 const groups=useMemo(()=>groupFavoriteCities(places),[places]);
 const entries=useMemo(()=>new Map(groups.map(group=>[group.key,favoriteTripEntry(group)])),[groups]);
 const route=useLocation(),panel=useRef<HTMLElement>(null);
 useEffect(()=>{
  if(route.hash!=='#trip-favorites')return;
  panel.current?.focus({preventScroll:true});
  panel.current?.scrollIntoView({block:'start'});
 },[route.hash,route.key]);
 const [city,setCity]=useState('all'),[kind,setKind]=useState('all');
 const cityFilter=groups.some(group=>group.key===city)?city:'all';
 const visible=groups.filter(group=>cityFilter==='all'||group.key===cityFilter)
  .map(group=>({...group,places:group.places.filter(place=>kind==='all'||place.kind===kind)}))
  .filter(group=>group.places.length);
 return <section ref={panel} className="ww-panel ww-trip-panel" id="trip-favorites" aria-label="Saved places" tabIndex={-1}>
  <h2 className="ww-section-title">Places you’ve saved</h2>
  {places.length?<><p className="ww-small">Favorites are ideas for later. If you have a saved place with a map pin, you can start a trip from its city.</p><div className="ww-favorite-filters">
   <label>City <select aria-label="Favorite city" value={cityFilter} onChange={e=>setCity(e.target.value)}>
    <option value="all">All cities</option>{groups.map(group=><option key={group.key} value={group.key}>{group.label}</option>)}
   </select></label>
   <label>Type <select aria-label="Favorite type" value={kind} onChange={e=>setKind(e.target.value)}>
    <option value="all">All types</option><option value="food">Food</option><option value="attraction">Attractions</option><option value="event">Events</option>
   </select></label>
  </div></>:<div className="ww-trip-empty"><p>Something catch your eye? Tap Save while exploring.</p><Link to="/attractions">Explore attractions</Link> · <Link to="/attractions?view=food">Find food</Link> · <Link to="/events">See events</Link></div>}
  {places.length>0&&!visible.length&&<p className="ww-small" role="status">No favorites match these filters.</p>}
  <ScrollablePanel label="Favorite city groups" initialItems={4} resetKey={cityFilter+':'+kind} mobileOnly>{groupFavoriteCountries(visible).map(country=><section key={country.key} className="ww-favorite-country" aria-label={country.label}>
   <h3 className="ww-favorite-country-title">{country.label}</h3>
   {country.cities.map(group=>{
    const entry=entries.get(group.key);
    return <section key={group.key} data-scroll-item className="ww-favorite-city-group" aria-label={group.label}>
    <div className="ww-favorite-city-head">
     <div className="ww-favorite-city-heading"><h4>{group.name}</h4><span aria-hidden="true">{group.places.length}</span></div>
     {entry&&entry.places.length>0&&<Link className="ww-secondary ww-favorite-plan-link" to="/trip#trip-starter" state={{favoriteCityGroup:group.key}} aria-label={'Plan from Favorites in '+entry.destination}>Plan from Favorites</Link>}
    </div>
    {group.key===OTHER_CITY&&<p className="ww-small">Saved places without a clear city.</p>}
    {group.places.length>3?<details className="ww-favorite-city-disclosure" key={cityFilter+':'+kind} open={cityFilter===group.key||kind!=='all'}>
     <summary>{group.places.length} saved places in {group.name}</summary>
     <ScrollablePanel label={group.name+' saved places'} initialItems={3} mobileOnly><div className="ww-favorite-city-items">{group.places.map(p=><FavoriteCard key={p.id} place={p} onRemove={onRemove}/>)}</div></ScrollablePanel>
    </details>:group.places.map(p=><FavoriteCard key={p.id} place={p} onRemove={onRemove}/>)}
   </section>;})}
  </section>)}</ScrollablePanel>
 </section>;
}
