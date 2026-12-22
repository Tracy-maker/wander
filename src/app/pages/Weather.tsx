import ScrollablePanel from '../components/ScrollablePanel';
import {ActionButton} from '../design/ActionButton';
import {CitySearchInput,citySuggestionLabel} from '../components/CitySearchInput';
import ServiceNotice from '../components/ServiceNotice';
import LocationRecovery from '../components/LocationRecovery';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import {fetchLocalEventCity} from '../../utils/eventCities.mjs';
import {useLocation} from 'react-router-dom';
import {FiSun,FiMoon,FiCloud,FiCloudRain,FiCloudSnow,FiCloudLightning,FiWind,FiMinus,FiSearch,FiCrosshair} from 'react-icons/fi';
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
import {classifyCityMatches,withCitySearchDeadline} from '../../utils/citySearchFlow';
import {fetchWeather} from '../../utils/travelWeather.ts';
import {describeWeather,travelAdvice} from '../../utils/weatherData.mjs';
import {TravelEssentialsVisitContext} from '../components/TravelEssentialsVisit';
import '../../wander.css';

import type {FormEvent,ReactNode} from 'react';
import WeatherAtmosphere,{type SkyScene} from './WeatherAtmosphere';
import {useTravelCinema} from './useTravelCinema';
import './travel-cinema.css';
import {cityWeatherVisual,nasaCityView} from '../../utils/cityWeatherVisual';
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
 const cinemaHero=useTravelCinema(!tripDate);
 const [tripReturn,setTripReturn]=useState<string|null>(restored?.tripReturn??null);
 const [location,setLocation]=useState<WeatherLocation | null>(restored?.location??null),[weather,setWeather]=useState<Awaited<ReturnType<typeof fetchWeather>> | null>(resumeForecast.current),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[query,setQuery]=useState(restored?.query??''),[results,setResults]=useState<SearchLocation[]>([]),[searching,setSearching]=useState(false),[locating,setLocating]=useState(false);
 const [adviceSeed]=useState(()=>Math.floor(Math.random()*1_000_000));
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
 async function find(e:FormEvent<HTMLFormElement>){
  e.preventDefault();lifecycle.search?.abort();lifecycle.search=null;setSearching(false);setResults([]);
  const invalid=locationInputError(query,{coordinates:true});if(invalid){setStatus(invalid);return;}
  lifecycle.geo++;lifecycle.cityName?.abort();setLocating(false);
  const c=new AbortController();lifecycle.search=c;setSearching(true);setStatus('');
  try{
   const cities=await withCitySearchDeadline(c,signal=>searchCities(query,signal));
   if(c.signal.aborted)return;
   const match=classifyCityMatches(cities);
   if(match.kind==='exact')select(match.city);
   else if(match.kind==='choices')setResults(match.cities);
   else setStatus('No city found. Try another city name.');
  }catch(e){
   if(lifecycle.live&&lifecycle.search===c&&(!c.signal.aborted||c.signal.reason==='timeout'))setStatus(c.signal.reason==='timeout'?'City search is taking longer than usual. Try again.':e instanceof Error?e.message:'We couldn’t find that city right now. Try again.');
  }finally{if(lifecycle.search===c&&lifecycle.live)setSearching(false);}
 }
 const locationTitle=location?.deviceLocation?(localCityName||location.label):location?.label;
 const current=weather?.current,condition=describeWeather(current?.code);
 const [previewDate,setPreviewDate]=useState<string|null>(null);
 useEffect(()=>{setPreviewDate(null);},[location]);
 const previewDay=!busy&&!error&&previewDate?weather?.days.find(day=>day.date===previewDate):null;
 const sceneCondition=previewDay?describeWeather(previewDay.code):condition;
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
 const sky:SkyScene=(!current&&!previewDay)||busy||error?'neutral':sceneCondition.label==='Thunderstorm'?'storm':sceneCondition.label==='Rain or showers'?'rain':sceneCondition.label==='Snow'?'snow':sceneCondition.label==='Fog'?'fog':sceneCondition.label==='Overcast'||sceneCondition.label==='Partly cloudy'?'cloud':sceneCondition.label==='Clear sky'?(previewDay||current?.isDay?'clear':'night'):'neutral';
 const [failedCityPhoto,setFailedCityPhoto]=useState('');
 const matchedCityPhoto=(sky==='clear'||sky==='night')&&location?cityWeatherVisual(location,locationTitle,sky==='night'?'night':'day'):null;
 const cityPhoto=matchedCityPhoto?.path===failedCityPhoto?null:matchedCityPhoto;
 const satelliteLink=location&&!location.deviceLocation?nasaCityView(location):null;
 useEffect(()=>{onSkyChange?.(sky);},[onSkyChange,sky]);
 const citySearch=<section className="ww-panel ww-search ww-weather-search"><form noValidate onSubmit={find}><CitySearchInput onCityPick={city=>{lifecycle.search?.abort();lifecycle.search=null;setSearching(false);const label=citySuggestionLabel(city);setQuery(label);select({...city,label});}} hideSuggestions={searching||results.length>0} ref={cityInput} aria-label="City or coordinates" placeholder="Search a city" value={query} onChange={e=>{lifecycle.search?.abort();lifecycle.search=null;setSearching(false);setResults([]);setQuery(e.target.value);setStatus('');}} aria-invalid={/^(Enter|No |We couldn|City search)/.test(status)} aria-describedby={status?'location-search-status':undefined} required/><button className="ww-weather-search-submit" type="submit" disabled={searching} aria-label={searching?'Searching…':'Search'} title="Search city"><FiSearch aria-hidden="true"/></button><button className="ww-weather-search-locate" type="button" disabled={locating} onClick={locate} aria-label="Use my location" title="Use my location"><FiCrosshair aria-hidden="true"/></button></form>{status&&<p id="location-search-status" role={/^(Enter|No |We couldn|City search)/.test(status)?"alert":"status"}>{status}</p>}{results.length>0&&<ScrollablePanel label="Matching weather cities" initialItems={4} mobileOnly><div className="ww-results">{results.map((c,i)=><button type="button" key={c.label+i} data-scroll-item onClick={()=>select(c)}>{c.label}</button>)}</div></ScrollablePanel>}</section>;
 const regularWeather=<>
 <section ref={cinemaHero} className={'ww-weather-hero'+(!tripDate?' ww-essentials-cinema':'')} data-sky={sky} data-essentials-chapter="weather" style={{position:'relative',isolation:'isolate',paddingBlock:'clamp(18px,4vw,45px)',...(!tripDate?{}:{paddingInline:'clamp(18px,4vw,45px)'}),marginBottom:20}}>
  <div aria-hidden="true" style={{position:'absolute',inset:0,zIndex:-2,borderRadius:'inherit',overflow:'hidden'}}><WeatherAtmosphere sky={sky} cityPhoto={cityPhoto?.path} onCityPhotoError={()=>setFailedCityPhoto(cityPhoto?.path||'')}/></div>
  <div aria-hidden="true" style={{position:'absolute',inset:0,zIndex:-1,borderRadius:'inherit',background:'linear-gradient(90deg,rgba(13,34,43,.93),rgba(13,34,43,.64) 45%,rgba(13,34,43,.08))'}}/>
  {!tripDate&&<header style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',alignItems:'baseline',marginBottom:14}}><div><span className="ww-kicker">01 / 03 · TRAVEL FORECAST</span><h1 style={{fontSize:'var(--ww-page-title-size)',fontWeight:750,margin:'4px 0',lineHeight:1.13,letterSpacing:'-.03em'}}>Weather for your journey.</h1></div><span style={{fontSize:13,color:'#e5ede6'}}>Choose a city or use your location.</span></header>}
  <div style={{width:'100%',maxWidth:480,marginBottom:22}}>{citySearch}</div>
  <div style={{maxWidth:680,display:'grid',gap:6}}>
  <span className="ww-kicker">{previewDay?`FORECAST · ${new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(previewDay.date+'T12:00:00Z'))}`:"CURRENT WEATHER"}</span><h2 style={{fontSize:"clamp(1.45rem,3vw,2.2rem)",fontWeight:700,margin:0}}>{locationTitle||"Choose a city"}</h2>{!location?<LocationRecovery compact blocked={permissionDenied} locating={locating} purpose="Use your location for the nearby forecast, or search any city." onLocate={locate} onManual={()=>cityInput.current?.focus()}/>:busy?<ServiceNotice kind="loading" title="Getting the latest forecast…"/>:error?<ServiceNotice kind="unavailable" title="The forecast is temporarily unavailable." message={error} onRetry={()=>setLocation({...location})}/> :previewDay?<><div className="ww-weather-main" style={{margin:"5px 0 12px",gap:16}}><span className="ww-weather-icon" aria-hidden="true" style={{color:"#dcecf4"}}><WeatherGlyph label={sceneCondition.label}/></span><strong style={{fontSize:'clamp(3.5rem,8vw,7rem)',letterSpacing:'-.065em',fontWeight:650}}>{value(previewDay.high,'°')} <small style={{display:'inline',fontSize:'.42em',letterSpacing:0}}>{value(previewDay.low,'°')}</small></strong><div><span>{sceneCondition.label}</span><small>High / low · Rain {value(previewDay.rain,'%')}</small></div></div><p className="ww-small" style={{marginTop:8}}>{weatherSource} · Daily forecast for {previewDay.date} · {weather!.timezone}</p><button type="button" onClick={()=>setPreviewDate(null)} style={{justifySelf:'start',minHeight:44}}>Back to current weather</button></> :!current?<ServiceNotice kind="empty" compact title="No current conditions were returned." message="If a daily forecast is available, you can still see it below."/>:<><div className="ww-weather-main" style={{margin:"5px 0 12px",gap:16}}><span className="ww-weather-icon" aria-hidden="true" style={sky==='clear'?undefined:{color:'#dcecf4'}}><WeatherGlyph label={condition.label} day={current.isDay}/></span><strong style={{fontSize:'clamp(4.25rem,10vw,8.4rem)',letterSpacing:'-.065em',fontWeight:650}}>{value(current.temperature,'°')}</strong><div><span>{condition.label}</span><small>Feels like {value(current.feelsLike,'°C')}</small></div></div><div className="ww-metrics" style={{gridTemplateColumns:"repeat(3,minmax(0,1fr))",paddingTop:10,borderTop:"1px solid #ffffff40"}}><span style={{background:"transparent",padding:"4px 0"}}>Humidity <b>{value(current.humidity,'%')}</b></span><span style={{background:"transparent",padding:"4px 0"}}>Wind <b>{value(current.wind,' km/h')}</b></span><span style={{background:"transparent",padding:"4px 0"}}>Rain today <b>{value(todayForecast?.rain,'%')}</b></span></div><p className="ww-small" style={{marginTop:8}}>{weatherSource} · {weather!.timezone}{current.time&&' · Conditions as of '+current.time.replace('T',' ')}</p></>}</div>{sky!=='neutral'&&<small style={{position:'absolute',right:12,bottom:5,color:'#f2f5f1',fontSize:11,background:'#14252d99',padding:'2px 5px',borderRadius:4}}>{cityPhoto?<a href={cityPhoto.source} target="_blank" rel="noreferrer" style={{color:'inherit'}} title={cityPhoto.author+' · '+cityPhoto.license}>{cityPhoto.city} · archival photo · {cityPhoto.author} ({cityPhoto.license})</a>:'Illustrative weather photograph'}</small>}</section>
 {weather&&<><section className="ww-panel ww-forecast" data-cinema-next={!tripDate?true:undefined}><h2 className="ww-section-title">{tripDate?'Other forecast days':'Your next 7 days'}</h2><p className="ww-small">Choose a day to preview its forecast above. {satelliteLink&&<a href={satelliteLink} target="_blank" rel="noreferrer">NASA satellite view ↗</a>}</p>{weather.days.some(day=>day.date!==tripDate)?<>{weather.discardedDays>0&&<ServiceNotice kind="partial" title="Some daily forecasts were missing or incomplete."/>}<div className="ww-forecast-grid">{weather.days.filter(day=>day.date!==tripDate).map(day=>{
  const description=describeWeather(day.code);
  return <article key={day.date} style={{padding:0,background:previewDate===day.date?"#e2ece4":undefined}}><button type="button" aria-pressed={previewDate===day.date} onClick={()=>{setPreviewDate(previewDate===day.date?null:day.date);}} style={{display:"grid",gap:5,placeItems:"center",padding:"14px 6px",width:"100%",minHeight:44,border:previewDate===day.date?"1px solid var(--ww-teal)":"1px solid transparent",borderRadius:15}}><b>{day.date===today?'Today':new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}).format(new Date(day.date+'T12:00:00Z'))}</b><span role="img" aria-label={description.label} style={{fontSize:30,color:"#d99140"}}><WeatherGlyph label={description.label}/></span><strong>{value(day.high,'°')} <small>{value(day.low,'°')}</small></strong><small>Rain {value(day.rain,'%')}</small></button></article>;
 })}</div></>:<ServiceNotice kind="unavailable" compact title="Daily forecast unavailable." message="Current conditions are shown above. Try again for the daily forecast." onRetry={()=>{if(location)setLocation({...location});}}/>}</section></>}
 {weather&&<section className="ww-panel ww-packing" style={{marginTop:18}}><h2>Dress and pack for your day</h2><p className="ww-small">Based on today’s temperatures, rain, wind and UV when available.</p><ScrollablePanel label="Packing advice" initialItems={3} mobileOnly><div className="ww-advice-grid">{travelAdvice(weather,adviceSeed).map((t,i)=><article key={t.title} data-scroll-item id={'weather-advice-'+i} tabIndex={-1}><h3><span aria-hidden="true">{t.icon}</span> {t.title}</h3><p>{t.text}</p></article>)}</div></ScrollablePanel></section>}
 </>;
 return <main className="ww-page ww-weather ww-essentials-page"><div className="ww-shell">{switcher}
 {tripDate&&<Suspense fallback={<p role="status">Opening trip-day forecast…</p>}><TripDayWeather
  title={locationTitle||'Trip destination'} dateLabel={dateLabel} tripReturn={tripReturn}
  canReplan={Boolean(alternatives?.eligible.length)} pending={busy||(!weather&&!error)} failed={!!error}
  tripDay={tripDay??undefined} hasForecast={!!weather?.days.length}/></Suspense>}
 {tripDate?<details className="ww-panel ww-trip-weather-secondary"><summary>Today’s weather and other forecast days</summary>{regularWeather}</details>:regularWeather}
 </div></main>;
}
