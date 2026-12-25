import ScrollablePanel from '../components/ScrollablePanel';
import {CitySearchInput,citySuggestionLabel} from '../components/CitySearchInput';
import ServiceNotice from '../components/ServiceNotice';
import LocationRecovery from '../components/LocationRecovery';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import {fetchLocalEventCity} from '../../utils/eventCities.mjs';
import {useLocation} from 'react-router-dom';
import {FiSun,FiMoon,FiCloud,FiCloudRain,FiCloudSnow,FiCloudLightning,FiWind,FiMinus,FiSearch,FiCrosshair,FiDroplet,FiUmbrella,FiCalendar,FiMessageCircle} from 'react-icons/fi';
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
import {describeWeather,freshWeatherClock,freshWeatherDay} from '../../utils/weatherData.mjs';
import {weekStory,editorialPacking} from '../../utils/weatherEditorial';
import {TravelEssentialsVisitContext} from '../components/TravelEssentialsVisit';
import '../../wander.css';

import type {CSSProperties,FormEvent,ReactNode} from 'react';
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

type Daily=Awaited<ReturnType<typeof fetchWeather>>['days'][number];
const isNumber=(n:number|null):n is number=>typeof n==='number'&&Number.isFinite(n);
function ForecastPlot({days,today,previewDate,onSelect,source}:{days:Daily[];today?:string;previewDate:string|null;onSelect:(date:string)=>void;source:string}){
 const story=weekStory(days,today),numbers=days.flatMap(d=>[d.high,d.low]).filter(isNumber);
 const min=numbers.length?Math.min(...numbers):0,max=numbers.length?Math.max(...numbers):1;
 const y=(n:number)=>18+(max-n)/Math.max(max-min,1)*63;
 const x=(i:number)=>(i+.5)/days.length*1000;
 const series=(kind:'high'|'low')=>days.flatMap((d,i)=>i&&isNumber(d[kind])&&isNumber(days[i-1][kind])?['M'+x(i-1)+' '+y(days[i-1][kind]!)+'L'+x(i)+' '+y(d[kind]!)]:[]).join(' ');
 const bands=days.flatMap((d,i)=>i&&isNumber(d.high)&&isNumber(d.low)&&isNumber(days[i-1].high)&&isNumber(days[i-1].low)?['M'+x(i-1)+' '+y(days[i-1].high!)+'L'+x(i)+' '+y(d.high)+'L'+x(i)+' '+y(d.low)+'L'+x(i-1)+' '+y(days[i-1].low!)+'Z']:[]).join(' ');
 return <><div className="ww-week-note"><h3>{story.heading}</h3><p>{story.detail}</p></div>
 <div className="ww-forecast-grid" style={{'--ww-days':days.length} as CSSProperties}>
 {numbers.length>0&&<svg className="ww-forecast-plot" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 24H1000 M0 53H1000 M0 81H1000" className="ww-plot-guide"/><path d={bands} className="ww-plot-band"/><path d={series('high')} className="ww-plot-high"/><path d={series('low')} className="ww-plot-low"/></svg>}
 {days.map(day=>{
  const label=day.date===today?'Today':new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}).format(new Date(day.date+'T12:00:00Z'));
  const condition=describeWeather(day.code),active=previewDate===day.date;
  return <article key={day.date}><button type="button" aria-pressed={active} aria-label={label+', '+day.date+', '+condition.label+', high '+value(day.high,'°C')+', low '+value(day.low,'°C')+', rain '+value(day.rain,'%')} onClick={()=>onSelect(day.date)}>
   <span className={'ww-day-label'+(active||!previewDate&&day.date===today?' is-active':'')}><b>{label}</b><span role="img" aria-label={condition.label}><WeatherGlyph label={condition.label}/></span></span>
   <span className="ww-day-plot"><span className="ww-day-high" style={{top:isNumber(day.high)?y(day.high)+'%':'20%'}} data-known={isNumber(day.high)}>{value(day.high,'°')}</span><span className="ww-day-low" style={{top:isNumber(day.low)?y(day.low)+'%':'82%'}} data-known={isNumber(day.low)}>{value(day.low,'°')}</span></span>
   <span className="ww-day-rain"><FiDroplet aria-hidden="true"/><span>{value(day.rain,'%')}</span></span>
  </button></article>;
 })}
 </div><p className="ww-rain-caption">Daily chance of rain</p><div className="ww-weather-legend"><span><i/>High</span><span><i/>Low</span><span>°C · {source}</span></div></>;
}
function EditorialPacking({weather,selected,seed,location}:{weather:Awaited<ReturnType<typeof fetchWeather>>;selected:Daily|null|undefined;seed:number;location:SearchLocation|null}){
 const advice=editorialPacking(weather,selected,seed);
 // Restore the contextual, data-only Pip handoff from the earlier Weather
 // experience without recreating the duplicate Pack Smart panel.
 const askPip=(trigger:HTMLButtonElement)=>{
  const date=selected?.date??weather.current.time?.slice(0,10);
  const destination=location?.label??'this location';
  const title='What should I pack for '+destination+(date?' on '+date:'')+'?';
  const text=[date?'Forecast for '+date+' (local date).':'Available weather forecast.',advice.facts.join(' · '),advice.heading,advice.intro,'Wear: '+advice.wear.join('; ')+'.','Bring: '+advice.bring.join('; ')+'.',advice.sun,advice.plan].filter(Boolean).join('\n');
  window.dispatchEvent(new CustomEvent('pip-open',{detail:{trigger,location:location?{label:location.label,lat:location.lat,lng:location.lng}:null,weatherTip:{title,text}}}));
 };
 return <section className="ww-packing" aria-label="Packing advice"><p className="ww-weather-kicker">A LITTLE PREPARATION</p><h2>Before you head out.</h2><h3 className="ww-pack-intro">Dress and pack for your day</h3><div className="ww-pack-lead"><span className="ww-pack-stamp"><WeatherGlyph label={describeWeather(advice.code).label}/></span><div><p className="ww-pack-facts">{advice.facts.join(' · ')||'Forecast details limited'}</p><p className="ww-pack-index">Clothing comfort: {advice.band} · {advice.label}</p><h3>{advice.heading}</h3><p>{advice.intro}</p></div></div>
 <div className="ww-advice-grid">
 <article><span className="ww-pack-icon"><svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true"><path d="m3 5 5-3q4 4 8 0l5 3-2 6-3-1v11H8V10l-3 1z"/></svg></span><h3>Wear</h3><ul>{advice.wear.map(t=><li key={t}>{t}</li>)}</ul></article>
 <article><span className="ww-pack-icon"><FiUmbrella aria-hidden="true"/></span><h3>Bring</h3><ul>{advice.bring.map(t=><li key={t}>{t}</li>)}</ul></article>
 <article><FiSun aria-hidden="true"/><div><h3>Mind the sun</h3><p>{advice.sun}</p></div></article>
 <article><FiCalendar aria-hidden="true"/><div><h3>{advice.planTitle}</h3><p>{advice.plan}</p></div></article>
 </div><p className="ww-rain-caption">Based on {selected?'the selected day’s forecast':'today’s weather and forecast'}.</p><button type="button" className="ww-map-btn mt-3 inline-flex items-center gap-2" onClick={event=>askPip(event.currentTarget)}><FiMessageCircle aria-hidden="true"/> Ask Pip about this forecast</button></section>;
}

export default function Weather({switcher,onSkyChange}:{switcher?:ReactNode;onSkyChange?:(sky:SkyScene)=>void}={}){
 const linkedSearch=useLocation().search;
 const visit=useContext(TravelEssentialsVisitContext);
 const restored=useRef(visit?.weather?.search===linkedSearch?visit.weather:undefined).current;
 const previousSearch=useRef(linkedSearch),fetchedAt=useRef(restored?.fetchedAt??0);
 const resumeForecast=useRef(restored?.forecast&&Date.now()-fetchedAt.current<5*60_000&&freshWeatherClock(restored.forecast,new Date(),restored.location?.identity?.zone)?restored.forecast:null);
 const forecastLocation=useRef(resumeForecast.current?restored?.location:null);
 const {trip}=useTrip();
 const [tripDate,setTripDate]=useState<string|null>(restored?.tripDate??null);
 const cinemaHero=useTravelCinema(!tripDate);
 const [tripReturn,setTripReturn]=useState<string|null>(restored?.tripReturn??null);
 const [location,setLocation]=useState<WeatherLocation | null>(restored?.location??null),[storedWeather,setWeather]=useState<Awaited<ReturnType<typeof fetchWeather>> | null>(resumeForecast.current),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[query,setQuery]=useState(restored?.query??''),[results,setResults]=useState<SearchLocation[]>([]),[searching,setSearching]=useState(false),[locating,setLocating]=useState(false);
 // Never render the last city's data under a newly selected destination, even
 // before the effect that cancels and clears the previous request has run.
 const weather=forecastLocation.current===location?storedWeather:null;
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
  fetchWeather(location,c.signal,{publicCity:!location.deviceLocation&&!tripDate&&/^\p{L}/u.test(location.label),requireFresh:true,zone:location.identity?.zone}).then(w=>{if(!c.signal.aborted){forecastLocation.current=location;fetchedAt.current=Date.now();setWeather(w);}}).catch(reason=>{
   if(!c.signal.aborted||c.signal.reason==='timeout')setError(c.signal.reason==='timeout'?'The forecast is taking longer than usual. Please try again.':reason instanceof Error&&reason.message.startsWith('Weather observation is outdated')?'The returned observation is outdated or its local time could not be verified. Try again for a current forecast.':'We couldn’t load the latest forecast. Please try again.');
  }).finally(()=>{clearTimeout(timeout);if(!c.signal.aborted||c.signal.reason==='timeout')setBusy(false);});
  return()=>{clearTimeout(timeout);c.abort();};
 },[location,restored,tripDate]);
 // A tab may stay open long after its observation was current. Do not
 // silently present it as today's weather; let the user retry on demand.
 useEffect(()=>{
  if(!weather)return;
  const check=()=>{if(!freshWeatherClock(weather,new Date(),location?.identity?.zone)){
   setWeather(null);setError('This observation is no longer current. Try again for a new forecast.');
  }};
  const timer=setInterval(check,60_000);
  document.addEventListener('visibilitychange',check);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',check);};
 },[weather,location]);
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
 const today=weather?freshWeatherClock(weather,new Date(),location?.identity?.zone)?.localDate:undefined;
 const todayForecast=weather?.days.find(day=>day.date===today);
 const tripDay=tripDate&&weather?freshWeatherDay(weather,tripDate,new Date(),location?.identity?.zone):null;
 const dateLabel=tripDate?new Intl.DateTimeFormat('en-AU',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(tripDate+'T12:00:00Z')):'';
 const rainyTrip=Boolean(!busy&&!error&&tripReturn&&tripDate&&tripDay?.rain!=null&&tripDay.rain>=40);
 const plan=rainyTrip?readItineraries().find(p=>p.id===new URLSearchParams(linkedSearch).get('trip')):undefined;
 const city=plan?favoriteTripCity(plan):null;
 const dayPlan=plan?.days.find((_,index)=>dateAt(plan.startDate,index)===tripDate);
 const alternatives=plan&&city&&location&&distanceKm(city,location)<=25&&dayPlan&&tripDate
  ?tripAdjustmentOptions(plan,dayPlan,tripDate,readTripLifecycle(plan.id),city.zone,destinationSavedPlaces(city,trip.saved)):null;
 const weatherSource=providerLabel();
 // A quiet, data-driven atmosphere, never a live image of the selected place.
 const sky:SkyScene=(!current&&!previewDay)||busy||error?'neutral':sceneCondition.label==='Thunderstorm'?'storm':sceneCondition.label==='Rain or showers'?'rain':sceneCondition.label==='Snow'?'snow':sceneCondition.label==='Fog'?'fog':sceneCondition.label==='Overcast'||sceneCondition.label==='Partly cloudy'?'cloud':sceneCondition.label==='Clear sky'?(previewDay||current?.isDay===true?'clear':current?.isDay===false?'night':'neutral'):'neutral';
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
  <span className="ww-kicker">{previewDay?`FORECAST · ${new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(previewDay.date+'T12:00:00Z'))}`:"CURRENT WEATHER"}</span><h2 style={{fontSize:"clamp(1.45rem,3vw,2.2rem)",fontWeight:700,margin:0}}>{locationTitle||"Choose a city"}</h2>{!location?<LocationRecovery compact blocked={permissionDenied} locating={locating} purpose="Use your location for the nearby forecast, or search any city." onLocate={locate} onManual={()=>cityInput.current?.focus()}/>:busy?<ServiceNotice kind="loading" title="Getting the latest forecast…"/>:error?<ServiceNotice kind="unavailable" title="The forecast is temporarily unavailable." message={error} onRetry={()=>setLocation({...location})}/> :previewDay?<><div className="ww-weather-main" style={{margin:"5px 0 12px",gap:16}}><span className="ww-weather-icon" aria-hidden="true" style={{color:"#dcecf4"}}><WeatherGlyph label={sceneCondition.label}/></span><strong style={{fontSize:'clamp(3.5rem,8vw,7rem)',letterSpacing:'-.065em',fontWeight:650}}>{value(previewDay.high,'°')} <small style={{display:'inline',fontSize:'.42em',letterSpacing:0}}>{value(previewDay.low,'°')}</small></strong><div><span>{sceneCondition.label}</span><small>High / low · Rain {value(previewDay.rain,'%')}</small></div></div><p className="ww-small" style={{marginTop:8}}>{weatherSource} · Daily forecast for {previewDay.date} · {weather!.timezone||'Local time zone unverified'}</p><button type="button" onClick={()=>setPreviewDate(null)} style={{justifySelf:'start',minHeight:44}}>Back to current weather</button></> :!current?<ServiceNotice kind="empty" compact title="No current conditions were returned." message="If a daily forecast is available, you can still see it below."/>:<><div className="ww-weather-main" style={{margin:"5px 0 12px",gap:16}}><span className="ww-weather-icon" aria-hidden="true" style={sky==='clear'?undefined:{color:'#dcecf4'}}><WeatherGlyph label={condition.label} day={current.isDay}/></span><strong style={{fontSize:'clamp(4.25rem,10vw,8.4rem)',letterSpacing:'-.065em',fontWeight:650}}>{value(current.temperature,'°')}</strong><div><span>{condition.label}</span><small>Feels like {value(current.feelsLike,'°C')}</small></div></div><div className="ww-metrics" style={{gridTemplateColumns:"repeat(3,minmax(0,1fr))",paddingTop:10,borderTop:"1px solid #ffffff40"}}><span style={{background:"transparent",padding:"4px 0"}}>Humidity <b>{value(current.humidity,'%')}</b></span><span style={{background:"transparent",padding:"4px 0"}}>Wind <b>{value(current.wind,' km/h')}</b></span><span style={{background:"transparent",padding:"4px 0"}}>Rain today <b>{value(todayForecast?.rain,'%')}</b></span></div><p className="ww-small" style={{marginTop:8}}>{weatherSource} · {weather!.timezone||'Local time zone unverified'}{current.time&&' · Conditions as of '+current.time.replace('T',' ')}</p></>}</div>{sky!=='neutral'&&<small style={{position:'absolute',right:12,bottom:5,color:'#f2f5f1',fontSize:11,background:'#14252d99',padding:'2px 5px',borderRadius:4}}>{cityPhoto?<a href={cityPhoto.source} target="_blank" rel="noreferrer" style={{color:'inherit'}} title={cityPhoto.author+' · '+cityPhoto.license}>{cityPhoto.city} · archival photo · {cityPhoto.author} ({cityPhoto.license})</a>:'Illustrative weather photograph'}</small>}</section>
 {weather&&<><section className="ww-forecast" data-cinema-next={!tripDate?true:undefined}><p className="ww-weather-kicker">TRAVEL FORECAST</p><h2 className="ww-section-title">{tripDate?'Other forecast days':'Your next 7 days'}</h2><p>See how the week is shaping up. Select a day for the details. {satelliteLink&&<a href={satelliteLink} target="_blank" rel="noreferrer">NASA satellite view ↗</a>}</p>{weather.days.some(day=>day.date!==tripDate)?<>{weather.discardedDays>0&&<ServiceNotice kind="partial" title="Some daily forecasts were missing or incomplete."/>}<ForecastPlot days={weather.days.filter(day=>day.date!==tripDate)} today={today} previewDate={previewDate} onSelect={date=>setPreviewDate(previewDate===date?null:date)} source={weatherSource}/></>:<ServiceNotice kind="unavailable" compact title="Daily forecast unavailable." message="Current conditions are shown above. Try again for the daily forecast." onRetry={()=>{if(location)setLocation({...location});}}/>}</section><EditorialPacking weather={weather} selected={previewDay} seed={adviceSeed} location={location?{...location,label:locationTitle||location.label}:null}/></>}
 </>;
 return <main className="ww-page ww-weather ww-essentials-page"><div className="ww-shell">{switcher}
 {tripDate&&<Suspense fallback={<p role="status">Opening trip-day forecast…</p>}><TripDayWeather
  title={locationTitle||'Trip destination'} dateLabel={dateLabel} tripReturn={tripReturn}
  canReplan={Boolean(alternatives?.eligible.length)} pending={busy||(!weather&&!error)} failed={!!error}
  tripDay={tripDay??undefined} hasForecast={!!weather?.days.length}/></Suspense>}
 {tripDate?<details className="ww-panel ww-trip-weather-secondary"><summary>Today’s weather and other forecast days</summary>{regularWeather}</details>:regularWeather}
 </div></main>;
}
