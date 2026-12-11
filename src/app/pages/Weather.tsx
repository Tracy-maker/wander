import {locationInputError} from '../../utils/locationValidation.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {DEFAULT_CENTER,coordinate} from '../../utils/mapData.mjs';
import type {FormEvent} from 'react';
import type {SearchLocation} from '../../utils/mapProviders.mjs';
import {searchCities} from '../../utils/mapProviders.mjs';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {describeWeather,travelAdvice} from '../../utils/weatherData.mjs';
import TravelBuddy from '../components/TravelBuddy/TravelBuddy';
import '../../wander.css';
const initial={...DEFAULT_CENTER,label:'Melbourne, Australia'};
const value=(n: number | null | undefined,suffix='')=>n===null||n===undefined?'—':`${Math.round(n)}${suffix}`;
export default function Weather(){
 const [location,setLocation]=useState(initial),[weather,setWeather]=useState<Awaited<ReturnType<typeof fetchWeather>> | null>(null),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(true),[query,setQuery]=useState(''),[results,setResults]=useState<SearchLocation[]>([]),[searching,setSearching]=useState(false);
 const lifecycle=useRef<{geo: number; search: AbortController | null; live: boolean}>({geo:0,search:null,live:true}).current;
 useEffect(()=>{
  lifecycle.live=true;
  const id=++lifecycle.geo;
  const current=()=>lifecycle.live&&lifecycle.geo===id;
  const unavailable=()=>{if(current())setStatus('Using Melbourne as a starting point. Search for any city.');};
  if(navigator.geolocation?.getCurrentPosition){
   navigator.geolocation.getCurrentPosition(p=>{
    if(!current())return;
    const point=coordinate(p.coords.latitude,p.coords.longitude);
    if(!point){unavailable();return;}
    setLocation({lat:Number(point.lat.toFixed(2)),lng:Number(point.lng.toFixed(2)),label:'Current location'});
    setStatus('Showing the forecast near you.');
   },unavailable,{enableHighAccuracy:false,timeout:6500,maximumAge:60000});
  }else unavailable();
  return()=>{lifecycle.live=false;lifecycle.geo++;lifecycle.search?.abort();};
 },[lifecycle]);
 useEffect(()=>{const c=new AbortController();const timeout=setTimeout(()=>c.abort('timeout'),15000);setBusy(true);setError('');setWeather(null);fetchWeather(location,c.signal).then(w=>{if(!c.signal.aborted)setWeather(w);}).catch(e=>{if(!c.signal.aborted||c.signal.reason==='timeout')setError(c.signal.reason==='timeout'?'The forecast is taking longer than usual. Please try again.':'We couldn’t load the latest forecast. Please try again.');}).finally(()=>{clearTimeout(timeout);if(!c.signal.aborted||c.signal.reason==='timeout')setBusy(false);});return()=>{clearTimeout(timeout);c.abort();};},[location]);
 function locate(){const id=++lifecycle.geo;const live=()=>lifecycle.live&&id===lifecycle.geo;setStatus('Finding your location…');async function approximate(){if(!live())return;setStatus('Finding your approximate city…');const c=new AbortController(),timer=setTimeout(()=>c.abort(),8000);try{const r=await fetch('/api/trip-location',{signal:c.signal});if(!r.ok)throw Error('Unavailable');const d=await r.json() as {lat?: unknown; lng?: unknown; label?: string},point=coordinate(d.lat,d.lng);if(!point||!d.label)throw Error('Unavailable');if(live()){setLocation({...point,label:d.label});setStatus('Approximate location · Based on your network');}}catch{if(live())setStatus('Location unavailable. Search for a city instead.');}finally{clearTimeout(timer);}}if(!navigator.geolocation){approximate();return;}navigator.geolocation.getCurrentPosition(p=>{if(!live())return;const point=coordinate(p.coords.latitude,p.coords.longitude);if(point){setLocation({...point,label:'Current location'});setStatus('Location selected.');}else approximate();},approximate,{timeout:8000,maximumAge:60000});}
 function select(city: SearchLocation){lifecycle.geo++;setLocation(city);setStatus('');setResults([]);}
 async function find(e: FormEvent<HTMLFormElement>){e.preventDefault();lifecycle.search?.abort();lifecycle.search=null;setSearching(false);setResults([]);const invalid=locationInputError(query,{coordinates:true});if(invalid){setStatus(invalid);return;}lifecycle.geo++;const c=new AbortController();lifecycle.search=c;setSearching(true);setStatus('');setResults([]);const timer=setTimeout(()=>c.abort('timeout'),12000);try{const cities=await searchCities(query,c.signal);if(c.signal.aborted)return;if(cities.length===1)select(cities[0]);else if(cities.length)setResults(cities);else setStatus('No city found. Try another city name.');}catch(e){if(!c.signal.aborted||c.signal.reason==='timeout')setStatus(c.signal.reason==='timeout'?'City search is taking longer than usual. Try again.':(e as Error).message);}finally{clearTimeout(timer);if(lifecycle.search===c&&lifecycle.live)setSearching(false);}}
 const current=weather?.current,condition=describeWeather(current?.code);
 return <main className="ww-page ww-weather"><div className="ww-shell"><header className="ww-heading"><div><span className="ww-kicker">TRAVEL FORECAST</span><h1>Chase the sunshine.</h1><p>We’ll show the city you choose, or the forecast near you if you allow location. If we can’t find your location, search for any city.</p></div></header>
 <section className="ww-panel ww-search"><form noValidate onSubmit={find}><input aria-label="City or coordinates" placeholder="Search a city" value={query} onChange={e=>{setQuery(e.target.value);setStatus('');}} aria-invalid={/^(Enter|No |We couldn|City search)/.test(status)} aria-describedby={status?'location-search-status':undefined} required/><button disabled={searching}>{searching?'Searching…':'Search'}</button><button className="ww-secondary" type="button" onClick={locate}>◎ Current location</button></form>{status&&<p id="location-search-status" role={/^(Enter|No |We couldn|City search)/.test(status)?"alert":"status"}>{status}</p>}{results.length>0&&<div className="ww-results">{results.map((c,i)=><button type="button" key={c.label+i} onClick={()=>select(c)}>{c.label}</button>)}</div>}</section>
 <div className="ww-weather-grid"><section className="ww-weather-hero"><span className="ww-kicker">CURRENT WEATHER</span><h2>{location.label}</h2>{busy?<p role="status">Getting the latest forecast…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setLocation({...location})}>Try again</button></div>:current&&<><div className="ww-weather-main"><span className="ww-weather-icon" aria-hidden="true">{current.isDay?condition.icon:current.code===0?'☾':condition.icon}</span><strong>{value(current.temperature,'°')}</strong><div><span>{condition.label}</span><small>Feels like {value(current.feelsLike,'°C')}</small></div></div><div className="ww-metrics"><span>Humidity <b>{value(current.humidity,'%')}</b></span><span>Wind <b>{value(current.wind,' km/h')}</b></span><span>Rain today <b>{value(weather!.days[0]?.rain,'%')}</b></span></div><p className="ww-small">Local forecast · {weather!.timezone} · {current.time?.replace('T',' ')}</p></>}</section>
 <TravelBuddy city={location.label} weather={weather} location={location}/></div>
 {weather&&<><section className="ww-panel ww-forecast"><h2>Your next 7 days</h2><div className="ww-forecast-grid">{weather.days.map((d,i)=><article key={d.date}><b>{i===0?'Today':new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z'))}</b><span aria-label={describeWeather(d.code).label}>{describeWeather(d.code).icon}</span><strong>{value(d.high,'°')} <small>{value(d.low,'°')}</small></strong><small>Rain {value(d.rain,'%')}</small></article>)}</div></section><section className="ww-panel ww-packing"><h2>Dress and pack for your day</h2><p className="ww-small">Personalized to today’s feels-like temperature, forecast range, rain, wind and UV when available.</p><div className="ww-advice-grid">{travelAdvice(weather).map((t,i)=><article key={t.title} id={'weather-advice-'+i} tabIndex={-1}><h3><span aria-hidden="true">{t.icon}</span> {t.title}</h3><p>{t.text}</p></article>)}</div></section></>}
 </div></main>;
}
