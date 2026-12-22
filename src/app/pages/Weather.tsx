import ScrollablePanel from '../components/ScrollablePanel';
import {ActionButton} from '../design/ActionButton';
import {CitySearchInput,citySuggestionLabel} from '../components/CitySearchInput';
import ServiceNotice from '../components/ServiceNotice';
import LocationRecovery from '../components/LocationRecovery';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import {fetchLocalEventCity} from '../../utils/eventCities.mjs';
import {useLocation} from 'react-router-dom';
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
import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react';
import {coordinate} from '../../utils/mapData.mjs';
import {searchCities} from '../../utils/mapProviders.mjs';
import {fetchWeather} from '../../utils/travelWeather.ts';
import {describeWeather,travelAdvice} from '../../utils/weatherData.mjs';
import TravelBuddy from '../components/TravelBuddy/TravelBuddy';
import '../../wander.css';

import type {FormEvent} from 'react';
import type {SearchLocation} from '../../utils/mapProviders.mjs';
const TripDayWeather=lazy(()=>import('./TripDayWeather'));
type WeatherLocation = SearchLocation & {deviceLocation?: boolean};
const value=(n: number | null | undefined,suffix='')=>n===null||n===undefined?'—':`${Math.round(n)}${suffix}`;
function providerLabel(){
 try{return new URL(process.env.REACT_APP_WEATHER_URL||'https://api.open-meteo.com/v1/forecast').hostname==='api.open-meteo.com'?'Open-Meteo':'Forecast provider';}
 catch{return 'Forecast provider';}
}


// A decorative miniature landscape driven only by the current forecast.
// No map tiles, external assets, GPU library or additional weather requests.
function WeatherStory({code,isDay,wind}:{code?:number|null;isDay?:boolean;wind?:number|null}){
 const svg=useRef<SVGSVGElement>(null);
 const [paused,setPaused]=useState(()=>typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const change=()=>{if(media.matches)setPaused(true);};
  media.addEventListener('change',change);
  return()=>media.removeEventListener('change',change);
 },[]);
 useEffect(()=>{const node=svg.current;if(!node)return;if(paused)node.pauseAnimations?.();else node.unpauseAnimations?.();},[paused,code,isDay,wind]);
 if(code==null||describeWeather(code).label==='Weather unavailable')return null;
 const night=isDay===false,rain=[51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code);
 const snow=[71,73,75,77,85,86].includes(code),storm=[95,96,99].includes(code),fog=[45,48].includes(code);
 const windy=(wind??0)>=25,cloudy=code!==0,grey=storm||fog||rain||code===3;
 const sky=night?'#203b54':grey?'#a1b9b7':snow?'#cfdfdf':'#b8e0d8';
 const ground=snow?'#e9f1eb':night?'#486c62':'#8caf83';
 const grass=snow?'#d2e4e1':night?'#345b55':'#668f70';
 return <div style={{position:'relative',marginTop:14,borderRadius:16,overflow:'hidden',background:sky}}>
  <svg ref={svg} viewBox="0 0 600 186" aria-hidden="true" focusable="false" style={{width:'100%',height:'auto',maxHeight:165,display:'block'}} preserveAspectRatio="xMidYMid slice">
   <defs>
    <linearGradient id="ww-story-sky" x2="0" y2="1"><stop stopColor={sky}/><stop offset="1" stopColor={night?'#577b83':grey?'#d4ded5':'#f5e7bd'}/></linearGradient>
    <linearGradient id="ww-story-roof" x2="1" y2="1"><stop stopColor={night?'#536f75':'#ba795a'}/><stop offset="1" stopColor={night?'#344b54':'#995943'}/></linearGradient>
   </defs>
   <path fill="url(#ww-story-sky)" d="M0 0h600v186H0z"/>
   {!grey&&!snow&&<g>{night?<><circle cx="485" cy="34" r="17" fill="#f9e4ad"/><circle cx="493" cy="27" r="15" fill={sky}/>{[25,80,175,240,392,550].map((x,i)=><circle key={x} cx={x} cy={13+i%3*12} r={1.3} fill="#f7eacb"/>)}</>:<><circle cx="485" cy="34" r="29" fill="#ffe6a5" opacity=".3"/><circle cx="485" cy="34" r="20" fill="#f9d38b"/></>}</g>}
   <path d="M0 116Q86 48 169 92T328 87T480 93T600 74V186H0Z" fill={night?'#476b70':'#9ebcad'}/>
   <path d="M0 130Q86 104 156 124T314 111T460 118T600 103V186H0Z" fill={grass}/>
   {cloudy&&<g fill={night?'#6a8491':storm?'#657c81':'#f7f6e8'} opacity={grey?.85:.72}>
    <g><path d="M37 45a14 14 0 0 1 15-15 22 22 0 0 1 42-1 16 16 0 0 1 5 32H42a12 12 0 0 1-5-16Z"/><animateTransform attributeName="transform" type="translate" values="-8 0;22 0;-8 0" dur={windy?'6s':'22s'} repeatCount="indefinite"/></g>
    <g><path d="M298 32a16 16 0 0 1 17-13 20 20 0 0 1 36 4 14 14 0 0 1 10 27h-63a9 9 0 0 1 0-18Z"/><animateTransform attributeName="transform" type="translate" values="15 0;-15 0;15 0" dur="26s" repeatCount="indefinite"/></g>
   </g>}
   <path d="M0 153Q160 126 310 144T600 133V186H0Z" fill={ground}/>
   <path d="M210 186Q305 152 369 133l24 5Q337 160 308 186Z" fill={snow?'#d5c6ae':night?'#a09278':'#ddc4a1'}/>
   <ellipse cx="423" cy="151" rx="64" ry="10" fill="#263f38" opacity=".15"/>
   <g>
    <path d="M379 103l44-30 45 27v43l-46 14-43-13Z" fill={night?'#9f9b86':'#f1d5a8'}/>
    <path d="M422 106l46-6v43l-46 14Z" fill={night?'#777e74':'#d3ad82'}/>
    <path d="M368 104l55-40 56 35-12 10-44-28-44 32Z" fill="url(#ww-story-roof)"/>
    {snow&&<path d="M368 103l55-39 56 35-7 4-49-29-49 35Z" fill="#f8fbf8"/>}
    <path d="M397 126h15v23l-15-4Z" fill="#4b665b"/>
    <rect x="438" y="116" width="15" height="15" rx="2" fill={night||storm?'#f9d891':'#719b9a'}/>
    <path d="M445.5 116v15m-7-7.5h15" stroke="#f2e0bc" strokeWidth="1.5"/>
   </g>
   {[{x:99,y:139,s:1},{x:148,y:151,s:.74},{x:521,y:145,s:1.05}].map(({x,y,s})=><g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
    <ellipse rx="22" ry="5" fill="#253d35" opacity=".15"/><path d="M-3 1v-40h6V1" fill="#8c795f"/>
    <g><path d="M0-78c-7 17-29 22-24 44 2 12 12 17 24 17s25-8 25-20C25-53 8-65 0-78Z" fill={night?'#3c6357':'#4c8065'}/><path d="M0-78c-7 17-29 22-24 44 2 9 12 17 24 17Z" fill="#b5d099" opacity=".25"/>{snow&&<path d="M0-78Q-10-58-20-49q19-7 40 0Q12-65 0-78Z" fill="#f2f7f1"/>}{windy&&<animateTransform attributeName="transform" type="rotate" values="-4 0 -25;5 0 -25;-4 0 -25" dur="2.8s" repeatCount="indefinite"/>}</g>
   </g>)}
   {!storm&&!night&&<g transform="translate(280 144)">
    <ellipse cx="0" cy="21" rx="14" ry="4" fill="#263f38" opacity=".22"/>
    <g><path d="M-3 5l-5 14h-5M3 5l8 13h5" fill="none" stroke="#455d5d" strokeWidth="5" strokeLinecap="round"/>
    <rect x="-10" y="-13" width="10" height="17" rx="4" fill="#a46d49"/><path d="M-4-16q12-3 13 8l1 16H-7Z" fill={snow?'#b77963':'#376d68'}/>
    <circle cx="2" cy="-23" r="8" fill="#e6bc96"/><path d="M-6-24q0-12 12-8 5 2 5 9l-6-4-7 3Z" fill="#493e39"/>
    <path d="M4-12l9 7 6-6" stroke="#e6bc96" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
    {rain&&!windy&&<g><path d="M-10-39q20-26 40 0Q20-43 10-39Q0-43-10-39Z" fill="#dca25e"/><path d="M10-43v34" stroke="#526866" strokeWidth="1.7"/></g>}
    {(snow||rain&&windy)&&<path d="M-5-17q9 4 17-1l5 5-10 4-12-3Z" fill="#edc68c"/>}
    <animateTransform attributeName="transform" type="translate" values="0 0;0 -1.5;0 0" dur="3s" repeatCount="indefinite"/></g>
   </g>}
   {rain||storm?<g stroke="#e6f3f0" strokeWidth="1.8" strokeLinecap="round" opacity=".75">{Array.from({length:22},(_,i)=><path key={i} d={`M${(i*73)%620-10} ${(i*31)%190-20}l-7 15`}/>)}<animateTransform attributeName="transform" type="translate" values="0 -18;-9 18" dur="1.15s" repeatCount="indefinite"/></g>:null}
   {snow&&<g fill="#fff" opacity=".9">{Array.from({length:25},(_,i)=><circle key={i} cx={(i*73)%600} cy={(i*37)%186-8} r={1.5+i%3*.5}/>)}<animateTransform attributeName="transform" type="translate" values="0 -14;8 14" dur="5s" repeatCount="indefinite"/></g>}
   {fog&&<g fill="#e9f0e7" opacity=".48"><rect y="67" width="600" height="18" rx="9"/><rect x="-20" y="104" width="640" height="27" rx="13"/><rect y="145" width="600" height="12" rx="6"/><animate attributeName="opacity" values=".35;.57;.35" dur="9s" repeatCount="indefinite"/></g>}
  </svg>
  <button type="button" aria-label={paused?'Play weather illustration':'Pause weather illustration'} onClick={()=>setPaused(p=>!p)} style={{position:'absolute',right:8,bottom:8,minWidth:44,minHeight:44,padding:'6px 10px',background:'#173e39e8',borderRadius:12,fontSize:14,lineHeight:1,color:'#fff'}}>{paused?'▶':'Ⅱ'}</button>
 </div>;
}

export default function Weather(){
 const linkedSearch=useLocation().search;
 const {trip}=useTrip();
 const [tripDate,setTripDate]=useState<string|null>(null);
 const [tripReturn,setTripReturn]=useState<string|null>(null);
 const [location,setLocation]=useState<WeatherLocation | null>(null),[weather,setWeather]=useState<Awaited<ReturnType<typeof fetchWeather>> | null>(null),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[query,setQuery]=useState(''),[results,setResults]=useState<SearchLocation[]>([]),[searching,setSearching]=useState(false),[locating,setLocating]=useState(false);
 const [localCityName,setLocalCityName]=useState('');
 const [permissionDenied,setPermissionDenied]=useState(false);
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
  if(linked){setTripDate(validDate(date)?date:null);setTripReturn(discoveryTripReturn(params));lifecycle.geo++;lifecycle.cityName?.abort();lifecycle.search?.abort();setSearching(false);setLocating(false);setStatus('');setResults([]);setLocation(linked);}
  else locate();
  return()=>{lifecycle.live=false;lifecycle.geo++;lifecycle.cityName?.abort();lifecycle.search?.abort();};
 },[lifecycle,linkedSearch,locate]);
 useEffect(()=>{
  if(!location)return;
  const c=new AbortController();const timeout=setTimeout(()=>c.abort('timeout'),15000);
  setBusy(true);setError('');setWeather(null);
  fetchWeather(location,c.signal).then(w=>{if(!c.signal.aborted)setWeather(w);}).catch(()=>{
   if(!c.signal.aborted||c.signal.reason==='timeout')setError(c.signal.reason==='timeout'?'The forecast is taking longer than usual. Please try again.':'We couldn’t load the latest forecast. Please try again.');
  }).finally(()=>{clearTimeout(timeout);if(!c.signal.aborted||c.signal.reason==='timeout')setBusy(false);});
  return()=>{clearTimeout(timeout);c.abort();};
 },[location]);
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
 const regularWeather=<>
 <section className="ww-panel ww-search"><form noValidate onSubmit={find}><CitySearchInput onCityPick={city=>{lifecycle.search?.abort();lifecycle.search=null;setSearching(false);const label=citySuggestionLabel(city);setQuery(label);select({...city,label});}} hideSuggestions={searching||results.length>0} ref={cityInput} aria-label="City or coordinates" placeholder="Search a city" value={query} onChange={e=>{lifecycle.search?.abort();lifecycle.search=null;setSearching(false);setResults([]);setQuery(e.target.value);setStatus('');}} aria-invalid={/^(Enter|No |We couldn|City search)/.test(status)} aria-describedby={status?'location-search-status':undefined} required/><ActionButton type="submit" variant="primary" disabled={searching}>{searching?'Searching…':'Search'}</ActionButton><ActionButton disabled={locating} onClick={locate}>◎ Use my location</ActionButton></form>{status&&<p id="location-search-status" role={/^(Enter|No |We couldn|City search)/.test(status)?"alert":"status"}>{status}</p>}{results.length>0&&<ScrollablePanel label="Matching weather cities" initialItems={4} mobileOnly><div className="ww-results">{results.map((c,i)=><button type="button" key={c.label+i} data-scroll-item onClick={()=>select(c)}>{c.label}</button>)}</div></ScrollablePanel>}</section>
 <div className="ww-weather-grid"><section className="ww-weather-hero"><span className="ww-kicker">CURRENT WEATHER</span><h2>{locationTitle||"Choose a city"}</h2>{!location?<LocationRecovery compact blocked={permissionDenied} locating={locating} purpose="Use your location for the nearby forecast, or search any city." onLocate={locate} onManual={()=>cityInput.current?.focus()}/>:busy?<ServiceNotice kind="loading" title="Getting the latest forecast…"/>:error?<ServiceNotice kind="unavailable" title="The forecast is temporarily unavailable." message={error} onRetry={()=>setLocation({...location})}/>:!current?<ServiceNotice kind="empty" compact title="No current conditions were returned." message="If a daily forecast is available, you can still see it below."/>:<><div className="ww-weather-main"><span className="ww-weather-icon" aria-hidden="true">{current.isDay?condition.icon:current.code===0?'☾':condition.icon}</span><strong>{value(current.temperature,'°')}</strong><div><span>{condition.label}</span><small>Feels like {value(current.feelsLike,'°C')}</small></div></div><div className="ww-metrics"><span>Humidity <b>{value(current.humidity,'%')}</b></span><span>Wind <b>{value(current.wind,' km/h')}</b></span><span>Rain today <b>{value(todayForecast?.rain,'%')}</b></span></div><WeatherStory code={current.code} isDay={current.isDay} wind={current.wind}/><p className="ww-small">{weatherSource} · {weather!.timezone}{current.time&&' · Conditions as of '+current.time.replace('T',' ')}</p></>}</section>
 <TravelBuddy city={location?.deviceLocation?(localCityName||undefined):location?.label} weather={weather} location={location}/></div>
 {weather&&<><section className="ww-panel ww-forecast"><h2 className="ww-section-title">{tripDate?'Other forecast days':'Your next 7 days'}</h2>{weather.days.some(day=>day.date!==tripDate)?<>{weather.discardedDays>0&&<ServiceNotice kind="partial" title="Some daily forecasts were missing or incomplete."/>}<div className="ww-forecast-grid">{weather.days.filter(day=>day.date!==tripDate).map(day=>{
  const description=describeWeather(day.code);
  return <article key={day.date}><b>{day.date===today?'Today':new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}).format(new Date(day.date+'T12:00:00Z'))}</b><span role="img" aria-label={description.label}>{description.icon}</span><strong>{value(day.high,'°')} <small>{value(day.low,'°')}</small></strong><small>Rain {value(day.rain,'%')}</small></article>;
 })}</div></>:<ServiceNotice kind="unavailable" compact title="Daily forecast unavailable." message="Current conditions are shown above. Try again for the daily forecast." onRetry={()=>{if(location)setLocation({...location});}}/>}</section><section className="ww-panel ww-packing"><h2>Dress and pack for your day</h2><p className="ww-small">Based on today’s temperatures, rain, wind and UV when available.</p><ScrollablePanel label="Packing advice" initialItems={3} mobileOnly><div className="ww-advice-grid">{travelAdvice(weather).map((t,i)=><article key={t.title} data-scroll-item id={'weather-advice-'+i} tabIndex={-1}><h3><span aria-hidden="true">{t.icon}</span> {t.title}</h3><p>{t.text}</p></article>)}</div></ScrollablePanel></section></>}
 </>;
 return <main className="ww-page ww-weather"><div className="ww-shell">{!tripDate&&<header className="ww-heading"><div><span className="ww-kicker">TRAVEL FORECAST</span><h1>Chase the sunshine.</h1><p>Choose a city or use your location to check the forecast.</p></div></header>}
 {tripDate&&<Suspense fallback={<p role="status">Opening trip-day forecast…</p>}><TripDayWeather
  title={locationTitle||'Trip destination'} dateLabel={dateLabel} tripReturn={tripReturn}
  canReplan={Boolean(alternatives?.eligible.length)} pending={busy||(!weather&&!error)} failed={!!error}
  tripDay={tripDay??undefined} hasForecast={!!weather?.days.length}/></Suspense>}
 {tripDate?<details className="ww-panel ww-trip-weather-secondary"><summary>Today’s weather and other forecast days</summary>{regularWeather}</details>:regularWeather}
 </div></main>;
}
