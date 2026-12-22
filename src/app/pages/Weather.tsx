import ScrollablePanel from '../components/ScrollablePanel';
import {ActionButton} from '../design/ActionButton';
import {CitySearchInput,citySuggestionLabel} from '../components/CitySearchInput';
import ServiceNotice from '../components/ServiceNotice';
import LocationRecovery from '../components/LocationRecovery';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import {fetchLocalEventCity} from '../../utils/eventCities.mjs';
import {useLocation} from 'react-router-dom';
import {FiSun,FiMoon,FiCloud,FiCloudRain,FiCloudSnow,FiCloudLightning,FiWind,FiMinus} from 'react-icons/fi';
import {discoveryTripReturn} from '../../utils/discoveryTrip';
import {readItineraries,tripDate as dateAt,validDate} from '../../utils/pipItinerary.mjs';
import {readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import {destinationSavedPlaces} from '../../utils/itineraryDestination';
import {favoriteTripCity} from '../../utils/itineraryFavorites';
import {distanceKm} from '../../utils/discovery.mjs';
import {useTrip} from '../components/TripContext';
import {tripAdjustmentOptions} from '../components/TripAdjustment';
import {publicExploreDestination} from '../../utils/pipDestination.mjs';
import {locationInputError} from '../../utils/locationValidation.mjs';
import {lazy,Suspense,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {coordinate} from '../../utils/mapData.mjs';
import {searchCities} from '../../utils/mapProviders.mjs';
import {fetchWeather} from '../../utils/travelWeather.ts';
import {describeWeather,travelAdvice} from '../../utils/weatherData.mjs';
import {TravelEssentialsVisitContext} from '../components/TravelEssentialsVisit';
import TravelBuddy from '../components/TravelBuddy/TravelBuddy';
import '../../wander.css';

import type {FormEvent,ReactNode} from 'react';
import type {SkyScene} from './WeatherAtmosphere';
import type {SearchLocation} from '../../utils/mapProviders.mjs';
const TripDayWeather=lazy(()=>import('./TripDayWeather'));
type WeatherLocation = SearchLocation & {deviceLocation?: boolean};
const value=(n: number | null | undefined,suffix='')=>n===null||n===undefined?'—':`${Math.round(n)}${suffix}`;
function WeatherGlyph({label,day=true}:{label:string;day?:boolean}){
 const Glyph=label==='Clear sky'?(day?FiSun:FiMoon):label==='Rain or showers'?FiCloudRain:label==='Thunderstorm'?FiCloudLightning:label==='Snow'?FiCloudSnow:label==='Fog'?FiWind:label==='Overcast'||label==='Partly cloudy'?FiCloud:FiMinus;
 return <Glyph aria-hidden="true" focusable="false"/>;
}
function providerLabel(){
 try{return new URL(process.env.REACT_APP_WEATHER_URL||'https://api.open-meteo.com/v1/forecast').hostname==='api.open-meteo.com'?'Open-Meteo':'Forecast provider';}
 catch{return 'Forecast provider';}
}

export default function Weather({switcher,onSkyChange}:{switcher?:ReactNode;onSkyChange?:(sky:SkyScene)=>void}={}){
 const linkedSearch=useLocation().search;
 const visit=useContext(TravelEssentialsVisitContext);
 const restored=useRef(visit?.weather?.search===linkedSearch?visit.weather:undefined).current;
 const previousSearch=useRef(linkedSearch),fetchedAt=useRef(restored?.fetchedAt??0);
 const resumeForecast=useRef(restored?.forecast&&Date.now()-fetchedAt.current<5*60_000?restored.forecast:null);
 const forecastLocation=useRef(resumeForecast.current?restored?.location:null);
 const {trip}=useTrip();
 const [tripDate,setTripDate]=useState<string|null>(restored?.tripDate??null);
 const [tripReturn,setTripReturn]=useState<string|null>(restored?.tripReturn??null);
 const [location,setLocation]=useState<WeatherLocation | null>(restored?.location??null),[weather,setWeather]=useState<Awaited<ReturnType<typeof fetchWeather>> | null>(resumeForecast.current),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[query,setQuery]=useState(restored?.query??''),[results,setResults]=useState<SearchLocation[]>([]),[searching,setSearching]=useState(false),[locating,setLocating]=useState(false);
 const [localCityName,setLocalCityName]=useState(restored?.localCityName??'');
 const [permissionDenied,setPermissionDenied]=useState(restored?.permissionDenied??false);
 useLayoutEffect(()=>{if(visit)visit.weather={search:linkedSearch,location,forecast:forecastLocation.current===location?weather:null,fetchedAt:fetchedAt.current,tripDate,tripReturn,localCityName,permissionDenied,query};},[visit,linkedSearch,location,weather,tripDate,tripReturn,localCityName,permissionDenied,query]);
 const cityInput=useRef<HTMLInputElement>(null);
 const lifecycle=useRef<{geo: number; search: AbortController | null; cityName: AbortController | null; live: boolean}>({geo:0,search:null,cityName:null,live:true}).current;
 const locate=useCallback(()=>{
  lifecycle.search?.abort();
  lifecycle.search=null;
  lifecycle.cityName?.abort();
  lifecycle.cityName=null;
  setSearching(false);
  setResults([]);
  const id=++lifecycle.geo;
  const current=()=>lifecycle.live&&lifecycle.geo===id;
  const unavailable=(problem?: {code: number})=>{
   if(!current())return;
   setLocating(false);
   setPermissionDenied(problem?.code===1);
   setStatus('Location unavailable. Search for a city instead.');
  };
  if(!navigator.geolocation?.getCurrentPosition){unavailable();return;}
  setLocating(true);
  setPermissionDenied(false);
  setStatus('Finding your location…');
  requestDeviceLocation(navigator.geolocation,{enableHighAccuracy:false,timeout:6500,maximumAge:60000},(p: GeolocationPosition)=>{
   if(!current())return;
   const point=coordinate(p.coords.latitude,p.coords.longitude);
   if(!point){unavailable();return;}
   setTripDate(null);setTripReturn(null);
   setLocating(false);
   setLocalCityName('');
   setLocation({lat:Number(point.lat.toFixed(2)),lng:Number(point.lng.toFixed(2)),label:'Nearby forecast',deviceLocation:true});
   const controller=new AbortController();
   lifecycle.cityName=controller;
   const timer=setTimeout(()=>controller.abort(),8000);
   fetchLocalEventCity(p.coords,controller.signal).then(city=>{
    if(current()&&!controller.signal.aborted&&city?.name)setLocalCityName(city.name);
   }).catch(()=>{}).finally(()=>clearTimeout(timer));
   setStatus('Showing the forecast near you.');
  },unavailable,current);
 },[lifecycle]);
 useEffect(()=>{
  lifecycle.live=true;
  const params=new URLSearchParams(linkedSearch),linked=publicExploreDestination(params),date=params.get('date');
  const canResume=restored&&previousSearch.current===linkedSearch&&restored.search===linkedSearch;
  previousSearch.current=linkedSearch;
  if(canResume){/* Keep the previously selected city and exact trip-day context. */}
  else if(linked){setTripDate(validDate(date)?date:null);setTripReturn(discoveryTripReturn(params));lifecycle.geo++;lifecycle.cityName?.abort();lifecycle.search?.abort();setSearching(false);setLocating(false);setStatus('');setResults([]);setLocation(linked);}
  else locate();
  return()=>{lifecycle.live=false;lifecycle.geo++;lifecycle.cityName?.abort();lifecycle.search?.abort();};
 },[lifecycle,linkedSearch,locate,restored]);
 useEffect(()=>{
  if(!location)return;
  if(location===restored?.location&&resumeForecast.current)return;
  const c=new AbortController();const timeout=setTimeout(()=>c.abort('timeout'),15000);
  setBusy(true);setError('');setWeather(null);
  fetchWeather(location,c.signal).then(w=>{if(!c.signal.aborted){forecastLocation.current=location;fetchedAt.current=Date.now();setWeather(w);}}).catch(()=>{
   if(!c.signal.aborted||c.signal.reason==='timeout')setError(c.signal.reason==='timeout'?'The forecast is taking longer than usual. Please try again.':'We couldn’t load the latest forecast. Please try again.');
  }).finally(()=>{clearTimeout(timeout);if(!c.signal.aborted||c.signal.reason==='timeout')setBusy(false);});
  return()=>{clearTimeout(timeout);c.abort();};
 },[location,restored]);
 function select(city: SearchLocation){setTripDate(null);setTripReturn(null);setPermissionDenied(false);lifecycle.geo++;lifecycle.cityName?.abort();setLocating(false);setLocation(city);setStatus('');setResults([]);}
 async function find(e: FormEvent<HTMLFormElement>){e.preventDefault();lifecycle.search?.abort();lifecycle.search=null;setSearching(false);setResults([]);const invalid=locationInputError(query,{coordinates:true});if(invalid){setStatus(invalid);return;}lifecycle.geo++;lifecycle.cityName?.abort();setLocating(false);const c=new AbortController();lifecycle.search=c;setSearching(true);setStatus('');setResults([]);const timer=setTimeout(()=>c.abort('timeout'),12000);try{const cities=await searchCities(query,c.signal);if(c.signal.aborted)return;if(cities.length===1&&!cities[0].suggestion)select(cities[0]);else if(cities.length)setResults(cities);else setStatus('No city found. Try another city name.');}catch(e){if(lifecycle.live&&lifecycle.search===c&&(!c.signal.aborted||c.signal.reason==='timeout'))setStatus(c.signal.reason==='timeout'?'City search is taking longer than usual. Try again.':e instanceof Error?e.message:'We couldn’t find that city right now. Try again.');}finally{clearTimeout(timer);if(lifecycle.search===c&&lifecycle.live)setSearching(false);}}
 const locationTitle=location?.deviceLocation?(localCityName||location.label):location?.label;
 const current=weather?.current,condition=describeWeather(current?.code);
 const today=current?.time?.slice(0,10);
 const todayForecast=weather?.days.find(day=>day.date===today);
 const tripDay=tripDate?weather?.days.find(day=>day.date===tripDate):null;
 const dateLabel=tripDate?new Intl.DateTimeFormat('en-AU',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(tripDate+'T12:00:00Z')):'';
 const rainyTrip=Boolean(!busy&&!error&&tripReturn&&tripDate&&tripDay?.rain!=null&&tripDay.rain>=40);
 const plan=rainyTrip?readItineraries().find(p=>p.id===new URLSearchParams(linkedSearch).get('trip')):undefined;
 const city=plan?favoriteTripCity(plan):null;
 const dayPlan=plan?.days.find((_,index)=>dateAt(plan.startDate,index)===tripDate);
 const alternatives=plan&&city&&location&&distanceKm(city,location)<=25&&dayPlan&&tripDate
  ?tripAdjustmentOptions(plan,dayPlan,tripDate,readTripLifecycle(plan.id),city.zone,destinationSavedPlaces(city,trip.saved)):null;
 const weatherSource=providerLabel();
 // A quiet, data-driven atmosphere, never a live image of the selected place.
 const sky:SkyScene=!current||busy||error?'neutral':condition.label==='Thunderstorm'?'storm':condition.label==='Rain or showers'?'rain':condition.label==='Snow'?'snow':condition.label==='Fog'?'fog':condition.label==='Overcast'||condition.label==='Partly cloudy'?'cloud':condition.label==='Clear sky'?(current.isDay?'clear':'night'):'neutral';
 useEffect(()=>{onSkyChange?.(sky);},[onSkyChange,sky]);
 const palette=sky==='clear'?['#ad9259','#16484f','#346968']:(sky==='cloud'||sky==='fog')?['#839b9b','#344a53','#506c70']:(sky==='rain'||sky==='storm')?['#536b81','#162b3c','#365766']:sky==='snow'?['#8eacba','#2c465c','#536f83']:sky==='night'?['#516883','#112238','#293c58']:null;
 const atmosphere=palette?{background:`radial-gradient(ellipse at 100% 0,${palette[0]},transparent 65%),linear-gradient(145deg,${palette[1]},${palette[2]})`}:undefined;
 const regularWeather=<>
 <section className="ww-panel ww-search"><form noValidate onSubmit={find}><CitySearchInput onCityPick={city=>{lifecycle.search?.abort();lifecycle.search=null;setSearching(false);const label=citySuggestionLabel(city);setQuery(label);select({...city,label});}} hideSuggestions={searching||results.length>0} ref={cityInput} aria-label="City or coordinates" placeholder="Search a city" value={query} onChange={e=>{lifecycle.search?.abort();lifecycle.search=null;setSearching(false);setResults([]);setQuery(e.target.value);setStatus('');}} aria-invalid={/^(Enter|No |We couldn|City search)/.test(status)} aria-describedby={status?'location-search-status':undefined} required/><ActionButton type="submit" variant="primary" disabled={searching}>{searching?'Searching…':'Search'}</ActionButton><ActionButton disabled={locating} onClick={locate}>◎ Use my location</ActionButton></form>{status&&<p id="location-search-status" role={/^(Enter|No |We couldn|City search)/.test(status)?"alert":"status"}>{status}</p>}{results.length>0&&<ScrollablePanel label="Matching weather cities" initialItems={4} mobileOnly><div className="ww-results">{results.map((c,i)=><button type="button" key={c.label+i} data-scroll-item onClick={()=>select(c)}>{c.label}</button>)}</div></ScrollablePanel>}</section>
 <div className="ww-weather-grid"><section className="ww-weather-hero" data-sky={sky} style={atmosphere}><span className="ww-kicker">CURRENT WEATHER</span><h2>{locationTitle||"Choose a city"}</h2>{!location?<LocationRecovery compact blocked={permissionDenied} locating={locating} purpose="Use your location for the nearby forecast, or search any city." onLocate={locate} onManual={()=>cityInput.current?.focus()}/>:busy?<ServiceNotice kind="loading" title="Getting the latest forecast…"/>:error?<ServiceNotice kind="unavailable" title="The forecast is temporarily unavailable." message={error} onRetry={()=>setLocation({...location})}/>:!current?<ServiceNotice kind="empty" compact title="No current conditions were returned." message="If a daily forecast is available, you can still see it below."/>:<><div className="ww-weather-main"><span className="ww-weather-icon" aria-hidden="true" style={sky==='clear'?undefined:{color:'#dcecf4'}}><WeatherGlyph label={condition.label} day={current.isDay}/></span><strong>{value(current.temperature,'°')}</strong><div><span>{condition.label}</span><small>Feels like {value(current.feelsLike,'°C')}</small></div></div><div className="ww-metrics"><span>Humidity <b>{value(current.humidity,'%')}</b></span><span>Wind <b>{value(current.wind,' km/h')}</b></span><span>Rain today <b>{value(todayForecast?.rain,'%')}</b></span></div><p className="ww-small">{weatherSource} · {weather!.timezone}{current.time&&' · Conditions as of '+current.time.replace('T',' ')}</p></>}</section>
 <TravelBuddy city={location?.deviceLocation?(localCityName||undefined):location?.label} weather={weather} location={location}/></div>
 {weather&&<><section className="ww-panel ww-forecast"><h2 className="ww-section-title">{tripDate?'Other forecast days':'Your next 7 days'}</h2>{weather.days.some(day=>day.date!==tripDate)?<>{weather.discardedDays>0&&<ServiceNotice kind="partial" title="Some daily forecasts were missing or incomplete."/>}<div className="ww-forecast-grid">{weather.days.filter(day=>day.date!==tripDate).map(day=>{
  const description=describeWeather(day.code);
  return <article key={day.date}><b>{day.date===today?'Today':new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}).format(new Date(day.date+'T12:00:00Z'))}</b><span role="img" aria-label={description.label}><WeatherGlyph label={description.label}/></span><strong>{value(day.high,'°')} <small>{value(day.low,'°')}</small></strong><small>Rain {value(day.rain,'%')}</small></article>;
 })}</div></>:<ServiceNotice kind="unavailable" compact title="Daily forecast unavailable." message="Current conditions are shown above. Try again for the daily forecast." onRetry={()=>{if(location)setLocation({...location});}}/>}</section><section className="ww-panel ww-packing"><h2>Dress and pack for your day</h2><p className="ww-small">Based on today’s temperatures, rain, wind and UV when available.</p><ScrollablePanel label="Packing advice" initialItems={3} mobileOnly><div className="ww-advice-grid">{travelAdvice(weather).map((t,i)=><article key={t.title} data-scroll-item id={'weather-advice-'+i} tabIndex={-1}><h3><span aria-hidden="true">{t.icon}</span> {t.title}</h3><p>{t.text}</p></article>)}</div></ScrollablePanel></section></>}
 </>;
 return <main className="ww-page ww-weather"><div className="ww-shell">{switcher}{!tripDate&&<header className="ww-heading"><div><span className="ww-kicker">TRAVEL FORECAST</span><h1>Chase the sunshine.</h1><p>Choose a city or use your location to check the forecast.</p></div></header>}
 {tripDate&&<Suspense fallback={<p role="status">Opening trip-day forecast…</p>}><TripDayWeather
  title={locationTitle||'Trip destination'} dateLabel={dateLabel} tripReturn={tripReturn}
  canReplan={Boolean(alternatives?.eligible.length)} pending={busy||(!weather&&!error)} failed={!!error}
  tripDay={tripDay??undefined} hasForecast={!!weather?.days.length}/></Suspense>}
 {tripDate?<details className="ww-panel ww-trip-weather-secondary"><summary>Today’s weather and other forecast days</summary>{regularWeather}</details>:regularWeather}
 </div></main>;
}
