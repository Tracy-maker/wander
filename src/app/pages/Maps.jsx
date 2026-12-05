import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {SavePlace} from '../components/TripContext';
import {placeItem,weatherPreference,weatherOrder} from '../../utils/tripPlan.mjs';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {describeWeather} from '../../utils/weatherData.mjs';
import Map from '../components/Map/Map';
import '../../wander.css';
import { DEFAULT_CENTER, coordinate, safeLink } from '../../utils/mapData.mjs';
import { CUISINES, rankPlaces, fetchGlobalPlaces, mapsSearchLink } from '../../utils/discovery.mjs';
import {admission,guidePlaces,directionsLink,photoSearchLink} from '../../utils/attractionGuide.mjs';
import { placesConfigured, searchCities, searchPlaces } from '../../utils/mapProviders.mjs';

const button='ww-map-btn disabled:opacity-50';
const field='ww-map-input';
function AttractionPhoto({place}){
 const [failed,setFailed]=useState(false);const photo=place.guidePhoto;const url=safeLink(photo?.url)||safeLink(place.photo?.images?.large?.url);
 useEffect(()=>setFailed(false),[url]);
 return url&&!failed?<figure className="ww-guide-photo"><img src={url} alt={place.name} loading="lazy" onError={()=>setFailed(true)}/>{photo?<figcaption>Photo: <a href={photo.source} target="_blank" rel="noreferrer">{photo.author}</a> · {photo.licenseUrl?<a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>:photo.license}</figcaption>:<figcaption>Provider photo</figcaption>}</figure>:<div className="ww-photo-unavailable"><span>⌖</span><small>No verified photo available</small><a href={photoSearchLink(place)} target="_blank" rel="noreferrer">View place and photos ↗</a></div>;
}
export default function Maps({mode='restaurants'}) {
  const type=mode;const attractions=mode==='attractions';
  const [target,setTarget]=useState(DEFAULT_CENTER);
  const [center,setCenter]=useState(DEFAULT_CENTER);
  const [searchOrigin,setSearchOrigin]=useState(DEFAULT_CENTER);
  const [userLocation,setUserLocation]=useState(null);
  const [locationLabel,setLocationLabel]=useState('Melbourne (default area)');
  const [locationStatus,setLocationStatus]=useState('Use current location or search for a city.');
  const [locating,setLocating]=useState(false);
  const [query,setQuery]=useState('');
  const [cities,setCities]=useState([]);
  const [searching,setSearching]=useState(false);
  const [cityError,setCityError]=useState('');
  const [cuisine,setCuisine]=useState('');
  const [sort,setSort]=useState(attractions?'free':'recommended');
  const [weather,setWeather]=useState(null);const [weatherAware,setWeatherAware]=useState(true);
  const [cost,setCost]=useState('all');const [radius,setRadius]=useState(10);
  const [rating,setRating]=useState('');
  const [places,setPlaces]=useState([]);
  const [selected,setSelected]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [hasSearched,setHasSearched]=useState(false);
  const [searchedArea,setSearchedArea]=useState(null);
  const placesRequest=useRef(null), cityRequest=useRef(null), geoRequest=useRef(0), cards=useRef({});
  const mounted=useRef(false);
  const initialised=useRef(false);
  const preference=weatherAware?weatherPreference(weather):'neutral';
  const visible=useMemo(()=>attractions?weatherOrder(guidePlaces(places,searchedArea||searchOrigin,{rating,sort,cost,radius}),['free','recommended'].includes(sort)?preference:'neutral',sort==='free'):rankPlaces(places,searchedArea||searchOrigin,{cuisine,rating,sort}),[attractions,places,searchedArea,searchOrigin,cuisine,rating,sort,cost,radius,preference]);
  useEffect(()=>{if(!attractions||!searchedArea)return;const c=new AbortController();setWeather(null);const timer=setTimeout(()=>c.abort(),10000);fetchWeather(searchedArea,c.signal).then(w=>{if(!c.signal.aborted)setWeather(w);}).catch(()=>{}).finally(()=>clearTimeout(timer));return()=>{clearTimeout(timer);c.abort();};},[attractions,searchedArea]);
  const historical=places.some(p=>p.historical);
  const load=useCallback(async (point,category,food='')=>{
    placesRequest.current?.abort();
    const controller=new AbortController(); placesRequest.current=controller;
    setBusy(true); setError(''); setPlaces([]); setSelected(null); setHasSearched(true); setSearchedArea(point);
    const timer=setTimeout(()=>controller.abort('timeout'),35000);
    try { let result;try{result=await fetchGlobalPlaces(category,point,food,controller.signal);}catch(e){if(controller.signal.aborted)throw e;}if(!result?.length)result=await searchPlaces(category,point,controller.signal);if(placesRequest.current===controller&&!controller.signal.aborted)setPlaces(result); }
    catch(err){if(placesRequest.current===controller && (!controller.signal.aborted || controller.signal.reason==='timeout')) setError(controller.signal.reason==='timeout'?'This search is taking a little longer. Please try again.':'We couldn’t load places right now. Try again or open the map link.');}
    finally {clearTimeout(timer);if(placesRequest.current===controller) setBusy(false);}
  },[]);
  const clearResults=useCallback(()=>{
    placesRequest.current?.abort(); placesRequest.current=null; setBusy(false);setPlaces([]);setSelected(null);setHasSearched(false);setSearchedArea(null);setError('');
  },[]);
  const locate=useCallback(()=>{
    const request=++geoRequest.current;
    cityRequest.current?.abort(); cityRequest.current=null; setSearching(false);setCities([]);
    if(!navigator.geolocation){setLocationStatus('Geolocation is unavailable. Showing the default area; search for any city.');return;}
    setLocating(true); setLocationStatus('Finding your location…');
    navigator.geolocation.getCurrentPosition(position=>{
      if(!mounted.current || request!==geoRequest.current)return;
      setLocating(false);
      const p=coordinate(position.coords.latitude,position.coords.longitude);
      if(!p){setLocationStatus('Invalid location. Search for a city instead.');return;}
      clearResults();setUserLocation(p);setTarget(p);setCenter(p);setLocationLabel('Current location');setSearchOrigin(p);setLocationStatus('Location found. Loading nearby places automatically.');
    },err=>{
      if(!mounted.current || request!==geoRequest.current)return;
      setLocating(false);setLocationStatus(err.code===1?'Location permission denied. Showing the selected area; search for any city.':'Location unavailable or timed out. Showing the selected area.');
    },{enableHighAccuracy:false,timeout:10000,maximumAge:60000});
  },[clearResults]);
  useEffect(()=>{
    mounted.current=true;
    // StrictMode repeats effect setup in development; do not invalidate its first callback.
    if(!initialised.current){initialised.current=true;locate();}
    return ()=>{mounted.current=false;placesRequest.current?.abort();cityRequest.current?.abort();};
  },[locate]);
  useEffect(()=>{load(searchOrigin,type,cuisine);return()=>{placesRequest.current?.abort();};},[searchOrigin,type,cuisine,load]);
  const onMove=useCallback(p=>{const valid=coordinate(p.lat,p.lng);if(valid)setCenter(valid);},[]);
  function chooseCity(city){
    ++geoRequest.current;clearResults();setLocating(false);setTarget({lat:city.lat,lng:city.lng});setCenter({lat:city.lat,lng:city.lng});setLocationLabel(city.label);setSearchOrigin({lat:city.lat,lng:city.lng});setLocationStatus('Area selected. Loading nearby places automatically.');setCities([]);
  }
  async function findCity(event){
    event.preventDefault();cityRequest.current?.abort();const c=new AbortController();cityRequest.current=c;
    setSearching(true);setCityError('');setCities([]);
    const timer=setTimeout(()=>c.abort('timeout'),12000);
    try{const result=await searchCities(query,c.signal);if(cityRequest.current!==c || c.signal.aborted)return;if(result.length===1)chooseCity(result[0]);else if(result.length)setCities(result);else setCityError('No city found. Try another name or enter latitude, longitude (for example -37.81, 144.96).');}
    catch(e){if(cityRequest.current===c && (!c.signal.aborted || c.signal.reason==='timeout'))setCityError(c.signal.reason==='timeout'?'City search timed out.':e.message);}
    finally{clearTimeout(timer);if(cityRequest.current===c)setSearching(false);}
  }
  function selectMarker(id){setSelected(id);cards.current[id]?.scrollIntoView({behavior:'smooth',block:'nearest'});}
  const moved=searchedArea && (Math.abs(center.lat-searchedArea.lat)>0.002 || Math.abs(center.lng-searchedArea.lng)>0.002);
  return <main className="ww-page ww-explore">
    <header className="ww-heading max-w-7xl mx-auto"><div><span className="ww-kicker">{attractions?'EXPLORE THE WORLD':'FOOD & DINING'}</span><h1>{attractions?'Find a little wonder.':'A taste of somewhere.'}</h1><p>{attractions?'Find nearby parks, museums and attractions. Start with free admission, then compare other options.':'Find your favorite food in any city. Choose a cuisine and compare real listings.'}</p></div></header>
    <section className="max-w-7xl mx-auto ww-map-toolbar p-4 mb-4 space-y-3">
      <form onSubmit={findCity} className="flex flex-wrap gap-2"><label className="sr-only" htmlFor="map-city">City or coordinates</label><input id="map-city" className={field+' flex-1 min-w-0'} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search city or latitude, longitude" required/><button className={button} disabled={searching}>{searching?'Searching…':'Search'}</button><button type="button" className={button} disabled={locating} onClick={locate}>{locating?'Locating…':'Current Location'}</button></form>
      {cityError&&<p role="alert" className="text-red-700 text-sm">{cityError}</p>}
      {cities.length>0&&<ul className="border rounded-lg divide-y">{cities.map(c=><li key={c.label}><button className="w-full text-left p-3 hover:bg-blue-50" onClick={()=>chooseCity(c)}>{c.label}</button></li>)}</ul>}
      <p role="status" className="text-sm text-gray-700">{locationStatus}</p>
      <p className="text-xs text-gray-500">Map area: {locationLabel} · {center.lat.toFixed(4)}, {center.lng.toFixed(4)}. Searches use the area shown on the map.</p>
      <div className="flex flex-wrap items-end gap-3">{!attractions&&<label className="text-sm">Cuisine<select aria-label="Cuisine" className={field+' block mt-1'} value={cuisine} onChange={e=>{setCuisine(e.target.value);setSelected(null);}}>{CUISINES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}{attractions&&<><label className="text-sm">Admission<select aria-label="Admission" className={field+' block mt-1'} value={cost} onChange={e=>setCost(e.target.value)}><option value="all">All admission types</option><option value="free">Free only</option><option value="paid">Paid only</option><option value="unknown">Price not confirmed</option></select></label><label className="text-sm">Distance<select aria-label="Distance radius" className={field+' block mt-1'} value={radius} onChange={e=>setRadius(Number(e.target.value))}><option value={2}>Within 2 km</option><option value={5}>Within 5 km</option><option value={10}>Within 10 km</option></select></label></>}<label className="text-sm">Sort by<select aria-label="Sort by" className={field+' block mt-1'} value={sort} onChange={e=>setSort(e.target.value)}>{attractions&&<option value="free">Free first</option>}<option value="recommended">Recommended</option><option value="rating">Highest rated</option><option value="distance">Nearest first</option></select></label><label className="text-sm">Rating<select aria-label="Rating" className={field+' block mt-1'} value={rating} onChange={e=>{setRating(e.target.value);setSelected(null);}}><option value="">All (including unrated)</option><option value="3">3.0 and above</option><option value="4">4.0 and above</option><option value="4.5">4.5 and above</option></select></label><button className={button} disabled={busy} onClick={()=>load(center,type,cuisine)}>{busy?'Loading…':'Search this area'}</button></div>
      {!placesConfigured&&<p role="status" className="text-amber-800 text-sm">Local listings are temporarily unavailable. Try another area.</p>}
      {attractions&&<div className="ww-weather-discovery"><label><input type="checkbox" checked={weatherAware} onChange={e=>setWeatherAware(e.target.checked)}/> Match today's weather</label><p>{weather?describeWeather(weather.current.code).label+' · '+Math.round(weather.current.temperature)+'°C. '+(preference==='indoor'?'Indoor places get priority.':preference==='outdoor'?'Outdoor places get priority.':'Explore at your own pace.'):'Weather is not available yet. You can still explore.'}</p></div>}{moved&&<p className="text-blue-800 text-sm">Map moved. Search this area to refresh the listings.</p>}
    </section>
    <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-5 gap-4"><div className="lg:col-span-3 lg:order-2"><Map target={target} onMove={onMove} userLocation={userLocation} places={visible} selectedId={selected} onSelect={selectMarker}/></div><section aria-label="Nearby places" className="lg:col-span-2 lg:order-1 bg-white ww-place-list p-4 lg:h-[72vh] overflow-y-auto"><h2 className="text-xl font-semibold mb-3">{attractions?'Things to do nearby':'Nearby places'}</h2><p className="text-xs text-gray-500 mb-3">{sort==='free'?'Free admission first, then unconfirmed and paid places. Within each group, use available ratings, landmark details and distance.':sort==='distance'?'Sorted by distance from the searched area.':'Ranked using actual ratings and review counts when available; unrated places use distance'+(attractions?' and landmark information':'')+'. Ratings are shown when available.'}</p><p className="text-sm text-gray-600 mb-3">Discover places automatically or search any city. <a className="underline text-blue-700" href={mapsSearchLink(center,type,cuisine)} target="_blank" rel="noreferrer">See more on Google Maps</a></p>{busy&&<p role="status">Loading places…</p>}{error&&<div role="alert" className="text-red-700"><p>{error}</p><button className={button+' mt-2'} onClick={()=>load(center,type,cuisine)}>Retry search</button></div>}{!busy&&!error&&<p className="text-sm text-gray-600 mb-3">{hasSearched?`${visible.length} matching places`:'Choose a location and search this area.'}</p>}{!busy&&!error&&hasSearched&&!visible.length&&<p>{attractions?'Nothing matches these filters yet. Try a larger area or choose all admission types.':'No places match the selected area and rating.'}</p>}{historical&&<p className="text-sm bg-amber-50 rounded-lg p-3 mb-3">Live restaurant data is unavailable or empty. Showing official City of Melbourne 2024 census records; these are historical, so verify the business is still open and check its hours. <a className="underline" href="https://data.melbourne.vic.gov.au/explore/dataset/cafes-and-restaurants-with-seating-capacity/" target="_blank" rel="noreferrer">Dataset</a></p>}{visible.map((p,index)=><article key={p.id} ref={el=>{cards.current[p.id]=el;}} className={'border rounded-lg mb-3 p-3 '+(p.id===selected?'border-blue-600 bg-blue-50':'border-gray-200')}><button aria-label={p.name} className="text-left font-semibold text-lg text-blue-800" onClick={()=>{setSelected(p.id);setTarget({lat:p.latitude,lng:p.longitude});}}><span className="ww-rank" aria-hidden="true">{index+1}</span><span className="sr-only"> </span>{p.name}</button>{attractions?<AttractionPhoto place={p}/>:p.photo?.images?.large?.url&&safeLink(p.photo.images.large.url)&&<img src={safeLink(p.photo.images.large.url)} alt={p.name} loading="lazy" className="w-full h-32 object-cover rounded mt-2"/>}{attractions&&<><div className="ww-admission-line"><span className={'ww-admission ww-admission-'+admission(p.admission)}>{p.admission==='free'?'Free admission':p.admission==='paid'?'🎟 Paid admission':'Admission not confirmed'}</span>{p.kind&&<small>{p.kind.replaceAll('_',' ')}</small>}</div>{p.admissionSource&&<small className="ww-small">{p.admissionSource}{p.feeChecked?' · checked '+p.feeChecked:''} · verify before visiting</small>}{p.summary&&<p className="text-sm">{p.summary}</p>}{p.hours&&<p className="text-sm text-gray-600">Listed hours: {p.hours}</p>}</>}<p className="text-sm">{p.rating===null?'Rating unavailable':`${p.rating} / 5`}{p.num_reviews?` · ${p.num_reviews} reviews`:''} · {Number.isFinite(p.distance)?p.distance.toFixed(1)+' km':'Distance unavailable'}</p>{p.address?<p className="text-sm text-gray-600">{p.address}</p>:attractions&&<p className="text-sm text-gray-600">Street address unavailable · {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}</p>}{Array.isArray(p.cuisine)&&p.cuisine.length>0&&<p className="text-sm">{p.cuisine.map(c=>c.name).join(', ')}</p>}{p.phone&&<p className="text-sm">{p.phone}</p>}<div className="flex flex-wrap gap-3 text-blue-700 text-sm mt-2">{safeLink(p.web_url)&&<a href={safeLink(p.web_url)} target="_blank" rel="noreferrer">Tripadvisor</a>}{safeLink(p.website)&&<a href={safeLink(p.website)} target="_blank" rel="noreferrer">{p.source?.includes('Photon')?'Map record':'Website'}</a>}<a href={directionsLink(p,'walking')} target="_blank" rel="noreferrer">Walking directions</a>{attractions&&<><a href={directionsLink(p,'transit')} target="_blank" rel="noreferrer">Public transport</a><a href={directionsLink(p,'driving')} target="_blank" rel="noreferrer">Driving</a></>}</div><SavePlace item={placeItem(p,attractions?'attraction':'food')}/><p className="text-xs text-gray-500 mt-1">Listing: {p.source || 'Local directory'}</p></article>)}</section></div><p className="max-w-7xl mx-auto text-xs text-gray-500 mt-3">Map and open listings: <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Additional place queries: <a className="underline" href="https://overpass.kumi.systems/" target="_blank" rel="noreferrer">Private.coffee (terms and privacy)</a>. Photon/OpenStreetMap keyword results are not a complete directory; ratings are unavailable for these records. Only actual provider ratings are used. Verify admission and opening hours directly. Distances are straight-line estimates; directions open an external route planner.</p>
  </main>;
}
