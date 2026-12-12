import {useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import {FiCalendar,FiInfo,FiMapPin,FiTrash2} from 'react-icons/fi';
import {groupFavoriteCities,groupFavoriteCountries,OTHER_CITY} from '../../utils/favoriteCities.mjs';
import type {SavedPlace} from '../../utils/tripPlan.mjs';

const labels={food:'Food',attraction:'Attraction',event:'Event'};
const directions=(p: SavedPlace)=>'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)?p.latitude+','+p.longitude:[p.name,p.address].filter(Boolean).join(' '));
function FavoriteCard({place:p,onRemove}: {place:SavedPlace; onRemove:(id:string)=>void}){
 return <article className="ww-favorite-card">
  <div className="ww-favorite-top"><small>{labels[p.kind]}{p.admission==='free'?' · Free admission':p.admission==='paid'?' · Paid admission':''}</small>
   <button type="button" className="ww-secondary ww-favorite-remove" aria-label={'Remove saved '+p.name} title="Remove favorite" onClick={()=>{if(window.confirm('Remove this favorite?'))onRemove(p.id);}}><FiTrash2 aria-hidden="true"/></button>
  </div>
  <h5>{p.name}</h5><p className="ww-event-location"><FiMapPin aria-hidden="true"/><span>{p.address||'Street address unavailable'}</span></p>
  {p.start&&<small className="ww-favorite-date"><FiCalendar aria-hidden="true"/>{p.start}{p.end&&p.end!==p.start?' – '+p.end:''}</small>}
  <div className="ww-favorite-actions">
   <a href={p.url||'https://www.google.com/search?q='+encodeURIComponent([p.name,p.address].filter(Boolean).join(' '))} target="_blank" rel="noreferrer"><FiInfo aria-hidden="true"/>{p.url?'Details':'Search details'}</a>
   {(p.address||(Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)))&&<a href={directions(p)} target="_blank" rel="noreferrer"><FiMapPin aria-hidden="true"/>Directions</a>}
  </div>
 </article>;
}
export default function TripFavorites({places,onRemove}: {places:SavedPlace[]; onRemove:(id:string)=>void}){
 const groups=useMemo(()=>groupFavoriteCities(places),[places]);
 const [city,setCity]=useState('all'),[kind,setKind]=useState('all');
 const cityFilter=groups.some(group=>group.key===city)?city:'all';
 const visible=groups.filter(group=>cityFilter==='all'||group.key===cityFilter)
  .map(group=>({...group,places:group.places.filter(place=>kind==='all'||place.kind===kind)}))
  .filter(group=>group.places.length);
 return <section className="ww-panel ww-trip-panel" id="trip-favorites" aria-label="Saved places" tabIndex={-1}>
  <h2>Places you’ve saved</h2>
  {places.length?<div className="ww-favorite-filters">
   <label>City <select aria-label="Favorite city" value={cityFilter} onChange={e=>setCity(e.target.value)}>
    <option value="all">All cities</option>{groups.map(group=><option key={group.key} value={group.key}>{group.label}</option>)}
   </select></label>
   <label>Type <select aria-label="Favorite type" value={kind} onChange={e=>setKind(e.target.value)}>
    <option value="all">All types</option><option value="food">Food</option><option value="attraction">Attractions</option><option value="event">Events</option>
   </select></label>
  </div>:<div className="ww-trip-empty"><p>Something catch your eye? Tap Save while exploring.</p><Link to="/attractions">Explore attractions</Link> · <Link to="/attractions?view=food">Find food</Link> · <Link to="/events">See events</Link></div>}
  {places.length>0&&!visible.length&&<p className="ww-small" role="status">No favorites match these filters.</p>}
  {groupFavoriteCountries(visible).map(country=><section key={country.key} className="ww-favorite-country" aria-label={country.label}>
   <h3 className="ww-favorite-country-title">{country.label}</h3>
   {country.cities.map(group=><section key={group.key} className="ww-favorite-city-group" aria-label={group.label}>
    <div className="ww-favorite-city-head"><h4>{group.name}</h4><span aria-hidden="true">{group.places.length}</span></div>
    {group.key===OTHER_CITY&&<p className="ww-small">Saved places without a clear city.</p>}
    {group.places.map(p=><FavoriteCard key={p.id} place={p} onRemove={onRemove}/>)}
   </section>)}
  </section>)}
 </section>;
}
