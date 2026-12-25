import {accommodationTypes} from '../../utils/accommodationTypes';
import {accommodationFacilityStatus, type AccommodationFacility} from '../../utils/accommodationFacilities';
import AccommodationFacilityFilter from '../components/AccommodationFacilityFilter';
import {CitySearchInput,citySuggestionLabel} from '../components/CitySearchInput';
import LocationRecovery from '../components/LocationRecovery';
import {ExplorePlaceResults,ExplorePlaceDetails,ExploreFocus} from '../components/ExplorePlaceResults';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import {fetchLocalEventCity} from '../../utils/eventCities.mjs';
import {EXPLORE_GROUPS, EXPLORE_CATEGORIES} from '../../utils/exploreCategories.mjs';
import type {ExploreGroup} from '../../utils/exploreCategories.mjs';
import {Link,useLocation,useNavigate,useSearchParams} from 'react-router-dom';
import {currentJourneyContext} from '../../utils/journeyContext';
import {publicDestinationLink,publicExploreDestination} from '../../utils/pipDestination.mjs';
import {locationInputError} from '../../utils/locationValidation.mjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {FiMapPin,FiSearch,FiArrowRight,FiNavigation,FiSliders,FiSun,FiCompass,FiCoffee,FiHome,FiBriefcase,FiTruck} from 'react-icons/fi';
import {weatherPreference,weatherOrder} from '../../utils/tripPlan.mjs';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {describeWeather,freshWeatherClock} from '../../utils/weatherData.mjs';
import Map from '../components/Map/Map';
import '../../wander.css';
import './explore-ui.css';
import { coordinate } from '../../utils/mapData.mjs';
import { CUISINES, rankPlaces, ratingOptions, matchesCuisine, prioritizePlacePhotos, dedupeNearbyPlaces, distanceKm, mapsSearchLink } from '../../utils/discovery.mjs';
import {guidePlaces} from '../../utils/attractionGuide.mjs';
import {requestExplorePlaces} from '../../utils/explorePlaceRequests';
import { searchCities, searchPlaces } from '../../utils/mapProviders.mjs';
import {classifyCityMatches,withCitySearchDeadline} from '../../utils/citySearchFlow';

import type {FormEvent} from 'react';
import type {FailedPhotos, MappedPlace, MapPoint, RankedPlace} from '../../utils/discovery.mjs';
import type {SearchLocation} from '../../utils/mapProviders.mjs';
type SearchMode = 'restaurants' | 'attractions';
const button='ww-map-btn disabled:opacity-50';
const field='ww-map-input';
const groupIcons={sights:FiCompass,food:FiCoffee,stays:FiHome,transport:FiTruck,essentials:FiBriefcase};
export default function Maps({mode='restaurants'}: {mode?: SearchMode}) {
  const explore=mode==='attractions';
  const [params,setParams]=useSearchParams();
  const route=useLocation(),navigate=useNavigate();
  const agendaStayReturn=route.state?.agendaStayReturn;
  const journey=currentJourneyContext(route.pathname,route.search);
  const tripReturn=journey?.linked?'/trip/pip/'+encodeURIComponent(journey.tripId)+'?date='+encodeURIComponent(journey.date):null;
  const exploreFood=explore&&params.get('view')==='food';
  const type=exploreFood?'restaurants':mode;
  const linkedLodging=explore&&!exploreFood&&params.get('category')==='lodging';
  const attractions=type==='attractions';
  const [placeGroup,setPlaceGroup]=useState<Exclude<ExploreGroup,'food'>>(()=>linkedLodging?'stays':'sights');
  const group=exploreFood?'food':placeGroup;
  const [placeCategory,setCategory]=useState(()=>linkedLodging?'lodging':'');
  const category=attractions?placeCategory:'';
  const [filtersOpen,setFiltersOpen]=useState(false);
  const essentials=attractions&&group!=='sights';
  const broadSights=attractions&&!category;
  const [detailPlace,setDetailPlace]=useState<RankedPlace | null>(null);const detailDialog=useRef<HTMLDialogElement>(null);
  const [target,setTarget]=useState<MapPoint | null>(null);
  const [center,setCenter]=useState<MapPoint | null>(null);
  const [searchOrigin,setSearchOrigin]=useState<MapPoint | null>(null);
  const [userLocation,setUserLocation]=useState<MapPoint | null>(null);
  const [locationLabel,setLocationLabel]=useState('Choose a city');
  // A fresh map-area search may be nowhere near the chosen city. Its center is
  // valid for distance and map pins, but does not establish a city name.
  const outsideNamedArea=Boolean(target&&searchOrigin&&distanceKm(target,searchOrigin)>15);
  const activeLocationLabel=outsideNamedArea?'Selected map area':locationLabel;
  const providerCity=outsideNamedArea?'':locationLabel;
  const cityAnchor=outsideNamedArea?null:(target||searchOrigin);
  // Never retain a device location or a dragged/manual coordinate lookup in the public-city cache.
  const publicCity=Boolean(target&&searchOrigin&&target.lat===searchOrigin.lat&&target.lng===searchOrigin.lng&&locationLabel!=='Current location'&&/^\p{L}/u.test(locationLabel));
  const [localCity,setLocalCity]=useState<Awaited<ReturnType<typeof fetchLocalEventCity>>>(null);
  const localCityName=localCity?.name||'';
  const tripLocation=searchOrigin&&(outsideNamedArea?{...searchOrigin,name:'Map area'}:
    localCity&&locationLabel==='Current location'?localCity:{...(target||searchOrigin),name:locationLabel});
  const [locationStatus,setLocationStatus]=useState('');
  const [locating,setLocating]=useState(false);
  const [query,setQuery]=useState('');
  const [cities,setCities]=useState<SearchLocation[]>([]);
  const [searching,setSearching]=useState(false);
  const [cityError,setCityError]=useState('');
  const [selectedCuisine,setCuisine]=useState('');
  const cuisine=attractions?'':selectedCuisine;
  const [sort,setSort]=useState('recommended');
  const [weatherResult,setWeatherResult]=useState<{area:MapPoint;forecast:Awaited<ReturnType<typeof fetchWeather>>} | null>(null);const [weatherAware,setWeatherAware]=useState(false);
  const [sightScope,setSightScope]=useState<'city'|'map'>('map');
  const [citySightRadius,setCitySightRadius]=useState(50);
  const [mapSightRadius,setMapSightRadius]=useState(10);
  const namedSightCity=!essentials&&attractions&&target&&locationLabel!=='Current location'&&/^\p{L}/u.test(locationLabel);
  const citySights=Boolean(namedSightCity&&sightScope==='city');
  const sightRadius=citySights?citySightRadius:mapSightRadius;
  const requestedLodgingRadius=Number(params.get('radius'));
  const lodgingRadius=[1,3,5,10].includes(requestedLodgingRadius)?requestedLodgingRadius:3;
  const [essentialRadius,setEssentialRadius]=useState(()=>linkedLodging?lodgingRadius:3);
  const radius=essentials?essentialRadius:sightRadius;
  function setRadius(value:number){
    if(!essentials){(citySights?setCitySightRadius:setMapSightRadius)(value);return;}
    setEssentialRadius(value);
    if(linkedLodging&&category==='lodging'){
      const query=new URLSearchParams(params);query.set('radius',String(value));
      setParams(query,{replace:true,state:route.state,preventScrollReset:true});
    }
  }
  useEffect(()=>{
    if(linkedLodging){setPlaceGroup('stays');setCategory('lodging');setEssentialRadius(lodgingRadius);}
  },[linkedLodging,lodgingRadius]);
  const [rating,setRating]=useState('');
  const [accommodationType,setAccommodationType]=useState('');
  const [accommodationFacility,setAccommodationFacility]=useState<AccommodationFacility|''>('');
  const [places,setPlaces]=useState<MappedPlace[]>([]),[staleResults,setStaleResults]=useState(false),[limitedResults,setLimitedResults]=useState(false);
  const [failedPhotos,setFailedPhotos]=useState<FailedPhotos>({});
  const reportPhotoError=useCallback((id: string,url: string)=>setFailedPhotos(old=>(old[id]||[]).includes(url)?old:{...old,[id]:[...(old[id]||[]),url]}),[]);
  const [listRevision,setListRevision]=useState(0);
  const [selected,setSelected]=useState<string | null>(null);
  const [pinFocus,setPinFocus]=useState<MapPoint|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [hasSearched,setHasSearched]=useState(false);
  const [searchedArea,setSearchedArea]=useState<MapPoint | null>(null);
  const placesRequest=useRef<AbortController | null>(null), cityRequest=useRef<AbortController | null>(null), locationNameRequest=useRef<AbortController | null>(null), geoRequest=useRef(0), cards=useRef<Record<string,HTMLElement | null>>({});
  const mounted=useRef(false),cityInput=useRef<HTMLInputElement>(null);
  const initialised=useRef(false);
  const weather=weatherResult?.area===searchedArea&&weatherResult?.forecast&&freshWeatherClock(weatherResult.forecast)?weatherResult.forecast:null;
  const preference=weatherAware?weatherPreference(weather):'neutral';
  const available=useMemo(()=>essentials?places:dedupeNearbyPlaces(places),[essentials,places]);
  const eligible=useMemo(()=>!searchOrigin?[]:broadSights?guidePlaces(available,searchedArea||searchOrigin,{sort:'recommended',radius}):available.filter(p=>matchesCuisine(p,cuisine)),[broadSights,available,searchedArea,searchOrigin,radius,cuisine]);
  const ratings=useMemo(()=>ratingOptions(eligible),[eligible]);
  const effectiveRating=ratings.thresholds.includes(Number(rating))?rating:'';
  const effectiveSort=sort==='rating'&&ratings.hasRatings?'rating':essentials?'distance':sort==='rating'?'recommended':sort;
  useEffect(()=>{if(!busy){if(rating&&!ratings.thresholds.includes(Number(rating)))setRating('');if(!ratings.hasRatings&&sort==='rating')setSort('recommended');}},[busy,ratings,rating,sort]);
  const ranked=useMemo(()=>!searchOrigin?[]:broadSights?weatherOrder(guidePlaces(available,searchedArea||searchOrigin,{rating:effectiveRating,sort:effectiveSort,radius}),effectiveSort==='recommended'?preference:'neutral'):weatherOrder(rankPlaces(available,searchedArea||searchOrigin,{cuisine,rating:effectiveRating,sort:effectiveSort}),attractions&&effectiveSort==='recommended'?preference:'neutral'),[broadSights,attractions,available,searchedArea,searchOrigin,cuisine,effectiveRating,effectiveSort,radius,preference]);
  const visible=useMemo(()=>explore
    ? category==='lodging'&&(accommodationType||accommodationFacility)?ranked.filter(place=>
      (!accommodationType||place.kind===accommodationType)&&(!accommodationFacility||accommodationFacilityStatus(place.accommodationFacilities,accommodationFacility,staleResults)==='yes')):ranked
    : prioritizePlacePhotos(ranked,{sort:effectiveSort,failed:failedPhotos}),
    [explore,category,accommodationType,accommodationFacility,staleResults,ranked,effectiveSort,failedPhotos]);
  const weatherPanelActive=filtersOpen||weatherAware;
  useEffect(()=>{if(!attractions||essentials||!searchedArea||!weatherPanelActive)return;const c=new AbortController();setWeatherResult(null);const timer=setTimeout(()=>c.abort(),10000);fetchWeather(searchedArea,c.signal,{requireFresh:true}).then(w=>{if(!c.signal.aborted)setWeatherResult({area:searchedArea,forecast:w});}).catch(()=>{}).finally(()=>clearTimeout(timer));return()=>{clearTimeout(timer);c.abort();};},[attractions,essentials,searchedArea,weatherPanelActive]);
  function resetList(){setListRevision(revision=>revision+1);setSelected(null);setPinFocus(null);}
  const load=useCallback(async (point: MapPoint,searchType: SearchMode,food='',range=10,city='',filter='',cacheCity=false,refresh=false)=>{
    placesRequest.current?.abort();
    const controller=new AbortController(); placesRequest.current=controller;
    setBusy(true); setError(''); setPlaces([]);setStaleResults(false);setLimitedResults(false);setFailedPhotos({}); setSelected(null);setPinFocus(null); setListRevision(revision=>revision+1); setHasSearched(true); setSearchedArea(point);
    const timer=setTimeout(()=>controller.abort('timeout'),35000);
    try {
      let result: MappedPlace[] | undefined,stale=false,limited=false;
      try{const feed=await requestExplorePlaces({type:searchType,point,cuisine:food,radius:range,city,category:filter,publicCity:cacheCity},controller.signal,refresh);result=feed.places;stale=feed.stale;}catch(e){if(controller.signal.aborted||filter||e instanceof Error&&e.name==='ExploreRequestBusy')throw e;}
      if(!filter&&(!result||(searchType!=='restaurants'&&!result.length))){
        // The browser fallback uses only a small coordinate bounding box, not
        // the 10–50 km discovery scope. Never imply the full radius was searched.
        const fallback=await searchPlaces(searchType,point,controller.signal);
        result=fallback.filter(place=>distanceKm(point,place)<=(searchType==='restaurants'?6:range));
        stale=false;limited=true;
      }
      if(placesRequest.current===controller&&!controller.signal.aborted){setPlaces(result ?? []);setStaleResults(stale);setLimitedResults(limited);}
    }
    catch(err){if(placesRequest.current===controller && (!controller.signal.aborted || controller.signal.reason==='timeout')) setError('Search unavailable. Try again.');}
    finally {clearTimeout(timer);if(placesRequest.current===controller) setBusy(false);}
  },[]);
  const clearResults=useCallback(()=>{
    placesRequest.current?.abort(); placesRequest.current=null; setBusy(false);setPlaces([]);setStaleResults(false);setLimitedResults(false);setSelected(null);setPinFocus(null);setListRevision(revision=>revision+1);setHasSearched(false);setSearchedArea(null);setError('');setRating('');
  },[]);
  const locate=useCallback(()=>{
    const request=++geoRequest.current;
    locationNameRequest.current?.abort();
    cityRequest.current?.abort(); cityRequest.current=null; setSearching(false);setCities([]);
    if(!navigator.geolocation?.getCurrentPosition){setLocationStatus('Location unavailable. Search for a city to explore.');return;}
    setLocating(true); setLocationStatus('Finding your location…');
    requestDeviceLocation(navigator.geolocation,{enableHighAccuracy:false,timeout:6500,maximumAge:60000},(position: GeolocationPosition)=>{
      if(!mounted.current || request!==geoRequest.current)return;
      setLocating(false);
      const p=coordinate(position.coords.latitude,position.coords.longitude);
      if(!p){setLocationStatus('Location unavailable. Search for a city to explore.');return;}
      clearResults();setSightScope('map');setUserLocation(p);setTarget(p);setCenter(p);setLocationLabel('Current location');setLocalCity(null);setSearchOrigin(p);setLocationStatus('Location found.');
      const controller=new AbortController();
      locationNameRequest.current=controller;
      const timer=setTimeout(()=>controller.abort(),8000);
      fetchLocalEventCity(position.coords,controller.signal).then(city=>{
        if(mounted.current&&request===geoRequest.current&&!controller.signal.aborted&&city?.name)setLocalCity(city);
      }).catch(()=>{}).finally(()=>clearTimeout(timer));
    },(err: {code: number})=>{
      if(!mounted.current || request!==geoRequest.current)return;
      setLocating(false);
      setLocationStatus(err.code===1?'Location permission denied. Search for a city to explore.':'Location unavailable. Search for a city to explore.');
    },()=>mounted.current&&request===geoRequest.current);
  },[clearResults]);
  const chooseCity=useCallback((city: SearchLocation)=>{
    ++geoRequest.current;locationNameRequest.current?.abort();clearResults();setSightScope('city');setLocating(false);setTarget({lat:city.lat,lng:city.lng});setCenter({lat:city.lat,lng:city.lng});setLocationLabel(city.label);setSearchOrigin({lat:city.lat,lng:city.lng});setLocationStatus('');setCities([]);
  },[clearResults]);
  const resumed=route.state?.resumeExploreCity;
  const destLabel=explore?params.get('destination'):null;
  const destLat=explore?params.get('lat'):null;
  const destLng=explore?params.get('lng'):null;
  const resumedLabel=explore&&typeof resumed?.label==='string'?resumed.label:'';
  const resumedLat=explore&&typeof resumed?.lat==='number'?String(resumed.lat):'';
  const resumedLng=explore&&typeof resumed?.lng==='number'?String(resumed.lng):'';
  const linkedDestination=useMemo(()=>
    publicExploreDestination(new URLSearchParams({destination:resumedLabel,lat:resumedLat,lng:resumedLng}))||
    publicExploreDestination(new URLSearchParams({destination:destLabel||'',lat:destLat||'',lng:destLng||''})),
    [destLabel,destLat,destLng,resumedLabel,resumedLat,resumedLng]);
  // Only carry the intentionally selected, named public destination. Never put
  // device location, an arbitrary map centre or a private trip ID in this link.
  const agendaDestination=linkedDestination&&target&&!outsideNamedArea&&linkedDestination.label===locationLabel&&
    target.lat===linkedDestination.lat&&target.lng===linkedDestination.lng&&/^\p{L}/u.test(linkedDestination.label)
      ?linkedDestination:null;
  function chooseManualCity(city: SearchLocation){
    // Only preserve a deliberately chosen public city on this history entry.
    // Device coordinates and manually entered coordinate pairs remain transient.
    const named=publicExploreDestination(new URLSearchParams({destination:city.label,lat:String(city.lat),lng:String(city.lng)}));
    if(!explore||!named||!/^\p{L}/u.test(city.label)||(resumedLabel===city.label&&resumedLat===String(city.lat)&&resumedLng===String(city.lng))){
      chooseCity(city);return;
    }
    navigate({pathname:route.pathname,search:route.search,hash:route.hash},
      {replace:true,preventScrollReset:true,state:{...route.state,resumeExploreCity:named}});
  }
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;placesRequest.current?.abort();cityRequest.current?.abort();locationNameRequest.current?.abort();};
  },[]);
  useEffect(()=>{
    if(linkedDestination){initialised.current=true;chooseCity(linkedDestination);return;}
    // StrictMode repeats effect setup in development; don't invalidate its first callback.
    if(!initialised.current){initialised.current=true;locate();}
  },[linkedDestination,chooseCity,locate]);
  useEffect(()=>{if(!searchOrigin)return;load(searchOrigin,type,cuisine,radius,providerCity,category,publicCity);return()=>{placesRequest.current?.abort();};},[searchOrigin,type,cuisine,radius,providerCity,category,publicCity,load]);
  const onMove=useCallback((p: MapPoint)=>{const valid=coordinate(p.lat,p.lng);if(valid)setCenter(valid);},[]);
  async function findCity(event: FormEvent<HTMLFormElement>){
    event.preventDefault();cityRequest.current?.abort();cityRequest.current=null;setSearching(false);setCities([]);const invalid=locationInputError(query,{coordinates:true});if(invalid){setCityError(invalid);return;}const c=new AbortController();cityRequest.current=c;
    ++geoRequest.current;locationNameRequest.current?.abort();setLocating(false);setLocationStatus('');
    setSearching(true);setCityError('');setCities([]);
    try{
      const result=await withCitySearchDeadline(c,signal=>searchCities(query,signal));
      if(cityRequest.current!==c||c.signal.aborted)return;
      const match=classifyCityMatches(result);
      if(match.kind==='exact')chooseManualCity(match.city);
      else if(match.kind==='choices')setCities(match.cities);
      else setCityError('No city found. Try another city name.');
    }catch{
      if(cityRequest.current===c&&(!c.signal.aborted||c.signal.reason==='timeout'))setCityError(c.signal.reason==='timeout'?'City search is taking longer than usual. Try again.':'We couldn’t find that city right now. Please try again.');
    }finally{if(cityRequest.current===c)setSearching(false);}
  }
  function selectMarker(id: string){
    setSelected(id);
    const card=cards.current[id];
    if(!card)return;
    if(!explore){card.scrollIntoView({block:'center'});return;}
    const list=card.closest<HTMLElement>('.ww-scroll-panel-viewport');
    if(!list||list.scrollHeight<=list.clientHeight+1)return;
    const item=card.getBoundingClientRect(),view=list.getBoundingClientRect();
    if(item.top<view.top||item.bottom>view.bottom){
      list.scrollBy({top:item.top-view.top-4,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    }
  }
  function selectFromDirectory(place:RankedPlace){
    setSelected(place.id);
    setPinFocus(coordinate(place.latitude,place.longitude));
    document.querySelector<HTMLElement>('.ww-atlas-focus')?.focus({preventScroll:true});
    document.getElementById('explore-atlas')?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  function showDetails(place: RankedPlace){setDetailPlace(place);}
  useEffect(()=>{if(detailPlace&&!available.some(p=>p.id===detailPlace.id)&&detailDialog.current!?.open)detailDialog.current!.close();},[detailPlace,available]);
  useEffect(()=>{if(detailPlace&&detailDialog.current!&&!detailDialog.current!.open)detailDialog.current!.showModal();},[detailPlace]);
  function clearLodgingLink(query:URLSearchParams){
    if(query.get('category')==='lodging'){query.delete('category');query.delete('radius');}
  }
  function chooseCategory(next: string){
    if(next===category)return;
    clearResults();setCategory(next);
    if(linkedLodging&&next!=='lodging'){
      const query=new URLSearchParams(params);clearLodgingLink(query);
      setParams(query,{replace:true,state:route.state,preventScrollReset:true});
    }
  }
  function changeGroup(next: ExploreGroup,categoryKey: string){
    clearResults();setFiltersOpen(false);setPlaceGroup(next==='food'?'sights':next);setCategory(categoryKey);
    setSort(next==='sights'||next==='food'?'recommended':'distance');
    if((next==='food')!==exploreFood||(linkedLodging&&categoryKey!=='lodging')){
      const query=new URLSearchParams(params);
      if(next==='food')query.set('view','food');else query.delete('view');
      if(categoryKey!=='lodging')clearLodgingLink(query);
      setParams(query,{replace:true,state:route.state,preventScrollReset:true});
    }
  }
  function chooseGroup(next: ExploreGroup){
    if(next!==group)changeGroup(next,next==='food'?'':EXPLORE_CATEGORIES[next][0][0]);
  }
  function changeCuisine(value: string){
    clearResults();setCuisine(value);
  }
  const cuisineInput=<select aria-label="Cuisine" className={field} value={cuisine} onChange={e=>changeCuisine(e.target.value)}>{CUISINES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>;
  function searchMapArea(){
    if(!searchOrigin||!center)return;
    setSightScope('map');
    setRating('');setSearchOrigin({...center});
  }
  function chooseSightScope(scope:'city'|'map'){
    const point=scope==='city'?target:center||searchOrigin;
    if(!point||scope===sightScope)return;
    setSightScope(scope);
    setSearchOrigin({...point});
  }
  const externalFoodPoint=searchedArea||searchOrigin;
  const nearbyCuisine=cuisine?CUISINES.find(([value])=>value===cuisine)?.[1]:undefined;
  const externalFood=type==='restaurants'&&externalFoodPoint?{
    label:'Check food on Google Maps',
    href:mapsSearchLink(externalFoodPoint,'restaurants',nearbyCuisine),
  }:undefined;
  const moved=center && searchedArea && (Math.abs(center.lat-searchedArea.lat)>0.002 || Math.abs(center.lng-searchedArea.lng)>0.002);
  const focus=explore&&!busy&&!error?(visible.find(place=>place.id===selected)??visible[0]):undefined;
  const area=<div className="ww-discovery-area">{!explore&&<span className="ww-discovery-location-icon"><FiMapPin aria-hidden="true"/></span>}<div>{!explore&&<span className="ww-discovery-label">Exploring</span>}<p className="ww-discovery-area-name"> <span className="sr-only">Map area: </span>{!searchOrigin&&locating?'Finding your location…':activeLocationLabel==='Current location'?(localCityName||'Nearby places'):activeLocationLabel}<span className="sr-only">.</span></p>{agendaDestination&&<Link className="ww-small ww-explore-agenda-link" to={publicDestinationLink('/events',agendaDestination)}>Events &amp; holidays</Link>}{locationStatus&&(!outsideNamedArea||locationStatus!=='Location found.')&&(searchOrigin||!locating)&&<p role="status" className="ww-discovery-location-status">{locationStatus}</p>}</div></div>;
  const search=<form noValidate onSubmit={findCity} className="ww-discovery-search"><label className="sr-only" htmlFor="map-city">City or coordinates</label><div className="ww-discovery-search-field"><FiSearch aria-hidden="true"/><CitySearchInput onCityPick={city=>{cityRequest.current?.abort();cityRequest.current=null;setSearching(false);setCities([]);setCityError('');const label=citySuggestionLabel(city);setQuery(label);chooseManualCity({...city,label});}} hideSuggestions={searching||cities.length>0} id="map-city" ref={cityInput} className={field} value={query} onChange={e=>{cityRequest.current?.abort();cityRequest.current=null;setSearching(false);setCities([]);setQuery(e.target.value);setCityError('');}} aria-invalid={!!cityError} aria-describedby={cityError?"map-city-error":undefined} maxLength={100} placeholder={explore?"City or coordinates":"Find a city or coordinates"} required/></div><button className={button+' ww-discovery-search-button'} aria-label={searching?'Searching…':'Search'} title="Search" disabled={searching}>{explore?<FiArrowRight aria-hidden="true"/>:searching?'Searching…':'Search'}</button><button type="button" className={button+' ww-discovery-locate'} disabled={locating} onClick={locate} aria-label={locating?'Locating…':'Use my location'} title="Use my location"><FiNavigation aria-hidden="true"/>{!explore&&(locating?'Locating…':'Use my location')}</button></form>;
  const tabs=<div className="ww-explore-options ww-label-grid" role="group" aria-label="What are you looking for?">
        {EXPLORE_GROUPS.map(([id,label])=>{
          const Icon=groupIcons[id];
          return <button type="button" key={id} aria-pressed={group===id} onClick={()=>chooseGroup(id)}><Icon aria-hidden="true"/><span>{label}</span></button>;
        })}
      </div>;
  const scope=<>{attractions&&!essentials&&searchOrigin&&<div className="ww-sight-scope ww-shell">
      {namedSightCity&&<div className="ww-sight-scope-controls" role="group" aria-label="Sights search area">
        <button type="button" aria-pressed={citySights} onClick={()=>chooseSightScope('city')}>City &amp; surrounds</button>
        <button type="button" aria-pressed={!citySights} onClick={()=>chooseSightScope('map')}>Near map center</button>
      </div>}
      <p className="ww-small">{limitedResults?<>Showing a limited map-area search near the last search point.</>:citySights?
        <>Searching within {radius} km of the selected city center, including beyond the visible map.</>:
        <>Within {radius} km of the last search point. Move the map to search another area.</>}</p>
    </div>}</>;
  const toolbar=<section className={"ww-shell ww-discovery-toolbar"+(explore?" ww-explore-toolbar":" ww-map-toolbar mb-4")} aria-label={explore?"Explore search and filters":"Food search and filters"}>
    {explore?<div className="ww-atlas-nav">{search}{tabs}</div>:<div className="ww-discovery-search-row">{area}{search}</div>}
    {cityError&&<p id="map-city-error" role="alert" className="text-red-700 text-sm">{cityError}</p>}
      {cities.length>0&&<ul className="border rounded-lg divide-y">{cities.map(c=><li key={c.label}><button className="w-full text-left p-3 hover:bg-green-50" onClick={()=>chooseManualCity(c)}>{c.label}</button></li>)}</ul>}
    {explore&&<header className="ww-atlas-title"><h1 className="ww-kicker">Find a little wonder.</h1>{area}<p>Take a different turn. See what’s around the corner.</p></header>}
    <div className={explore?"ww-explore-refinements":undefined}>
      {explore&&<div className="ww-explore-primary-filters ww-discovery-filters" role="group" aria-label="Category filters">
        {(!essentials||ratings.hasRatings)&&<button type="button" className="ww-explore-filter-toggle" aria-expanded={filtersOpen} aria-controls="explore-filters" onClick={()=>setFiltersOpen(open=>!open)}><FiSliders aria-hidden="true"/> Filters</button>}
        {exploreFood?<label>Cuisine{cuisineInput}</label>:group==='stays'?<label>Accommodation type<select className={field} value={accommodationType} onChange={e=>{setAccommodationType(e.target.value);resetList();}}><option value="">All accommodation</option>{accommodationTypes.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>:<label>Place type<select aria-label="Place type" className={field} value={category} onChange={e=>chooseCategory(e.target.value)}>{EXPLORE_CATEGORIES[placeGroup].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
        {attractions&&<label>Distance<select aria-label="Distance radius" className={field} value={radius} onChange={e=>{setRadius(Number(e.target.value));setRating('');setSelected(null);}}>{(essentials?[1,3,5,10]:[10,20,30,40,50]).map(km=><option key={km} value={km}>Within {km} km</option>)}</select></label>}
        {group==='stays'&&<AccommodationFacilityFilter value={accommodationFacility} onChange={value=>{setAccommodationFacility(value);resetList();}} fieldClassName={field}/>}
      </div>}
      <div id={explore?'explore-filters':undefined} hidden={explore&&(!filtersOpen||(essentials&&!ratings.hasRatings))}>
        <div className="ww-discovery-filter-row">
          <div className="ww-discovery-filters">
            {!explore&&<><span className="ww-discovery-filter-icon" aria-hidden="true"><FiSliders/></span><label>Cuisine{cuisineInput}</label></>}
            <label>Sort by<select aria-label="Sort by" className={field} value={effectiveSort} onChange={e=>{setSort(e.target.value);resetList();}}>{!essentials&&<option value="recommended">Recommended</option>}{ratings.hasRatings&&<option value="rating">Highest rated</option>}<option value="distance">Nearest first</option></select></label>
            {ratings.hasRatings&&<label>Rating<select aria-label="Rating" className={field} value={effectiveRating} onChange={e=>{setRating(e.target.value);resetList();}}><option value="">All ratings</option>{ratings.thresholds.map(n=><option key={n} value={String(n)}>{n.toFixed(1)} and above</option>)}</select></label>}
          </div>
          {attractions&&!essentials&&<div className="ww-weather-discovery ww-discovery-weather"><FiSun aria-hidden="true"/><div><label><input type="checkbox" checked={weatherAware} onChange={e=>{setWeatherAware(e.target.checked);resetList();}}/> Match today's weather</label><p>{weather?describeWeather(weather.current.code).label+' · '+Math.round(weather.current.temperature)+'°C. '+(preference==='indoor'?'Indoor places get priority.':preference==='outdoor'?'Outdoor places get priority.':'Explore at your own pace.'):'Weather is not available yet. You can still explore.'}</p></div></div>}
        </div>
      </div>
      </div>
  </section>;
  const map=searchOrigin&&<div className="ww-explore-map"><Map target={target??searchOrigin} onMove={onMove} userLocation={userLocation} places={visible} selectedId={focus?.id??selected} focusPoint={pinFocus} atlas={explore} onSelect={selectMarker} onSearchArea={moved?searchMapArea:undefined} searchingArea={busy}/></div>;
  const results=searchOrigin&&<ExplorePlaceResults visible={visible} explore={explore} type={type} category={category} essentials={essentials}
      busy={busy} error={error} staleResults={staleResults} limitedResults={limitedResults} hasSearched={hasSearched}
      accommodationFiltered={Boolean(accommodationType||accommodationFacility)}
      externalFood={externalFood} onRetry={()=>load(searchedArea||searchOrigin,type,cuisine,radius,providerCity,category,publicCity,true)}
      listRevision={listRevision} selected={focus?.id??selected} onSelect={selectFromDirectory} registerCard={(id,el)=>{cards.current[id]=el;}}
      activeLocationLabel={activeLocationLabel} cityAnchor={cityAnchor} onOpen={showDetails}
      failedPhotos={failedPhotos} reportPhotoError={reportPhotoError}/>;
  const recovery=<div className="ww-shell">{searching?<p className="ww-small" role="status">Searching for a city…</p>:<LocationRecovery compact blocked={locationStatus.startsWith('Location permission denied')} locating={locating} purpose="Use your location to see places nearby, or search any city." onLocate={locate} onManual={()=>cityInput.current?.focus()}/>}</div>;
  return <main className={explore?"ww-page ww-explore ww-explore-directory ww-explore-aligned":"ww-page ww-explore"}>
    {tripReturn&&<div className="ww-shell"><p className="ww-small"><Link to={tripReturn}>Back to this trip day</Link> · Exploring does not change your saved trip.</p></div>}
    {linkedLodging&&agendaStayReturn?.city&&<div className="ww-shell"><Link className="ww-small" to={{pathname:"/events",search:agendaStayReturn.search,hash:agendaStayReturn.hash}} state={{agendaStayCity:agendaStayReturn.city,agendaStayDate:agendaStayReturn.agendaStayDate,agendaStayFilter:agendaStayReturn.agendaStayFilter,agendaStayCategory:agendaStayReturn.agendaStayCategory}}>Back to Agenda</Link></div>}
    {explore?<><div id="explore-atlas" className={"ww-atlas"+(searchOrigin?" ww-atlas-active":"")}>{toolbar}{scope}
      {searchOrigin&&<><div className="ww-atlas-map">{map}</div><div className="ww-atlas-focus-slot">{focus&&<ExploreFocus place={focus} position={visible.indexOf(focus)+1} total={visible.length} category={category} attractions={attractions} activeLocationLabel={activeLocationLabel} cityAnchor={cityAnchor} onOpen={showDetails}/>}</div></>}
    </div>{searchOrigin?<>{explore&&searchOrigin&&<div className="ww-results-jump ww-shell"><a href="#explore-results" onClick={event=>{event.preventDefault();const result=document.getElementById('explore-results');result?.focus({preventScroll:true});result?.scrollIntoView({block:'start'});}}>Jump to place results</a></div>}<div className="ww-shell">{results}</div></>:recovery}</>:
    <><header className="ww-heading ww-shell"><div><span className="ww-kicker">FOOD &amp; DINING</span><h1>A taste of somewhere.</h1><p>Find your favorite food nearby. Choose a cuisine and find your next bite.</p></div></header>{toolbar}{searchOrigin?<div className="ww-explore-layout ww-shell">{map}{results}</div>:recovery}</>}
    <details className="ww-explore-map-credits ww-shell"><summary>Map credits & visiting tips</summary><p>© <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Some listings use Photon, Tripadvisor or city open data. Distances are straight-line estimates. Check reviews and opening hours before visiting.</p></details>

    <ExplorePlaceDetails detailDialog={detailDialog} detailPlace={detailPlace} onClose={()=>setDetailPlace(null)}
      explore={explore} attractions={attractions} category={category} group={group} essentials={essentials}
      staleResults={staleResults} failedPhotos={failedPhotos} reportPhotoError={reportPhotoError}
      tripLocation={tripLocation} activeLocationLabel={activeLocationLabel} cityAnchor={cityAnchor}/>
  </main>;
}
