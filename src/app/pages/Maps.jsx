import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PlaceIllustration from '../components/PlaceIllustration';
import {SavePlace} from '../components/TripContext';
import {placeItem,weatherPreference,weatherOrder} from '../../utils/tripPlan.mjs';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {describeWeather} from '../../utils/weatherData.mjs';
import Map from '../components/Map/Map';
import '../../wander.css';
import { DEFAULT_CENTER, coordinate, safeLink } from '../../utils/mapData.mjs';
import { CUISINES, rankPlaces, fetchGlobalPlaces, mapsSearchLink, ratingOptions, matchesCuisine, placePhotoCandidates, prioritizePlacePhotos } from '../../utils/discovery.mjs';
import {admission,guidePlaces,directionsLink,photoSearchLink} from '../../utils/attractionGuide.mjs';
import { searchCities, searchPlaces } from '../../utils/mapProviders.mjs';

const button='ww-map-btn disabled:opacity-50';
const field='ww-map-input';
function PlacePhoto({place,attractions,onDetails,failedUrls=[],onPhotoError}){
 const [localFailed,setLocalFailed]=useState([]);
 const candidates=placePhotoCandidates(place);
 const candidate=candidates.find(c=>!localFailed.includes(c.url)&&!failedUrls.includes(c.url));
 const photo=candidate?.credit,url=candidate?.url;
 useEffect(()=>setLocalFailed([]),[place.id]);
 function failed(){if(!url)return;setLocalFailed(previous=>previous.includes(url)?previous:[...previous,url]);onPhotoError?.(place.id,url);}
 return url?<figure className="ww-guide-photo"><button type="button" className="ww-photo-action" aria-label={"Explore "+place.name} onClick={onDetails}><img key={url} src={url} alt={place.name} loading="lazy" onError={failed}/><span aria-hidden="true" className="ww-photo-cta">Explore ↗</span></button>{photo?<figcaption>Photo: <a href={photo.source} target="_blank" rel="noreferrer">{photo.author}</a> · {photo.licenseUrl?<a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>:photo.license}</figcaption>:null}</figure>:<figure className="ww-guide-photo ww-illustrated-photo"><button type="button" className="ww-photo-action" aria-label={"Explore "+place.name} onClick={onDetails}><PlaceIllustration place={place} attractions={attractions}/><span aria-hidden="true" className="ww-photo-cta">Explore ↗</span></button><figcaption><span>Illustration</span><a href={photoSearchLink(place)} target="_blank" rel="noreferrer">See real photos ↗</a></figcaption></figure>;
}
export default function Maps({mode='restaurants'}) {
  const type=mode;const attractions=mode==='attractions';
  const [detailPlace,setDetailPlace]=useState(null);const detailDialog=useRef(null);
  const [target,setTarget]=useState(DEFAULT_CENTER);
  const [center,setCenter]=useState(DEFAULT_CENTER);
  const [searchOrigin,setSearchOrigin]=useState(DEFAULT_CENTER);
  const [userLocation,setUserLocation]=useState(null);
  const [locationLabel,setLocationLabel]=useState('Melbourne');
  const [locationStatus,setLocationStatus]=useState('');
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
  const [failedPhotos,setFailedPhotos]=useState({});
  const reportPhotoError=useCallback((id,url)=>setFailedPhotos(old=>(old[id]||[]).includes(url)?old:{...old,[id]:[...(old[id]||[]),url]}),[]);
  const [selected,setSelected]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [hasSearched,setHasSearched]=useState(false);
  const [searchedArea,setSearchedArea]=useState(null);
  const placesRequest=useRef(null), cityRequest=useRef(null), geoRequest=useRef(0), cards=useRef({});
  const mounted=useRef(false);
  const initialised=useRef(false);
  const preference=weatherAware?weatherPreference(weather):'neutral';
  const eligible=useMemo(()=>attractions?guidePlaces(places,searchedArea||searchOrigin,{cost,radius}):places.filter(p=>matchesCuisine(p,cuisine)),[attractions,places,searchedArea,searchOrigin,cost,radius,cuisine]);
  const ratings=useMemo(()=>ratingOptions(eligible),[eligible]);
  const effectiveRating=ratings.hasRatings?rating:'';
  const effectiveSort=sort==='rating'&&!ratings.hasRatings?'recommended':sort;
  useEffect(()=>{if(!busy){if(!ratings.hasRatings&&rating)setRating('');if(!ratings.hasRatings&&sort==='rating')setSort('recommended');}},[busy,ratings.hasRatings,rating,sort]);
  const ranked=useMemo(()=>attractions?weatherOrder(guidePlaces(places,searchedArea||searchOrigin,{rating:effectiveRating,sort:effectiveSort,cost,radius}),['free','recommended'].includes(effectiveSort)?preference:'neutral',effectiveSort==='free'):rankPlaces(places,searchedArea||searchOrigin,{cuisine,rating:effectiveRating,sort:effectiveSort}),[attractions,places,searchedArea,searchOrigin,cuisine,effectiveRating,effectiveSort,cost,radius,preference]);
  const visible=useMemo(()=>prioritizePlacePhotos(ranked,{sort:effectiveSort,failed:failedPhotos}),[ranked,effectiveSort,failedPhotos]);
  useEffect(()=>{if(!attractions||!searchedArea)return;const c=new AbortController();setWeather(null);const timer=setTimeout(()=>c.abort(),10000);fetchWeather(searchedArea,c.signal).then(w=>{if(!c.signal.aborted)setWeather(w);}).catch(()=>{}).finally(()=>clearTimeout(timer));return()=>{clearTimeout(timer);c.abort();};},[attractions,searchedArea]);
  const historical=places.some(p=>p.historical);
  const load=useCallback(async (point,category,food='')=>{
    placesRequest.current?.abort();
    const controller=new AbortController(); placesRequest.current=controller;
    setBusy(true); setError(''); setPlaces([]);setFailedPhotos({}); setSelected(null); setHasSearched(true); setSearchedArea(point);
    const timer=setTimeout(()=>controller.abort('timeout'),35000);
    try { let result;try{result=await fetchGlobalPlaces(category,point,food,controller.signal);}catch(e){if(controller.signal.aborted)throw e;}if(!result?.length)result=await searchPlaces(category,point,controller.signal);if(placesRequest.current===controller&&!controller.signal.aborted)setPlaces(result); }
    catch(err){if(placesRequest.current===controller && (!controller.signal.aborted || controller.signal.reason==='timeout')) setError('Search unavailable. Try again.');}
    finally {clearTimeout(timer);if(placesRequest.current===controller) setBusy(false);}
  },[]);
  const clearResults=useCallback(()=>{
    placesRequest.current?.abort(); placesRequest.current=null; setBusy(false);setPlaces([]);setSelected(null);setHasSearched(false);setSearchedArea(null);setError('');setRating('');
  },[]);
  const locate=useCallback(()=>{
    const request=++geoRequest.current;
    cityRequest.current?.abort(); cityRequest.current=null; setSearching(false);setCities([]);
    if(!navigator.geolocation){setLocationStatus('Location unavailable.');return;}
    setLocating(true); setLocationStatus('Finding your location…');
    navigator.geolocation.getCurrentPosition(position=>{
      if(!mounted.current || request!==geoRequest.current)return;
      setLocating(false);
      const p=coordinate(position.coords.latitude,position.coords.longitude);
      if(!p){setLocationStatus('Location unavailable.');return;}
      clearResults();setUserLocation(p);setTarget(p);setCenter(p);setLocationLabel('Current location');setSearchOrigin(p);setLocationStatus('Location found.');
    },err=>{
      if(!mounted.current || request!==geoRequest.current)return;
      setLocating(false);setLocationStatus(err.code===1?'Location permission denied.':'Location unavailable.');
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
    ++geoRequest.current;clearResults();setLocating(false);setTarget({lat:city.lat,lng:city.lng});setCenter({lat:city.lat,lng:city.lng});setLocationLabel(city.label);setSearchOrigin({lat:city.lat,lng:city.lng});setLocationStatus('');setCities([]);
  }
  async function findCity(event){
    event.preventDefault();cityRequest.current?.abort();const c=new AbortController();cityRequest.current=c;
    setSearching(true);setCityError('');setCities([]);
    const timer=setTimeout(()=>c.abort('timeout'),12000);
    try{const result=await searchCities(query,c.signal);if(cityRequest.current!==c || c.signal.aborted)return;if(result.length===1)chooseCity(result[0]);else if(result.length)setCities(result);else setCityError('No city found. Try another city name.');}
    catch(e){if(cityRequest.current===c && (!c.signal.aborted || c.signal.reason==='timeout'))setCityError(c.signal.reason==='timeout'?'City search is taking longer than usual. Try again.':'We couldn’t find that city right now. Please try again.');}
    finally{clearTimeout(timer);if(cityRequest.current===c)setSearching(false);}
  }
  function selectMarker(id){setSelected(id);cards.current[id]?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});}
  function showDetails(place){setDetailPlace(place);}
  useEffect(()=>{if(detailPlace&&detailDialog.current&&!detailDialog.current.open)detailDialog.current.showModal();},[detailPlace]);
  const moved=searchedArea && (Math.abs(center.lat-searchedArea.lat)>0.002 || Math.abs(center.lng-searchedArea.lng)>0.002);
  return <main className="ww-page ww-explore">
    <header className="ww-heading max-w-7xl mx-auto"><div><span className="ww-kicker">{attractions?'EXPLORE THE WORLD':'FOOD & DINING'}</span><h1>{attractions?'Find a little wonder.':'A taste of somewhere.'}</h1><p>{attractions?'Find nearby parks, museums and attractions. Start with free admission, then compare other options.':'Find your favorite food nearby. Choose a cuisine and find your next bite.'}</p></div></header>
    <section className="max-w-7xl mx-auto ww-map-toolbar p-4 mb-4 space-y-3">
      <form onSubmit={findCity} className="flex flex-wrap gap-2"><label className="sr-only" htmlFor="map-city">City or coordinates</label><input id="map-city" className={field+' flex-1 min-w-0'} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search a city" required/><button className={button} disabled={searching}>{searching?'Searching…':'Search'}</button><button type="button" className={button} disabled={locating} onClick={locate}>{locating?'Locating…':'Current Location'}</button></form>
      {cityError&&<p role="alert" className="text-red-700 text-sm">{cityError}</p>}
      {cities.length>0&&<ul className="border rounded-lg divide-y">{cities.map(c=><li key={c.label}><button className="w-full text-left p-3 hover:bg-blue-50" onClick={()=>chooseCity(c)}>{c.label}</button></li>)}</ul>}
      <p role="status" className="text-sm text-gray-700">{locationStatus}</p>
      <p className="text-xs text-gray-500">Map area: {locationLabel}.</p>
      <div className="flex flex-wrap items-end gap-3">{!attractions&&<label className="text-sm">Cuisine<select aria-label="Cuisine" className={field+' block mt-1'} value={cuisine} onChange={e=>{setCuisine(e.target.value);setRating('');setSelected(null);}}>{CUISINES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}{attractions&&<><label className="text-sm">Admission<select aria-label="Admission" className={field+' block mt-1'} value={cost} onChange={e=>{setCost(e.target.value);setRating('');setSelected(null);}}><option value="all">All admission types</option><option value="free">Free only</option><option value="paid">Paid only</option><option value="unknown">Price not confirmed</option></select></label><label className="text-sm">Distance<select aria-label="Distance radius" className={field+' block mt-1'} value={radius} onChange={e=>{setRadius(Number(e.target.value));setRating('');setSelected(null);}}><option value={2}>Within 2 km</option><option value={5}>Within 5 km</option><option value={10}>Within 10 km</option></select></label></>}<label className="text-sm">Sort by<select aria-label="Sort by" className={field+' block mt-1'} value={effectiveSort} onChange={e=>{setSort(e.target.value);setSelected(null);}}>{attractions&&<option value="free">Free first</option>}<option value="recommended">Recommended</option><option value="rating" disabled={!ratings.hasRatings}>Highest rated</option><option value="distance">Nearest first</option></select></label><label className="text-sm">Rating<select aria-label="Rating" className={field+' block mt-1'} value={effectiveRating} disabled={!ratings.hasRatings} onChange={e=>{setRating(e.target.value);setSelected(null);}}><option value="">{ratings.hasRatings?'All ratings':'No ratings available'}</option>{[3,4,4.5].map(n=><option key={n} value={String(n)} disabled={!ratings.thresholds.includes(n)&&rating!==String(n)}>{n.toFixed(1)} and above</option>)}</select></label><button className={button} disabled={busy} onClick={()=>load(center,type,cuisine)}>{busy?'Loading…':'Search this area'}</button></div>
      {attractions&&<div className="ww-weather-discovery"><label><input type="checkbox" checked={weatherAware} onChange={e=>setWeatherAware(e.target.checked)}/> Match today's weather</label><p>{weather?describeWeather(weather.current.code).label+' · '+Math.round(weather.current.temperature)+'°C. '+(preference==='indoor'?'Indoor places get priority.':preference==='outdoor'?'Outdoor places get priority.':'Explore at your own pace.'):'Weather is not available yet. You can still explore.'}</p></div>}{moved&&<p className="text-blue-800 text-sm">Looking somewhere new? Tap Search this area.</p>}
    </section>
    <div className="ww-explore-layout max-w-7xl mx-auto"><div className="ww-explore-map"><Map target={target} onMove={onMove} userLocation={userLocation} places={visible} selectedId={selected} onSelect={selectMarker}/></div><section aria-label="Nearby places" className="bg-white ww-place-list p-4"><h2 className="text-xl font-semibold mb-3">{attractions?'Things to do nearby':'Nearby places'}</h2><a className="underline text-blue-700 text-sm" href={mapsSearchLink(center,type,cuisine)} target="_blank" rel="noreferrer">View on map ↗</a>{busy&&<p role="status">Loading places…</p>}{error&&<div role="alert" className="text-red-700"><p>{error}</p><button className={button+' mt-2'} onClick={()=>load(center,type,cuisine)}>Retry search</button></div>}{!busy&&!error&&<p className="text-sm text-gray-600 mb-3">{hasSearched&&visible.length?`${visible.length} matching places`:''}</p>}{!busy&&!error&&hasSearched&&!visible.length&&<p>No places found.</p>}{historical&&<p className="text-sm bg-amber-50 rounded-lg p-3 mb-3">2024 listings · Check opening status. <a className="underline" href="https://data.melbourne.vic.gov.au/explore/dataset/cafes-and-restaurants-with-seating-capacity/" target="_blank" rel="noreferrer">Details</a></p>}{visible.map((p,index)=><article key={p.id} ref={el=>{cards.current[p.id]=el;}} className={'border rounded-lg mb-3 p-3 '+(p.id===selected?'border-blue-600 bg-blue-50':'border-gray-200')}><button aria-label={p.name} className="text-left font-semibold text-lg text-blue-800" onClick={()=>{setSelected(p.id);setTarget({lat:p.latitude,lng:p.longitude});}}><span className="ww-rank" aria-hidden="true">{index+1}</span><span className="sr-only"> </span>{p.name}</button><PlacePhoto place={p} attractions={attractions} failedUrls={failedPhotos[p.id]} onPhotoError={reportPhotoError} onDetails={()=>showDetails(p)}/>{attractions&&<><div className="ww-admission-line"><span className={'ww-admission ww-admission-'+admission(p.admission)}>{p.admission==='free'?'Free admission':p.admission==='paid'?'🎟 Paid admission':'Check admission'}</span>{p.kind&&<small>{p.kind.replaceAll('_',' ')}</small>}</div>{p.summary&&<p className="text-sm">{p.summary}</p>}{p.hours&&<p className="text-sm text-gray-600">Listed hours: {p.hours}</p>}</>}<p className="text-sm">{p.rating!==null?`★ ${p.rating} / 5 · `:''}{p.rating!==null&&p.num_reviews?`${p.num_reviews} reviews · `:''}{Number.isFinite(p.distance)?p.distance.toFixed(1)+' km':''}</p>{p.address?<p className="text-sm text-gray-600">{p.address}</p>:<p className="text-sm text-gray-600">See map for address</p>}{Array.isArray(p.cuisine)&&p.cuisine.length>0&&<p className="text-sm">{p.cuisine.map(c=>typeof c==='string'?c:c.name).filter(Boolean).join(', ')}</p>}{!attractions&&typeof p.description==='string'&&p.description.trim()&&<p className="ww-food-description">{p.description.slice(0,240)}{p.description.length>240?'…':''}</p>}{!attractions&&<a className="ww-food-reviews" href={photoSearchLink(p)} target="_blank" rel="noreferrer">Menu & reviews ↗</a>}<div className="flex flex-wrap gap-3 text-blue-700 text-sm mt-2">{safeLink(p.web_url)&&<a href={safeLink(p.web_url)} target="_blank" rel="noreferrer">Tripadvisor</a>}{safeLink(p.website)&&<a href={safeLink(p.website)} target="_blank" rel="noreferrer">{p.source?.includes('Photon')?'View map':'Website'}</a>}<a href={directionsLink(p,'walking')} target="_blank" rel="noreferrer">Walking directions</a><a href={directionsLink(p,'transit')} target="_blank" rel="noreferrer">Public transport</a><a href={directionsLink(p,'driving')} target="_blank" rel="noreferrer">Driving</a></div><SavePlace item={placeItem(p,attractions?'attraction':'food')}/></article>)}</section></div><details className="max-w-7xl mx-auto text-xs text-gray-500 mt-3"><summary>Map credits & visiting tips</summary><p>© <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Some listings use Photon, Tripadvisor or city open data. Distances are straight-line estimates. Check admission, reviews and opening hours before visiting.</p></details>
    <dialog ref={detailDialog} className="ww-place-detail" aria-labelledby="ww-place-title" onClose={()=>setDetailPlace(null)} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
      {detailPlace&&<div className="ww-place-detail-inner"><div className="ww-detail-heading"><div><span className="ww-kicker">{attractions?'A LITTLE ADVENTURE':'YOUR NEXT BITE'}</span><h2 id="ww-place-title">{detailPlace.name}</h2></div><button type="button" className="ww-detail-close" aria-label="Close place details" autoFocus onClick={()=>detailDialog.current.close()}>×</button></div>
      <PlacePhoto place={detailPlace} attractions={attractions} failedUrls={failedPhotos[detailPlace.id]} onPhotoError={reportPhotoError} onDetails={()=>window.open(photoSearchLink(detailPlace),'_blank','noopener,noreferrer')}/>
      <p>{detailPlace.rating===null?'Reviews not available':'★ '+detailPlace.rating+' / 5'}{Number.isFinite(detailPlace.distance)?' · '+detailPlace.distance.toFixed(1)+' km away':''}</p>
      <p>{detailPlace.address||'See map for address'}</p>{attractions&&<p>{detailPlace.admission==='free'?'Free admission':detailPlace.admission==='paid'?'🎟 Paid admission':'Check admission'}</p>}
      {Array.isArray(detailPlace.cuisine)&&detailPlace.cuisine.length>0&&<p>{detailPlace.cuisine.map(c=>typeof c==='string'?c:c.name).join(', ')}</p>}
      {detailPlace.summary&&<p>{detailPlace.summary}</p>}{!attractions&&typeof detailPlace.description==='string'&&<p>{detailPlace.description.slice(0,500)}</p>}{detailPlace.hours&&<p>Listed hours: {detailPlace.hours}</p>}
      <div className="ww-detail-actions"><SavePlace item={placeItem(detailPlace,attractions?'attraction':'food')}/><a href={photoSearchLink(detailPlace)} target="_blank" rel="noreferrer">Photos &amp; reviews ↗</a><a href={directionsLink(detailPlace,'walking')} target="_blank" rel="noreferrer">Walk ↗</a><a href={directionsLink(detailPlace,'transit')} target="_blank" rel="noreferrer">Public transport ↗</a><a href={directionsLink(detailPlace,'driving')} target="_blank" rel="noreferrer">Drive ↗</a></div><p className="ww-small">Check opening hours and prices before visiting.</p></div>}
    </dialog>
  </main>;
}
