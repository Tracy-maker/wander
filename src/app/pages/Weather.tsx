import LocationRecovery from '../components/LocationRecovery';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import {fetchLocalEventCity} from '../../utils/eventCities.mjs';
import {useLocation} from 'react-router-dom';
import {publicExploreDestination} from '../../utils/pipDestination.mjs';
import {locationInputError} from '../../utils/locationValidation.mjs';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {coordinate} from '../../utils/mapData.mjs';
import {searchCities} from '../../utils/mapProviders.mjs';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {describeWeather,travelAdvice} from '../../utils/weatherData.mjs';
import TravelBuddy from '../components/TravelBuddy/TravelBuddy';
import '../../wander.css';
import type {FormEvent} from 'react';
import type {SearchLocation} from '../../utils/mapProviders.mjs';
type WeatherLocation = SearchLocation & {deviceLocation?: boolean};
const value=(n: number | null | undefined,suffix='')=>n===null||n===undefined?'—':`${Math.round(n)}${suffix}`;
export default function Weather(){
 const linkedSearch=useLocation().search;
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
  const linked=publicExploreDestination(new URLSearchParams(linkedSearch));
  if(linked){lifecycle.geo++;lifecycle.cityName?.abort();lifecycle.search?.abort();setSearching(false);setLocating(false);setStatus('');setResults([]);setLocation(linked);}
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
 function select(city: SearchLocation){setPermissionDenied(false);lifecycle.geo++;lifecycle.cityName?.abort();setLocating(false);setLocation(city);setStatus('');setResults([]);}
 async function find(e: FormEvent<HTMLFormElement>){e.preventDefault();lifecycle.search?.abort();lifecycle.search=null;setSearching(false);setResults([]);const invalid=locationInputError(query,{coordinates:true});if(invalid){setStatus(invalid);return;}lifecycle.geo++;lifecycle.cityName?.abort();setLocating(false);const c=new AbortController();lifecycle.search=c;setSearching(true);setStatus('');setResults([]);const timer=setTimeout(()=>c.abort('timeout'),12000);try{const cities=await searchCities(query,c.signal);if(c.signal.aborted)return;if(cities.length===1&&!cities[0].suggestion)select(cities[0]);else if(cities.length)setResults(cities);else setStatus('No city found. Try another city name.');}catch(e){if(lifecycle.live&&lifecycle.search===c&&(!c.signal.aborted||c.signal.reason==='timeout'))setStatus(c.signal.reason==='timeout'?'City search is taking longer than usual. Try again.':e instanceof Error?e.message:'We couldn’t find that city right now. Try again.');}finally{clearTimeout(timer);if(lifecycle.search===c&&lifecycle.live)setSearching(false);}}
 const locationTitle=location?.deviceLocation?(localCityName||location.label):location?.label;
 const current=weather?.current,condition=describeWeather(current?.code);
 return <main className="ww-page ww-weather"><div className="ww-shell"><header className="ww-heading"><div><span className="ww-kicker">TRAVEL FORECAST</span><h1>Chase the sunshine.</h1><p>We’ll show the city you choose, or the forecast near you if you allow location. If we can’t find your location, search for any city.</p></div></header>
 <section className="ww-panel ww-search"><form noValidate onSubmit={find}><input ref={cityInput} aria-label="City or coordinates" placeholder="Search a city" value={query} onChange={e=>{setQuery(e.target.value);setStatus('');}} aria-invalid={/^(Enter|No |We couldn|City search)/.test(status)} aria-describedby={status?'location-search-status':undefined} required/><button disabled={searching}>{searching?'Searching…':'Search'}</button><button className="ww-secondary" type="button" disabled={locating} onClick={locate}>◎ Use my location</button></form>{status&&<p id="location-search-status" role={/^(Enter|No |We couldn|City search)/.test(status)?"alert":"status"}>{status}</p>}{results.length>0&&<div className="ww-results">{results.map((c,i)=><button type="button" key={c.label+i} onClick={()=>select(c)}>{c.label}</button>)}</div>}</section>
 <div className="ww-weather-grid"><section className="ww-weather-hero"><span className="ww-kicker">CURRENT WEATHER</span><h2>{locationTitle||"Choose a city"}</h2>{!location?<LocationRecovery blocked={permissionDenied} locating={locating} purpose="Use your location for the nearby forecast, or search any city." onLocate={locate} onManual={()=>cityInput.current?.focus()}/>:busy?<p role="status">Getting the latest forecast…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setLocation({...location})}>Try again</button></div>:current&&<><div className="ww-weather-main"><span className="ww-weather-icon" aria-hidden="true">{current.isDay?condition.icon:current.code===0?'☾':condition.icon}</span><strong>{value(current.temperature,'°')}</strong><div><span>{condition.label}</span><small>Feels like {value(current.feelsLike,'°C')}</small></div></div><div className="ww-metrics"><span>Humidity <b>{value(current.humidity,'%')}</b></span><span>Wind <b>{value(current.wind,' km/h')}</b></span><span>Rain today <b>{value(weather!.days[0]?.rain,'%')}</b></span></div><p className="ww-small">Local forecast · {weather!.timezone} · {current.time?.replace('T',' ')}</p></>}</section>
 <TravelBuddy city={location?.deviceLocation?(localCityName||undefined):location?.label} weather={weather} location={location}/></div>
 {weather&&<><section className="ww-panel ww-forecast"><h2>Your next 7 days</h2><div className="ww-forecast-grid">{weather.days.map((d,i)=><article key={d.date}><b>{i===0?'Today':new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z'))}</b><span aria-label={describeWeather(d.code).label}>{describeWeather(d.code).icon}</span><strong>{value(d.high,'°')} <small>{value(d.low,'°')}</small></strong><small>Rain {value(d.rain,'%')}</small></article>)}</div></section><section className="ww-panel ww-packing"><h2>Dress and pack for your day</h2><p className="ww-small">Personalized to today’s feels-like temperature, forecast range, rain, wind and UV when available.</p><div className="ww-advice-grid">{travelAdvice(weather).map((t,i)=><article key={t.title} id={'weather-advice-'+i} tabIndex={-1}><h3><span aria-hidden="true">{t.icon}</span> {t.title}</h3><p>{t.text}</p></article>)}</div></section></>}
 </div></main>;
}
