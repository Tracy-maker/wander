import {locationInputError} from '../../utils/locationValidation.mjs';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {FormEvent} from 'react';
import type {FailedPhotos, MappedPlace, MapPoint, RankedPlace} from '../../utils/discovery.mjs';
import type {SearchLocation} from '../../utils/mapProviders.mjs';
import {FiInfo,FiMapPin,FiSearch,FiNavigation,FiSliders,FiRefreshCw,FiSun} from 'react-icons/fi';
import {SavePlace} from '../components/TripContext';
import {placeItem,weatherPreference,weatherOrder} from '../../utils/tripPlan.mjs';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {describeWeather} from '../../utils/weatherData.mjs';
import Map from '../components/Map/Map';
import EventArtwork from '../components/EventArtwork';
import '../../wander.css';
import { DEFAULT_CENTER, coordinate, safeLink } from '../../utils/mapData.mjs';
import { CUISINES, rankPlaces, fetchGlobalPlaces, ratingOptions, matchesCuisine, placePhotoCandidates, prioritizePlacePhotos, dedupeNearbyPlaces } from '../../utils/discovery.mjs';
import {guidePlaces,photoSearchLink} from '../../utils/attractionGuide.mjs';
import { searchCities, searchPlaces } from '../../utils/mapProviders.mjs';

const button='ww-map-btn disabled:opacity-50';
const field='ww-map-input';
function directionsUrl(p: MappedPlace){const point=coordinate(p.latitude,p.longitude);return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(point?point.lat+','+point.lng:[p.name,p.address].filter(Boolean).join(' '));}
function FoodDirections({place}: {place: MappedPlace}){return <a className="ww-food-directions" href={directionsUrl(place)} target="_blank" rel="noreferrer" aria-label={'Get directions to '+place.name}><FiMapPin aria-hidden="true"/><span>Directions</span></a>;}

function PlacePhoto({place,food=false,failedUrls=[],onPhotoError}: {place: MappedPlace; food?: boolean; failedUrls?: string[]; onPhotoError?: (id: string, url: string) => void}){
 const [localFailed,setLocalFailed]=useState<string[]>([]);
 const candidates=placePhotoCandidates(place);
 const candidate=candidates.find(c=>!localFailed.includes(c.url)&&!failedUrls.includes(c.url));
 const photo=candidate?.credit,url=candidate?.url;
 useEffect(()=>setLocalFailed([]),[place.id]);
 function failed(){if(!url)return;setLocalFailed(previous=>previous.includes(url)?previous:[...previous,url]);onPhotoError?.(place.id,url);}
 return url?<figure className="ww-guide-photo"><img key={url} src={url} alt={place.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={failed}/>{photo?<figcaption>Photo: <a href={photo.source} target="_blank" rel="noreferrer">{photo.author}</a> · {photo.licenseUrl?<a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>:photo.license}</figcaption>:null}</figure>:food?null:<EventArtwork event={{title:place.name,category:place.kind==="restaurant"||place.kind==="cafe"||place.kind==="fast_food"||place.kind==="food_court"||place.cuisine?.length?"food":place.kind||"tourism"}}/>;
}
export default function Maps({mode='restaurants'}: {mode?: 'restaurants' | 'attractions'}) {
  const type=mode;const attractions=mode==='attractions';
  const [detailPlace,setDetailPlace]=useState<RankedPlace | null>(null);const detailDialog=useRef<HTMLDialogElement>(null);
  const [target,setTarget]=useState(DEFAULT_CENTER);
  const [center,setCenter]=useState(DEFAULT_CENTER);
  const [searchOrigin,setSearchOrigin]=useState(DEFAULT_CENTER);
  const [userLocation,setUserLocation]=useState<MapPoint | null>(null);
  const [locationLabel,setLocationLabel]=useState('Melbourne');
  const [locationStatus,setLocationStatus]=useState('');
  const [locating,setLocating]=useState(false);
  const [query,setQuery]=useState('');
  const [cities,setCities]=useState<SearchLocation[]>([]);
  const [searching,setSearching]=useState(false);
  const [cityError,setCityError]=useState('');
  const [cuisine,setCuisine]=useState('');
  const [sort,setSort]=useState('recommended');
  const [weather,setWeather]=useState<Awaited<ReturnType<typeof fetchWeather>> | null>(null);const [weatherAware,setWeatherAware]=useState(false);
  const [radius,setRadius]=useState(10);
  const [rating,setRating]=useState('');
  const [places,setPlaces]=useState<MappedPlace[]>([]);
  const [failedPhotos,setFailedPhotos]=useState<FailedPhotos>({});
  const reportPhotoError=useCallback((id: string,url: string)=>setFailedPhotos(old=>(old[id]||[]).includes(url)?old:{...old,[id]:[...(old[id]||[]),url]}),[]);
  const [selected,setSelected]=useState<string | null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [hasSearched,setHasSearched]=useState(false);
  const [searchedArea,setSearchedArea]=useState<MapPoint | null>(null);
  const placesRequest=useRef<AbortController | null>(null), cityRequest=useRef<AbortController | null>(null), geoRequest=useRef(0), cards=useRef<Record<string,HTMLElement | null>>({});
  const mounted=useRef(false);
  const initialised=useRef(false);
  const preference=weatherAware?weatherPreference(weather):'neutral';
  const available=useMemo(()=>dedupeNearbyPlaces(places),[places]);
  const eligible=useMemo(()=>attractions?guidePlaces(available,searchedArea||searchOrigin,{sort:'recommended',radius}):available.filter(p=>matchesCuisine(p,cuisine)),[attractions,available,searchedArea,searchOrigin,radius,cuisine]);
  const ratings=useMemo(()=>ratingOptions(eligible),[eligible]);
  const effectiveRating=ratings.thresholds.includes(Number(rating))?rating:'';
  const effectiveSort=sort==='rating'&&!ratings.hasRatings?'recommended':sort;
  useEffect(()=>{if(!busy){if(rating&&!ratings.thresholds.includes(Number(rating)))setRating('');if(!ratings.hasRatings&&sort==='rating')setSort('recommended');}},[busy,ratings,rating,sort]);
  const ranked=useMemo(()=>attractions?weatherOrder(guidePlaces(available,searchedArea||searchOrigin,{rating:effectiveRating,sort:effectiveSort,radius}),effectiveSort==='recommended'?preference:'neutral'):rankPlaces(available,searchedArea||searchOrigin,{cuisine,rating:effectiveRating,sort:effectiveSort}),[attractions,available,searchedArea,searchOrigin,cuisine,effectiveRating,effectiveSort,radius,preference]);
  const visible=useMemo(()=>attractions?ranked:prioritizePlacePhotos(ranked,{sort:effectiveSort,failed:failedPhotos}),[attractions,ranked,effectiveSort,failedPhotos]);
  useEffect(()=>{if(!attractions||!searchedArea)return;const c=new AbortController();setWeather(null);const timer=setTimeout(()=>c.abort(),10000);fetchWeather(searchedArea,c.signal).then(w=>{if(!c.signal.aborted)setWeather(w);}).catch(()=>{}).finally(()=>clearTimeout(timer));return()=>{clearTimeout(timer);c.abort();};},[attractions,searchedArea]);
  const historical=visible.some(p=>p.historical);
  const load=useCallback(async (point: MapPoint,category: string,food='',range=10,city='')=>{
    placesRequest.current?.abort();
    const controller=new AbortController(); placesRequest.current=controller;
    setBusy(true); setError(''); setPlaces([]);setFailedPhotos({}); setSelected(null); setHasSearched(true); setSearchedArea(point);
    const timer=setTimeout(()=>controller.abort('timeout'),35000);
    try { let result: MappedPlace[] | undefined;try{result=await fetchGlobalPlaces(category,point,food,controller.signal,range,city);}catch(e){if(controller.signal.aborted)throw e;}if(!result?.length)result=await searchPlaces(category,point,controller.signal);if(placesRequest.current===controller&&!controller.signal.aborted)setPlaces(result); }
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
  useEffect(()=>{load(searchOrigin,type,cuisine,radius,locationLabel);return()=>{placesRequest.current?.abort();};},[searchOrigin,type,cuisine,radius,locationLabel,load]);
  const onMove=useCallback((p: MapPoint)=>{const valid=coordinate(p.lat,p.lng);if(valid)setCenter(valid);},[]);
  function chooseCity(city: SearchLocation){
    ++geoRequest.current;clearResults();setLocating(false);setTarget({lat:city.lat,lng:city.lng});setCenter({lat:city.lat,lng:city.lng});setLocationLabel(city.label);setSearchOrigin({lat:city.lat,lng:city.lng});setLocationStatus('');setCities([]);
  }
  async function findCity(event: FormEvent<HTMLFormElement>){
    event.preventDefault();cityRequest.current?.abort();cityRequest.current=null;setSearching(false);setCities([]);const invalid=locationInputError(query,{coordinates:true});if(invalid){setCityError(invalid);return;}const c=new AbortController();cityRequest.current=c;
    setSearching(true);setCityError('');setCities([]);
    const timer=setTimeout(()=>c.abort('timeout'),12000);
    try{const result=await searchCities(query,c.signal);if(cityRequest.current!==c || c.signal.aborted)return;if(result.length===1)chooseCity(result[0]);else if(result.length)setCities(result);else setCityError('No city found. Try another city name.');}
    catch(e){if(cityRequest.current===c && (!c.signal.aborted || c.signal.reason==='timeout'))setCityError(c.signal.reason==='timeout'?'City search is taking longer than usual. Try again.':'We couldn’t find that city right now. Please try again.');}
    finally{clearTimeout(timer);if(cityRequest.current===c)setSearching(false);}
  }
  function selectMarker(id: string){setSelected(id);cards.current[id]?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});}
  function showDetails(place: RankedPlace){setDetailPlace(place);}
  useEffect(()=>{if(detailPlace&&!available.some(p=>p.id===detailPlace.id)&&detailDialog.current?.open)detailDialog.current!.close();},[detailPlace,available]);
  useEffect(()=>{if(detailPlace&&detailDialog.current&&!detailDialog.current.open)detailDialog.current.showModal();},[detailPlace]);
  const moved=searchedArea && (Math.abs(center.lat-searchedArea.lat)>0.002 || Math.abs(center.lng-searchedArea.lng)>0.002);
  return <main className="ww-page ww-explore">
    <header className="ww-heading max-w-7xl mx-auto"><div><span className="ww-kicker">{attractions?'EXPLORE THE WORLD':'FOOD & DINING'}</span><h1>{attractions?'Find a little wonder.':'A taste of somewhere.'}</h1><p>{attractions?'Discover nearby landmarks, scenic spots and memorable places to visit.':'Find your favorite food nearby. Choose a cuisine and find your next bite.'}</p></div></header>
    <section className="max-w-7xl mx-auto ww-map-toolbar ww-discovery-toolbar mb-4" aria-label={attractions?"Attraction search and filters":"Food search and filters"}>
      <div className="ww-discovery-search-row"><div className="ww-discovery-area"><span className="ww-discovery-location-icon"><FiMapPin aria-hidden="true"/></span><div><span className="ww-discovery-label">Exploring</span><p className="ww-discovery-area-name"> <span className="sr-only">Map area: </span>{locationLabel}<span className="sr-only">.</span></p>{locationStatus&&<p role="status" className="ww-discovery-location-status">{locationStatus}</p>}</div></div>
      <form noValidate onSubmit={findCity} className="ww-discovery-search"><label className="sr-only" htmlFor="map-city">City or coordinates</label><div className="ww-discovery-search-field"><FiSearch aria-hidden="true"/><input id="map-city" className={field} value={query} onChange={e=>{setQuery(e.target.value);setCityError('');}} aria-invalid={!!cityError} aria-describedby={cityError?"map-city-error":undefined} maxLength={100} placeholder="Find a city or coordinates" required/></div><button className={button+' ww-discovery-search-button'} disabled={searching}>{searching?'Searching…':'Search'}</button><button type="button" className={button+' ww-discovery-locate'} disabled={locating} onClick={locate}><FiNavigation aria-hidden="true"/>{locating?'Locating…':'Current Location'}</button></form></div>
      {cityError&&<p id="map-city-error" role="alert" className="text-red-700 text-sm">{cityError}</p>}
      {cities.length>0&&<ul className="border rounded-lg divide-y">{cities.map(c=><li key={c.label}><button className="w-full text-left p-3 hover:bg-blue-50" onClick={()=>chooseCity(c)}>{c.label}</button></li>)}</ul>}
      <div className="ww-discovery-filter-row"><div className="ww-discovery-filters"><span className="ww-discovery-filter-icon" aria-hidden="true"><FiSliders/></span>{!attractions&&<label className="text-sm">Cuisine<select aria-label="Cuisine" className={field+' block mt-1'} value={cuisine} onChange={e=>{setCuisine(e.target.value);setRating('');setSelected(null);}}>{CUISINES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}{attractions&&<><label className="text-sm">Distance<select aria-label="Distance radius" className={field+' block mt-1'} value={radius} onChange={e=>{setRadius(Number(e.target.value));setRating('');setSelected(null);}}>{[10,20,30,40,50].map(km=><option key={km} value={km}>Within {km} km</option>)}</select></label></>}<label className="text-sm">Sort by<select aria-label="Sort by" className={field+' block mt-1'} value={effectiveSort} onChange={e=>{setSort(e.target.value);setSelected(null);}}><option value="recommended">Recommended</option>{ratings.hasRatings&&<option value="rating">Highest rated</option>}<option value="distance">Nearest first</option></select></label>{ratings.hasRatings&&<label className="text-sm">Rating<select aria-label="Rating" className={field+' block mt-1'} value={effectiveRating} onChange={e=>{setRating(e.target.value);setSelected(null);}}><option value="">All ratings</option>{ratings.thresholds.map(n=><option key={n} value={String(n)}>{n.toFixed(1)} and above</option>)}</select></label>}<button className={button+' ww-discovery-refresh'} disabled={busy} onClick={()=>{setRating('');setSearchOrigin({...center});}}><FiRefreshCw aria-hidden="true" className={busy?'ww-discovery-spinning':undefined}/>{busy?'Loading…':'Search this area'}</button></div>
      {attractions&&<div className="ww-weather-discovery ww-discovery-weather"><FiSun aria-hidden="true"/><div><label><input type="checkbox" checked={weatherAware} onChange={e=>setWeatherAware(e.target.checked)}/> Match today's weather</label><p>{weather?describeWeather(weather.current.code).label+' · '+Math.round(weather.current.temperature)+'°C. '+(preference==='indoor'?'Indoor places get priority.':preference==='outdoor'?'Outdoor places get priority.':'Explore at your own pace.'):'Weather is not available yet. You can still explore.'}</p></div></div>}</div>{moved&&<p className="text-blue-800 text-sm">Looking somewhere new? Tap Search this area.</p>}
    </section>
    <div className="ww-explore-layout max-w-7xl mx-auto"><div className="ww-explore-map"><Map target={target} onMove={onMove} userLocation={userLocation} places={visible} selectedId={selected} onSelect={selectMarker}/></div><section aria-label="Nearby places" className="bg-white ww-place-list p-4"><h2 className="text-xl font-semibold mb-3">{attractions?'Things to do nearby':'Nearby places'}</h2>{busy&&<p role="status">Loading places…</p>}{error&&<div role="alert" className="text-red-700"><p>{error}</p><button className={button+' mt-2'} onClick={()=>load(searchedArea||searchOrigin,type,cuisine,radius,locationLabel)}>Retry search</button></div>}{!busy&&!error&&<p className="text-sm text-gray-600 mb-3">{hasSearched&&visible.length?`${visible.length} matching places`:''}</p>}{!busy&&!error&&hasSearched&&!visible.length&&<p>No places found.</p>}{historical&&<p className="text-sm bg-amber-50 rounded-lg p-3 mb-3">2024 listings · Check opening status. <a className="underline" href="https://data.melbourne.vic.gov.au/explore/dataset/cafes-and-restaurants-with-seating-capacity/" target="_blank" rel="noreferrer">Details</a></p>}{visible.map((p,index)=><article key={p.id} ref={el=>{cards.current[p.id]=el;}} className={'ww-discovery-card border mb-3 '+(p.id===selected?'border-blue-600 bg-blue-50':'border-gray-200')}><h3 aria-label={p.name} className="text-left font-bold text-lg text-black"><span className="ww-rank" aria-hidden="true">{index+1}</span><span className="sr-only"> </span>{p.name}</h3>{<p className="ww-food-address"><FiMapPin aria-hidden="true"/><span>{p.address||"Street address unavailable · use directions"}</span></p>}<PlacePhoto place={p} food={!attractions} failedUrls={failedPhotos[p.id]} onPhotoError={reportPhotoError}/>{attractions&&<>{p.kind&&<div className="ww-admission-line"><small>{p.kind.replaceAll('_',' ')}</small></div>}{p.summary&&<p className="text-sm">{p.summary}</p>}{p.hours&&<p className="text-sm text-gray-600">Listed hours: {p.hours}</p>}</>}<p className="text-sm">{p.rating!==null?`★ ${p.rating} / 5 · `:''}{p.rating!==null&&p.num_reviews?`${p.num_reviews} reviews · `:''}{Number.isFinite(p.distance)?p.distance.toFixed(1)+' km':''}</p>{Array.isArray(p.cuisine)&&p.cuisine.length>0&&<p className="text-sm">{p.cuisine.map(c=>typeof c==='string'?c:c.name).filter(Boolean).join(', ')}</p>}{!attractions&&typeof p.description==='string'&&p.description.trim()&&<p className="ww-food-description">{p.description.slice(0,240)}{p.description.length>240?'…':''}</p>}{attractions&&(safeLink(p.web_url)||(safeLink(p.officialWebsite||p.website)&&!p.source?.includes('Photon'))||safeLink(p.guideUrl))&&<div className="ww-place-route-links">{safeLink(p.web_url)&&<a href={safeLink(p.web_url)!} target="_blank" rel="noreferrer">Tripadvisor</a>}{safeLink(p.officialWebsite||p.website)&&!p.source?.includes('Photon')&&<a href={safeLink(p.officialWebsite||p.website)!} target="_blank" rel="noreferrer">Website</a>}{attractions&&safeLink(p.guideUrl)&&<a href={safeLink(p.guideUrl)!} target="_blank" rel="noreferrer">Visitor guide</a>}</div>}<div className="ww-food-actions ww-card-action-row"><button type="button" className="ww-place-details-link" aria-label={"Explore "+p.name} onClick={()=>showDetails(p)}><FiInfo aria-hidden="true"/><span>Details</span></button><FoodDirections place={p}/><SavePlace item={placeItem(p,attractions?'attraction':'food')}/></div></article>)}</section></div><details className="max-w-7xl mx-auto text-xs text-gray-500 mt-3"><summary>Map credits & visiting tips</summary><p>© <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Some listings use Photon, Tripadvisor or city open data. Distances are straight-line estimates. Check reviews and opening hours before visiting.</p></details>
    <dialog ref={detailDialog} className="ww-place-detail" aria-labelledby="ww-place-title" onClose={()=>setDetailPlace(null)} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
      {detailPlace&&<div className="ww-place-detail-inner"><div className="ww-detail-heading"><div><span className="ww-kicker">{attractions?'A LITTLE ADVENTURE':'YOUR NEXT BITE'}</span><h2 id="ww-place-title">{detailPlace.name}</h2></div><button type="button" className="ww-detail-close" aria-label="Close place details" autoFocus onClick={()=>detailDialog.current!.close()}>×</button></div>
      <PlacePhoto place={detailPlace} food={!attractions} failedUrls={failedPhotos[detailPlace.id]} onPhotoError={reportPhotoError}/>
      <p>{detailPlace.rating!==null?'★ '+detailPlace.rating+' / 5 · ':''}{Number.isFinite(detailPlace.distance)?detailPlace.distance.toFixed(1)+' km away':''}</p>
      <p>{detailPlace.address||'See map for address'}</p>
      {Array.isArray(detailPlace.cuisine)&&detailPlace.cuisine.length>0&&<p>{detailPlace.cuisine.map(c=>typeof c==='string'?c:c.name).join(', ')}</p>}
      {detailPlace.summary&&<p>{detailPlace.summary}</p>}{!attractions&&typeof detailPlace.description==='string'&&<p>{detailPlace.description.slice(0,500)}</p>}{detailPlace.hours&&<p>Listed hours: {detailPlace.hours}</p>}
      <div className="ww-detail-actions"><SavePlace item={placeItem(detailPlace,attractions?'attraction':'food')}/><FoodDirections place={detailPlace}/> {attractions&&<a href={photoSearchLink(detailPlace)} target="_blank" rel="noreferrer">Photos &amp; reviews</a>}</div><p className="ww-small">Check opening hours and prices before visiting.</p></div>}
    </dialog>
  </main>;
}
