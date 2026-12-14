import React,{useEffect,useMemo,useState} from 'react';
import type {ReactNode} from 'react';
import type {EventCity,GuidePlace} from '../../utils/eventCities.mjs';
import {fetchCityAttractions,fetchNearbyCities,mergeNearbyCities} from '../../utils/eventCities.mjs';
import {FiInfo,FiGlobe,FiMapPin} from 'react-icons/fi';
import {distanceKm} from '../../utils/discovery.mjs';
import {curatedAttractions,mergeRecommendations} from '../../utils/curatedCityGuide.mjs';
import {safeLink} from '../../utils/mapData.mjs';
import {placeItem} from '../../utils/tripPlan.mjs';
import {SavePlace} from './TripContext';
import EventArtwork from './EventArtwork';
const key=(c: EventCity | null)=>c?c.lat.toFixed(4)+','+c.lng.toFixed(4):'';
function AttractionPhoto({place}: {place: GuidePlace}){const [broken,setBroken]=useState(false),photo=place.guidePhoto,url=safeLink(photo?.url);return url&&!broken?<figure className="ww-guide-photo"><img className="ww-city-guide-photo" src={url} alt={place.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setBroken(true)}/><figcaption className="ww-small"><a href={safeLink(photo!.source)!} target="_blank" rel="noreferrer">{photo!.author}</a> · {photo!.licenseUrl?<a href={safeLink(photo!.licenseUrl)!} target="_blank" rel="noreferrer">{photo!.license}</a>:photo!.license}</figcaption></figure>:<EventArtwork event={{title:place.name,category:place.kind||'tourism'}}/>;}
function AttractionActions({place,city}: {place: GuidePlace; city: EventCity}){
 const guide=safeLink(place.guideUrl),website=safeLink(place.officialWebsite||place.website);
 const map='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(place.name+' '+city.name);
 return <div className="ww-event-actions ww-card-action-row" aria-label="Attraction links">{guide&&<a href={guide} target="_blank" rel="noreferrer" aria-label="Visitor guide"><FiInfo aria-hidden="true"/><span>Guide</span></a>}{website&&<a href={website} target="_blank" rel="noreferrer" aria-label="Visit website"><FiGlobe aria-hidden="true"/><span>Website</span></a>}<a href={map} target="_blank" rel="noreferrer" aria-label="Find on map"><FiMapPin aria-hidden="true"/><span>Map</span></a><SavePlace item={placeItem({...place,website:place.officialWebsite||place.website||place.guideUrl},'attraction')}/></div>;
}
function Guide({city,label,children,remove,compact=false,empty}: {city: EventCity | null; label: string; children?: ReactNode; remove?: () => void; compact?: boolean; empty?: ReactNode}){
 const [state,setState]=useState<{cityKey:string;loading:boolean;places: GuidePlace[];error:boolean}>({cityKey:'',loading:true,places:[],error:false}),[retry,setRetry]=useState(0),[expanded,setExpanded]=useState(false);
 const currentKey=key(city),fallback=useMemo<GuidePlace[]>(()=>city?curatedAttractions(city):[],[city]);
 const display=state.cityKey===currentKey?state:{loading:!fallback.length,places:fallback,error:false};
 useEffect(()=>{if(!city||(compact&&!expanded))return;const c=new AbortController();const timer=setTimeout(()=>c.abort('timeout'),26000);setState({cityKey:currentKey,loading:!fallback.length,places:fallback,error:false});fetchCityAttractions(city,c.signal).then(d=>{if(!c.signal.aborted)setState({cityKey:currentKey,loading:false,places:mergeRecommendations(fallback,d),error:false});}).catch(()=>{if(!c.signal.aborted||c.signal.reason==='timeout')setState({cityKey:currentKey,loading:false,places:fallback,error:!fallback.length});}).finally(()=>clearTimeout(timer));return()=>{clearTimeout(timer);c.abort();};},[city,retry,currentKey,fallback,compact,expanded]);
 const recommendations=city&&<><p className="ww-small">{display.loading?'Recommended places to visit':display.places.length+' recommended places'+(display.places.length<5?' · more results may be unavailable':'')}</p>{display.places.some(p=>Number.isFinite(p.recentViews))&&<p className="ww-small">Sorted by recent online article interest where available.</p>}{display.loading?<p role="status">Finding lovely places to visit…</p>:display.error?<div role="alert"><p>We couldn’t find places right now. Try again or choose another city.</p><button type="button" className="ww-map-btn" onClick={()=>setRetry(v=>v+1)}>Retry</button></div>:<>{!display.places.length&&<p>No attractions found yet. Try another city.</p>}{display.places.map(p=><article className="ww-event-card" key={currentKey+':'+p.id}><AttractionPhoto place={p}/><h3>{p.name}</h3>{(p.summary||p.description)&&<p>{p.summary||p.description}</p>}<p className="ww-event-location"><FiMapPin aria-hidden="true"/><span>{p.address||city.name}</span></p><div className="ww-event-tags"><span>{p.kind?.replaceAll('_',' ')||'Attraction'}</span>{p.admission==='free'?<span>Free admission</span>:p.admission==='paid'?<span className="ww-paid">🎟 Paid admission</span>:<span>Check admission</span>}</div><AttractionActions place={p} city={city}/></article>)}</>}<a className="ww-event-more" href={'https://www.google.com/search?q='+encodeURIComponent(city.name+' official tourism attractions')} target="_blank" rel="noreferrer">More things to do</a></>;
 return <section className="ww-panel ww-event-column" aria-label={label+' attractions'}>
  <div className="ww-event-city-head"><div><span className="ww-kicker">{label}</span><h2>{city?.name||(empty?'No favorite city yet':'Choose a city')}</h2></div>
   {remove&&city&&<button type="button" className="ww-map-btn" aria-label="Remove favorite city" onClick={remove}>×</button>}
  </div>
  {children}
  {!city?empty:compact?<details className="mt-3" onToggle={event=>setExpanded(event.currentTarget.open)}>
   <summary className="ww-secondary cursor-pointer py-3">View recommended places</summary>
   {expanded&&recommendations}
  </details>:recommendations}
 </section>;
}
export function NearbyCityGuide({primary,compact}: {primary: EventCity; compact?: boolean}){
 const [remote,setRemote]=useState<unknown[]>([]),[selected,setSelected]=useState(''),[loading,setLoading]=useState(false);
 useEffect(()=>{if(!primary)return;const c=new AbortController();setRemote([]);setSelected('');setLoading(true);const timer=setTimeout(()=>c.abort('timeout'),10000);fetchNearbyCities(primary,c.signal).then(rows=>{if(!c.signal.aborted)setRemote(rows);}).catch(()=>{}).finally(()=>{clearTimeout(timer);if(!c.signal.aborted||c.signal.reason==='timeout')setLoading(false);});return()=>{clearTimeout(timer);c.abort();};},[primary]);
 const choices=useMemo(()=>{const rows=mergeNearbyCities(primary,remote);if(primary?.name==='Melbourne'){const priority=['Geelong','Ballarat','Bendigo','Torquay'];return [...rows].sort((a,b)=>(priority.includes(a.name)?priority.indexOf(a.name):99)-(priority.includes(b.name)?priority.indexOf(b.name):99));}return rows;},[primary,remote]),city=choices.find(c=>key(c)===selected)||choices[0]||null;
 return <Guide city={city} label="NEARBY CITY" compact={compact}><label className="ww-event-filter">Choose a nearby city<select aria-label="Nearby city" value={key(city)} onChange={e=>setSelected(e.target.value)} disabled={!choices.length}><option value="" disabled>{loading?'Finding nearby cities…':'Choose a city'}</option>{primary&&choices.map(c=><option key={key(c)} value={key(c)}>{c.name} · {Math.round(distanceKm(primary,c))} km</option>)}</select></label>{loading&&<small>Looking for more nearby cities…</small>}{!loading&&!choices.length&&<p>Nearby towns are unavailable for this location. Search for a different travel city above.</p>}</Guide>;
}
export function FavoriteCityGuide({city,remove,findCity,compact}: {city: EventCity | null; remove: () => void; findCity: () => void; compact?: boolean}){
 return <Guide key={key(city)+':'+Boolean(compact)} city={city} label="YOUR FAVORITE CITY" remove={remove} compact={compact}
  empty={<><p className="ww-small mt-2">Search for a city, then choose Add favorite city to keep it here.</p>
   <button type="button" className="ww-secondary mt-3" onClick={findCity}>Find a favorite city</button></>}/>;
}


export function TravelCityFallback({city}: {city: EventCity}){
 const [state,setState]=useState<{places:GuidePlace[];loading:boolean}>({places:[],loading:true});
 useEffect(()=>{if(!city)return;const c=new AbortController(),fallback=curatedAttractions(city);const timer=setTimeout(()=>c.abort('timeout'),26000);setState({places:fallback,loading:true});fetchCityAttractions(city,c.signal).then(rows=>{if(!c.signal.aborted)setState({places:mergeRecommendations(fallback,rows),loading:false});}).catch(()=>{if(!c.signal.aborted||c.signal.reason==='timeout')setState({places:fallback,loading:false});}).finally(()=>clearTimeout(timer));return()=>{clearTimeout(timer);c.abort();};},[city]);
 return <div className="ww-event-fallback"><h3>Other things to do</h3><p className="ww-small">Local attractions, not scheduled events. Check opening hours before visiting.</p>{state.loading&&!state.places.length&&<p role="status">Finding local recommendations…</p>}{!state.loading&&!state.places.length&&<p className="ww-small">Recommendations are unavailable right now. Explore the local calendar below.</p>}{state.places.slice(0,5).map(p=><article className="ww-event-card" key={p.id}><AttractionPhoto place={p}/><h3>{p.name}</h3>{(p.summary||p.description)&&<p>{p.summary||p.description}</p>}<p className="ww-event-location"><FiMapPin aria-hidden="true"/><span>{p.address||city.name}</span></p><div className="ww-event-tags"><span>Attraction</span><span>{p.admission==='free'?'Free admission':p.admission==='paid'?'Paid admission':'Check admission'}</span></div><AttractionActions place={p} city={city}/></article>)}</div>;
}
