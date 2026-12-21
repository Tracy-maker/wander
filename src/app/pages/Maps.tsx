import {accommodationTypeLabel, accommodationTypes} from '../../utils/accommodationTypes';
import {accommodationFacilityOptions, accommodationFacilityStatus, type AccommodationFacility} from '../../utils/accommodationFacilities';
import AccommodationFacilityFilter from '../components/AccommodationFacilityFilter';
import {CitySearchInput,citySuggestionLabel} from '../components/CitySearchInput';
import ServiceNotice from '../components/ServiceNotice';
import ScrollablePanel from '../components/ScrollablePanel';
import LocationRecovery from '../components/LocationRecovery';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import {fetchLocalEventCity} from '../../utils/eventCities.mjs';
import {EXPLORE_GROUPS, EXPLORE_CATEGORIES, EXPLORE_LABELS} from '../../utils/exploreCategories.mjs';
import type {ExploreGroup} from '../../utils/exploreCategories.mjs';
import {Link,useLocation,useNavigate,useSearchParams} from 'react-router-dom';
import {publicDestinationLink,publicExploreDestination} from '../../utils/pipDestination.mjs';
import {locationInputError} from '../../utils/locationValidation.mjs';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {FiInfo,FiMapPin,FiSearch,FiNavigation,FiSliders,FiSun,FiCompass,FiCoffee,FiHome,FiBriefcase,FiTruck} from 'react-icons/fi';
import {SavePlace} from '../components/TripContext';
import SaveAccommodationFavorite from '../components/SaveAccommodationFavorite';
import AddStayToTrip from '../components/AddStayToTrip';
import AddDiscoveryTripStop from '../components/AddDiscoveryTripStop';
import {accommodationFavorite,placeItem,weatherPreference,weatherOrder} from '../../utils/tripPlan.mjs';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {describeWeather} from '../../utils/weatherData.mjs';
import Map from '../components/Map/Map';
import '../../wander.css';
import './explore-ui.css';
import { coordinate, safeLink } from '../../utils/mapData.mjs';
import {favoriteCityFromSearch} from '../../utils/favoriteCities.mjs';
import { CUISINES, rankPlaces, fetchGlobalPlaceFeed, ratingOptions, matchesCuisine, placePhotoCandidates, prioritizePlacePhotos, dedupeNearbyPlaces, distanceKm, mapsSearchLink } from '../../utils/discovery.mjs';
import {guidePlaces} from '../../utils/attractionGuide.mjs';
import { searchCities, searchPlaces } from '../../utils/mapProviders.mjs';

import type {FormEvent} from 'react';
import type {FailedPhotos, MappedPlace, MapPoint, RankedPlace} from '../../utils/discovery.mjs';
import type {SearchLocation} from '../../utils/mapProviders.mjs';
type SearchMode = 'restaurants' | 'attractions';
const button='ww-map-btn disabled:opacity-50';
const field='ww-map-input';
const groupIcons={sights:FiCompass,food:FiCoffee,stays:FiHome,transport:FiTruck,essentials:FiBriefcase};
function ExploreResultCards({enabled,revision,children}: {enabled:boolean;revision:number;children:React.ReactNode}){
 return <ScrollablePanel label="Place result cards" className={enabled?"ww-explore-results-panel":undefined} resetKey={revision} mobileItems={3} compactOnMobile={enabled} mobileOnly={!enabled} reserveHint={enabled}>{children}</ScrollablePanel>;
}
function directionsUrl(p: MappedPlace){const point=coordinate(p.latitude,p.longitude);return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(point?point.lat+','+point.lng:[p.name,p.address].filter(Boolean).join(' '));}
function FoodDirections({place}: {place: MappedPlace}){return <a className="ww-food-directions" href={directionsUrl(place)} target="_blank" rel="noreferrer" aria-label={'Get directions to '+place.name}><FiMapPin aria-hidden="true"/><span>Directions</span></a>;}

function StayFacts({place,stale}:{place:MappedPlace;stale:boolean}){
 const facilities=accommodationFacilityOptions.filter(([id])=>accommodationFacilityStatus(place.accommodationFacilities,id,stale)==='yes').map(([,label])=>label);
 const official=safeLink(place.officialWebsite),listed=!place.source?.includes('Photon')?safeLink(place.website):null;
 return <>{facilities.length>0&&<p className="ww-small">Listed facilities: {facilities.join(', ')}</p>}{(official||listed)&&<a className="ww-small" href={official||listed||undefined} target="_blank" rel="noreferrer">{official?'Official website':'Listed website'}</a>}</>;
}
function PlacePhoto({place,failedUrls=[],onPhotoError,reusableOnly=false}: {reusableOnly?:boolean;place: MappedPlace; failedUrls?: string[]; onPhotoError?: (id: string, url: string) => void}){
 const [localFailed,setLocalFailed]=useState<string[]>([]);
 const candidates=placePhotoCandidates(place);
 const candidate=candidates.find(c=>(!reusableOnly||!!c.credit)&&!localFailed.includes(c.url)&&!failedUrls.includes(c.url));
 const photo=candidate?.credit,url=candidate?.url;
 useEffect(()=>setLocalFailed([]),[place.id]);
 function failed(){if(!url)return;setLocalFailed(previous=>previous.includes(url)?previous:[...previous,url]);onPhotoError?.(place.id,url);}
 return url?<figure className="ww-guide-photo"><img key={url} src={url} alt={place.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={failed}/>{photo?<figcaption>Photo: <a href={photo.source} target="_blank" rel="noreferrer">{photo.author}</a> · {photo.licenseUrl?<a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>:photo.license}</figcaption>:null}</figure>:null;
}
export default function Maps({mode='restaurants'}: {mode?: SearchMode}) {
  const explore=mode==='attractions';
  const [params,setParams]=useSearchParams();
  const route=useLocation(),navigate=useNavigate();
  const agendaStayReturn=route.state?.agendaStayReturn;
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
  const [weather,setWeather]=useState<Awaited<ReturnType<typeof fetchWeather>> | null>(null);const [weatherAware,setWeatherAware]=useState(false);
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
  const [places,setPlaces]=useState<MappedPlace[]>([]),[staleResults,setStaleResults]=useState(false);
  const [failedPhotos,setFailedPhotos]=useState<FailedPhotos>({});
  const reportPhotoError=useCallback((id: string,url: string)=>setFailedPhotos(old=>(old[id]||[]).includes(url)?old:{...old,[id]:[...(old[id]||[]),url]}),[]);
  const [listRevision,setListRevision]=useState(0);
  const [selected,setSelected]=useState<string | null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [hasSearched,setHasSearched]=useState(false);
  const [searchedArea,setSearchedArea]=useState<MapPoint | null>(null);
  const placesRequest=useRef<AbortController | null>(null), cityRequest=useRef<AbortController | null>(null), locationNameRequest=useRef<AbortController | null>(null), geoRequest=useRef(0), cards=useRef<Record<string,HTMLElement | null>>({});
  const mounted=useRef(false),cityInput=useRef<HTMLInputElement>(null);
  const initialised=useRef(false);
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
  useEffect(()=>{if(!attractions||essentials||!searchedArea)return;const c=new AbortController();setWeather(null);const timer=setTimeout(()=>c.abort(),10000);fetchWeather(searchedArea,c.signal).then(w=>{if(!c.signal.aborted)setWeather(w);}).catch(()=>{}).finally(()=>clearTimeout(timer));return()=>{clearTimeout(timer);c.abort();};},[attractions,essentials,searchedArea]);
  const historical=visible.some(p=>p.historical);
  function resetList(){setListRevision(revision=>revision+1);setSelected(null);}
  const load=useCallback(async (point: MapPoint,searchType: SearchMode,food='',range=10,city='',filter='')=>{
    placesRequest.current?.abort();
    const controller=new AbortController(); placesRequest.current=controller;
    setBusy(true); setError(''); setPlaces([]);setStaleResults(false);setFailedPhotos({}); setSelected(null); setListRevision(revision=>revision+1); setHasSearched(true); setSearchedArea(point);
    const timer=setTimeout(()=>controller.abort('timeout'),35000);
    try { let result: MappedPlace[] | undefined,stale=false;try{const feed=await fetchGlobalPlaceFeed(searchType,point,food,controller.signal,range,city,filter);result=feed.places;stale=feed.stale;}catch(e){if(controller.signal.aborted||filter)throw e;}if(!filter&&(!result||(searchType!=='restaurants'&&!result.length))){result=await searchPlaces(searchType,point,controller.signal);stale=false;}if(placesRequest.current===controller&&!controller.signal.aborted){setPlaces(result ?? []);setStaleResults(stale);} }
    catch(err){if(placesRequest.current===controller && (!controller.signal.aborted || controller.signal.reason==='timeout')) setError('Search unavailable. Try again.');}
    finally {clearTimeout(timer);if(placesRequest.current===controller) setBusy(false);}
  },[]);
  const clearResults=useCallback(()=>{
    placesRequest.current?.abort(); placesRequest.current=null; setBusy(false);setPlaces([]);setStaleResults(false);setSelected(null);setListRevision(revision=>revision+1);setHasSearched(false);setSearchedArea(null);setError('');setRating('');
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
  useEffect(()=>{if(!searchOrigin)return;load(searchOrigin,type,cuisine,radius,providerCity,category);return()=>{placesRequest.current?.abort();};},[searchOrigin,type,cuisine,radius,providerCity,category,load]);
  const onMove=useCallback((p: MapPoint)=>{const valid=coordinate(p.lat,p.lng);if(valid)setCenter(valid);},[]);
  async function findCity(event: FormEvent<HTMLFormElement>){
    event.preventDefault();cityRequest.current?.abort();cityRequest.current=null;setSearching(false);setCities([]);const invalid=locationInputError(query,{coordinates:true});if(invalid){setCityError(invalid);return;}const c=new AbortController();cityRequest.current=c;
    ++geoRequest.current;locationNameRequest.current?.abort();setLocating(false);setLocationStatus('');
    setSearching(true);setCityError('');setCities([]);
    const timer=setTimeout(()=>c.abort('timeout'),12000);
    try{const result=await searchCities(query,c.signal);if(cityRequest.current!==c || c.signal.aborted)return;if(result.length===1&&!result[0].suggestion)chooseManualCity(result[0]);else if(result.length)setCities(result);else setCityError('No city found. Try another city name.');}
    catch(e){if(cityRequest.current===c && (!c.signal.aborted || c.signal.reason==='timeout'))setCityError(c.signal.reason==='timeout'?'City search is taking longer than usual. Try again.':'We couldn’t find that city right now. Please try again.');}
    finally{clearTimeout(timer);if(cityRequest.current===c)setSearching(false);}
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
  return <main className={explore?"ww-page ww-explore ww-explore-directory":"ww-page ww-explore"}>
    {linkedLodging&&agendaStayReturn?.city&&<Link className="ww-small" to={{pathname:"/events",search:agendaStayReturn.search,hash:agendaStayReturn.hash}} state={{agendaStayCity:agendaStayReturn.city,agendaStayDate:agendaStayReturn.agendaStayDate,agendaStayFilter:agendaStayReturn.agendaStayFilter}}>Back to Agenda</Link>}
    <header className="ww-heading max-w-7xl mx-auto"><div><span className="ww-kicker">{explore?'EXPLORE THE WORLD':'FOOD & DINING'}</span><h1>{explore?'Find a little wonder.':'A taste of somewhere.'}</h1><p>{explore?'Find places to visit, eat and stay.':'Find your favorite food nearby. Choose a cuisine and find your next bite.'}</p></div></header>
    <section className={"max-w-7xl mx-auto ww-map-toolbar ww-discovery-toolbar mb-4"+(explore?" ww-explore-toolbar":"")} aria-label={explore?"Explore search and filters":"Food search and filters"}
    >
      <div className="ww-discovery-search-row"><div className="ww-discovery-area"><span className="ww-discovery-location-icon"><FiMapPin aria-hidden="true"/></span><div><span className="ww-discovery-label">Exploring</span><p className="ww-discovery-area-name"> <span className="sr-only">Map area: </span>{!searchOrigin&&locating?'Finding your location…':activeLocationLabel==='Current location'?(localCityName||'Nearby places'):activeLocationLabel}<span className="sr-only">.</span></p>{agendaDestination&&<Link className="ww-small ww-explore-agenda-link" to={publicDestinationLink('/events',agendaDestination)}>Events &amp; holidays</Link>}{locationStatus&&(!outsideNamedArea||locationStatus!=='Location found.')&&(searchOrigin||!locating)&&<p role="status" className="ww-discovery-location-status">{locationStatus}</p>}</div></div>
      <form noValidate onSubmit={findCity} className="ww-discovery-search"><label className="sr-only" htmlFor="map-city">City or coordinates</label><div className="ww-discovery-search-field"><FiSearch aria-hidden="true"/><CitySearchInput onCityPick={city=>{cityRequest.current?.abort();cityRequest.current=null;setSearching(false);setCities([]);setCityError('');const label=citySuggestionLabel(city);setQuery(label);chooseManualCity({...city,label});}} hideSuggestions={searching||cities.length>0} id="map-city" ref={cityInput} className={field} value={query} onChange={e=>{cityRequest.current?.abort();cityRequest.current=null;setSearching(false);setCities([]);setQuery(e.target.value);setCityError('');}} aria-invalid={!!cityError} aria-describedby={cityError?"map-city-error":undefined} maxLength={100} placeholder={explore?"Search any city or coordinates":"Find a city or coordinates"} required/></div><button className={button+' ww-discovery-search-button'} disabled={searching}>{searching?'Searching…':'Search'}</button><button type="button" className={button+' ww-discovery-locate'} disabled={locating} onClick={locate}><FiNavigation aria-hidden="true"/>{locating?'Locating…':'Use my location'}</button></form></div>
      {cityError&&<p id="map-city-error" role="alert" className="text-red-700 text-sm">{cityError}</p>}
      {cities.length>0&&<ul className="border rounded-lg divide-y">{cities.map(c=><li key={c.label}><button className="w-full text-left p-3 hover:bg-blue-50" onClick={()=>chooseManualCity(c)}>{c.label}</button></li>)}</ul>}
      {explore&&<div className="ww-explore-options" role="group" aria-label="What are you looking for?">
        {EXPLORE_GROUPS.map(([id,label])=>{
          const Icon=groupIcons[id];
          return <button type="button" key={id} aria-pressed={group===id} onClick={()=>chooseGroup(id)}><Icon aria-hidden="true"/><span>{label}</span></button>;
        })}
      </div>}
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
    </section>
    {attractions&&!essentials&&searchOrigin&&<div className="ww-sight-scope max-w-7xl mx-auto">
      {namedSightCity&&<div className="ww-sight-scope-controls" role="group" aria-label="Sights search area">
        <button type="button" aria-pressed={citySights} onClick={()=>chooseSightScope('city')}>City &amp; surrounds</button>
        <button type="button" aria-pressed={!citySights} onClick={()=>chooseSightScope('map')}>Near map center</button>
      </div>}
      <p className="ww-small">{citySights?
        <>Searching within {radius} km of the selected city center, including beyond the visible map.</>:
        <>Within {radius} km of the last search point. Move the map to search another area.</>}</p>
    </div>}
    {explore&&searchOrigin&&<div className="ww-results-jump max-w-7xl mx-auto"><a href="#explore-results" onClick={event=>{event.preventDefault();const result=document.getElementById('explore-results');result?.focus({preventScroll:true});result?.scrollIntoView({block:'start'});}}>Jump to place results</a></div>}
    {!searchOrigin?<div className="max-w-7xl mx-auto">{searching?<p className="ww-small" role="status">Searching for a city…</p>:<LocationRecovery compact blocked={locationStatus.startsWith('Location permission denied')} locating={locating} purpose="Use your location to see places nearby, or search any city." onLocate={locate} onManual={()=>cityInput.current?.focus()}/>}</div>:<div className={`ww-explore-layout max-w-7xl mx-auto${explore?" ww-explore-aligned":""}`}><div className="ww-explore-map"><Map target={target??searchOrigin} onMove={onMove} userLocation={userLocation} places={visible} selectedId={selected} onSelect={selectMarker} onSearchArea={moved?searchMapArea:undefined} searchingArea={busy}/></div><section id="explore-results" tabIndex={-1} aria-label="Nearby places" className="bg-white ww-place-list p-4"><div className="ww-nearby-heading">
      <h2 className="text-xl font-semibold">{category?EXPLORE_LABELS[category]:attractions?'Things to do nearby':'Nearby places'}</h2>
      {!busy&&!error&&visible.length>0&&<p className="ww-nearby-count">{visible.length} {visible.length===1?'matching place':'matching places'}</p>}
    </div>
    <ExploreResultCards enabled={explore} revision={listRevision}>
    {staleResults&&!busy&&!error&&<ServiceNotice kind="partial" title="Live listings are unavailable." message="Showing previously checked places; confirm details before you go."/>}{!busy&&!error&&visible.length>0&&<p className="ww-small">Distances are straight-line. Use Directions for travel routes.</p>}{busy&&<ServiceNotice kind="loading" title="Loading places…"/>}{error&&<ServiceNotice kind="unavailable" title="Nearby places are temporarily unavailable." message="Your search area and filters are still selected. Try again or check another map." externalLink={externalFood} retryLabel="Retry search" onRetry={()=>load(searchedArea||searchOrigin,type,cuisine,radius,providerCity,category)}/>}{!busy&&!error&&hasSearched&&!visible.length&&<ServiceNotice kind="empty" compact title={type==='restaurants'?'No matching food listings found nearby.':category==='lodging'&&(accommodationType||accommodationFacility)?'No matching accommodation in these results.':category?'None found in this area.':'No places found.'} message={type==='restaurants'?'Try a different cuisine or search another area on the map.':category==='lodging'&&(accommodationType||accommodationFacility)?'Clear a filter or widen the distance. Unmapped or unverified facilities do not count as matches.':'Try a wider distance or choose another location.'} externalLink={externalFood}/>}{historical&&<p className="text-sm bg-amber-50 rounded-lg p-3 mb-3">2024 listings · Check opening status. <a className="underline" href="https://data.melbourne.vic.gov.au/explore/dataset/cafes-and-restaurants-with-seating-capacity/" target="_blank" rel="noreferrer">Details</a></p>}{visible.map((p,index)=><article key={p.id} data-scroll-item ref={el=>{cards.current[p.id]=el;}} className={'ww-discovery-card border mb-3 '+(p.id===selected?'border-blue-600 bg-blue-50':'border-gray-200')}><div className="ww-nearby-summary"><div className="ww-nearby-text"><h3 aria-label={p.name} className="text-left font-bold text-lg text-black"><span className="ww-rank" aria-hidden="true">{index+1}</span><span className="sr-only"> </span>{p.name}</h3>{<p className="ww-food-address"><FiMapPin aria-hidden="true"/><span>{p.address||"Street address unavailable · use directions"}</span></p>}{explore?<p className="ww-nearby-meta">
      {category==='lodging'?<span className="ww-nearby-kind">{accommodationTypeLabel(p.kind)}</span>:p.kind&&<span className="ww-nearby-kind">{p.kind.replaceAll('_',' ')}</span>}
      {Number.isFinite(p.distance)&&<span className="ww-nearby-distance">{p.distance.toFixed(1)} km</span>}
      {p.rating!==null&&<span>★ {p.rating} / 5{p.num_reviews?` · ${p.num_reviews} reviews`:''}</span>}
    </p>:<p className="text-sm">{p.rating!==null?`★ ${p.rating} / 5 · `:''}{p.rating!==null&&p.num_reviews?`${p.num_reviews} reviews · `:''}{Number.isFinite(p.distance)?p.distance.toFixed(1)+' km':''}</p>}
    {essentials&&!p.hours&&<span className="ww-nearby-kind ww-nearby-hours">Opening hours not confirmed.</span>}</div>{(!explore||category==='lodging')&&<PlacePhoto reusableOnly={category==='lodging'} place={p} failedUrls={failedPhotos[p.id]} onPhotoError={reportPhotoError}/>}</div>{Array.isArray(p.cuisine)&&p.cuisine.length>0&&<p className="text-sm">{p.cuisine.map(c=>typeof c==='string'?c:c.name).filter(Boolean).join(', ')}</p>}{!explore&&!attractions&&typeof p.description==='string'&&p.description.trim()&&<p className="ww-food-description">{p.description.slice(0,240)}{p.description.length>240?'…':''}</p>}{!explore&&attractions&&(safeLink(p.web_url)!||(safeLink(p.officialWebsite||p.website)!&&!p.source?.includes('Photon'))||safeLink(p.guideUrl)!)&&<div className="ww-place-route-links">{safeLink(p.web_url)!&&<a href={safeLink(p.web_url)!} target="_blank" rel="noreferrer">Tripadvisor</a>}{safeLink(p.officialWebsite||p.website)!&&!p.source?.includes('Photon')&&<a href={safeLink(p.officialWebsite||p.website)!} target="_blank" rel="noreferrer">Website</a>}{attractions&&safeLink(p.guideUrl)!&&<a href={safeLink(p.guideUrl)!} target="_blank" rel="noreferrer">Visitor guide</a>}</div>}{category==='lodging'&&<StayFacts place={p} stale={staleResults}/>}<div className="ww-food-actions ww-card-action-row"><button type="button" className="ww-place-details-link" aria-label={"Explore "+p.name} onClick={()=>showDetails(p)}><FiInfo aria-hidden="true"/><span>Details</span></button><FoodDirections place={p}/>{category==='lodging'?<SaveAccommodationFavorite item={accommodationFavorite(p,favoriteCityFromSearch(activeLocationLabel,cityAnchor,p))}/>:<SavePlace item={placeItem(p,attractions?'attraction':'food',favoriteCityFromSearch(activeLocationLabel,cityAnchor,p))}/>}</div></article>)}
    </ExploreResultCards>
    </section></div>}<details className="ww-explore-map-credits max-w-7xl mx-auto"><summary>Map credits & visiting tips</summary><p>© <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Some listings use Photon, Tripadvisor or city open data. Distances are straight-line estimates. Check reviews and opening hours before visiting.</p></details>
    <dialog ref={detailDialog} className="ww-place-detail" aria-labelledby="ww-place-title" onClose={()=>setDetailPlace(null)} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
      {detailPlace&&<div className="ww-place-detail-inner"><div className="ww-detail-heading"><div><span className="ww-kicker">{group==='transport'&&attractions?'TRANSPORT':group==='stays'?'STAYS':essentials?'TRAVEL ESSENTIALS':attractions?'A LITTLE ADVENTURE':'YOUR NEXT BITE'}</span><h2 id="ww-place-title">{detailPlace.name}</h2></div><button type="button" className="ww-detail-close" aria-label="Close place details" autoFocus onClick={()=>detailDialog.current!.close()}>×</button></div>
      {(!explore||category==='lodging')&&<PlacePhoto reusableOnly={category==='lodging'} place={detailPlace} failedUrls={failedPhotos[detailPlace.id]} onPhotoError={reportPhotoError}/>}
      <p>{detailPlace.rating!==null?'★ '+detailPlace.rating+' / 5 · ':''}{Number.isFinite(detailPlace.distance)?detailPlace.distance.toFixed(1)+' km straight-line distance':''}</p>
      <p>{detailPlace.address||'See map for address'}</p>
      {Array.isArray(detailPlace.cuisine)&&detailPlace.cuisine.length>0&&<p>{detailPlace.cuisine.map(c=>typeof c==='string'?c:c.name).join(', ')}</p>}
      {detailPlace.summary&&<p>{detailPlace.summary}</p>}{!attractions&&typeof detailPlace.description==='string'&&<p>{detailPlace.description.slice(0,500)}</p>}{detailPlace.hours&&<p>Listed hours: {detailPlace.hours}</p>}{detailPlace.source&&<p className="ww-small">Listing source: {detailPlace.source}</p>}{detailPlace.feeChecked&&<p className="ww-small">Listed admission last checked: {detailPlace.feeChecked}</p>}
      {category==='lodging'&&<StayFacts place={detailPlace} stale={staleResults}/>} {explore&&category!=='lodging'&&<div className="ww-place-route-links">
        {safeLink(detailPlace.web_url)&&<a href={safeLink(detailPlace.web_url)??undefined} target="_blank" rel="noreferrer">Tripadvisor</a>}
        {safeLink(detailPlace.officialWebsite||detailPlace.website)&&!detailPlace.source?.includes('Photon')&&<a href={safeLink(detailPlace.officialWebsite||detailPlace.website)??undefined} target="_blank" rel="noreferrer">Website</a>}
        {safeLink(detailPlace.guideUrl)&&<a href={safeLink(detailPlace.guideUrl)??undefined} target="_blank" rel="noreferrer">Visitor guide</a>}
      </div>}
      {explore&&tripLocation&&category!=='lodging'&&<p className="ww-small"><strong>Add to trip</strong> lets you choose a day. <strong>Save</strong> keeps the place in Favorites without adding it to your plan.</p>}
      <div className="ww-detail-actions">{explore&&tripLocation&&category==='lodging'&&<AddStayToTrip place={detailPlace} location={tripLocation}/>} {explore&&tripLocation&&category!=='lodging'&&<AddDiscoveryTripStop item={placeItem(detailPlace,attractions?'attraction':'food',favoriteCityFromSearch(activeLocationLabel,cityAnchor,detailPlace))} location={tripLocation}/>}{category==='lodging'?<SaveAccommodationFavorite item={accommodationFavorite(detailPlace,favoriteCityFromSearch(activeLocationLabel,cityAnchor,detailPlace))}/>:<SavePlace item={placeItem(detailPlace,attractions?'attraction':'food',favoriteCityFromSearch(activeLocationLabel,cityAnchor,detailPlace))}/>}<FoodDirections place={detailPlace}/></div><p className="ww-small">{essentials?'Check access and opening hours before visiting.':'Check opening hours and prices before visiting.'}</p></div>}
    </dialog>
  </main>;
}
