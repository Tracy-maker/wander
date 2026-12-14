import {useEffect,useMemo,useState} from 'react';
import type {EventCity,GuidePlace} from '../../utils/eventCities.mjs';
import {fetchCityAttractions,fetchNearbyCities,mergeNearbyCities,nearbyGuideAllowed} from '../../utils/eventCities.mjs';
import {FiInfo,FiGlobe,FiMapPin} from 'react-icons/fi';
import {distanceKm} from '../../utils/discovery.mjs';
import {curatedAttractions,mergeRecommendations} from '../../utils/curatedCityGuide.mjs';
import {safeLink} from '../../utils/mapData.mjs';
import {placeItem} from '../../utils/tripPlan.mjs';
import {SavePlace} from './TripContext';
import CompactPager,{pageWindow} from './CompactPager';

const key=(c:EventCity)=>[c.country,c.name,c.lat.toFixed(4),c.lng.toFixed(4)].join(':');
const pageSize=2;

function NearbyPlaces({city}: {city:EventCity}){
 const fallback=useMemo(()=>curatedAttractions(city),[city]);
 const [state,setState]=useState<{loading:boolean;places:GuidePlace[];error:boolean}>(()=>({loading:true,places:fallback,error:false}));
 const [page,setPage]=useState(0),[attempt,retry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  let active=true;
  const timer=setTimeout(()=>controller.abort('timeout'),12000);
  fetchCityAttractions(city,controller.signal).then(data=>{
   if(active&&!controller.signal.aborted)setState({loading:false,places:mergeRecommendations(fallback,data),error:false});
  }).catch(()=>{
   if(active)setState({loading:false,places:fallback,error:!fallback.length});
  }).finally(()=>clearTimeout(timer));
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[city,fallback,attempt]);
 const {places,loading,error}=state,{start,end}=pageWindow(page,pageSize,places.length);
 return <div className="ww-nearby-guide-places">
  {loading&&!places.length&&<p className="ww-small" role="status">Finding places to visit…</p>}
  {!loading&&!places.length&&(error?<div role="status"><p className="ww-small">Places are temporarily unavailable.</p>
   <button type="button" className="ww-secondary" onClick={()=>{setState({loading:true,places:fallback,error:false});retry(attempt+1);}}>Retry</button></div>:<p className="ww-small">No places listed for this city yet.</p>)}
  {places.length>0&&<ul>{places.slice(start,end).map(place=>{
   const guide=safeLink(place.guideUrl),website=safeLink(place.officialWebsite||place.website);
   const map='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(place.name+' '+city.name);
   return <li key={place.id}><article className="ww-event-card">
    <h4>{place.name}</h4>
    {(place.address||place.kind)&&<p className="ww-small">{place.address||place.kind?.replaceAll('_',' ')}</p>}
    <div className="ww-event-actions ww-card-action-row" aria-label="Attraction links">
     {guide&&<a href={guide} target="_blank" rel="noreferrer" aria-label="Visitor guide"><FiInfo aria-hidden="true"/><span>Guide</span></a>}
     {website&&website!==guide&&<a href={website} target="_blank" rel="noreferrer" aria-label="Visit website"><FiGlobe aria-hidden="true"/><span>Website</span></a>}
     <a href={map} target="_blank" rel="noreferrer" aria-label="Find on map"><FiMapPin aria-hidden="true"/><span>Map</span></a>
     <SavePlace item={placeItem({...place,website:website||guide},'attraction')}/>
    </div>
   </article></li>;
  })}</ul>}
  <CompactPager page={page} pageSize={pageSize} total={places.length} label="Nearby places pages" previousLabel="Previous nearby places" nextLabel="Next nearby places" onPageChange={setPage}/>
 </div>;
}

export function NearbyCityGuide({primary}: {primary:EventCity}){
 const [remote,setRemote]=useState<unknown[]>([]),[selected,setSelected]=useState('');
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
 const city=choices.find(c=>key(c)===selected)||choices[0];
 if(!city)return null;
 return <aside className="ww-calendar-nearby" aria-label="NEARBY CITY attractions">
  <div className="ww-event-city-head"><div><span className="ww-kicker">Nearby City</span><h2>{city.name}</h2></div></div>
  {choices.length>1&&<label className="ww-event-filter"><span className="sr-only">Nearby city</span><select aria-label="Nearby city" value={key(city)} onChange={e=>setSelected(e.target.value)}>
   {choices.map(c=><option key={key(c)} value={key(c)}>{c.name} · {Math.round(distanceKm(primary,c))} km</option>)}
  </select></label>}
  <NearbyPlaces city={city} key={key(city)}/>
 </aside>;
}
