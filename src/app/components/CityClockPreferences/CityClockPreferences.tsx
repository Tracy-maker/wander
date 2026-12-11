import React,{useEffect,useState,useRef} from 'react';
import type {Dispatch, FormEvent, SetStateAction} from 'react';
import type {ClockAction, ClockCity, ClockPreferences} from '../../../utils/cityPreferences.mjs';
import {cityKey,findClockCities,MAX_FAVORITES,updatePreferences} from '../../../utils/cityPreferences.mjs';
import {clock} from '../../../utils/worldTime.mjs';
import {fetchWeather} from '../../../utils/travelWeather.mjs';
import {describeWeather} from '../../../utils/weatherData.mjs';
export default function CityClockPreferences({preferences,setPreferences,now,onSelect}: {preferences: ClockPreferences; setPreferences: Dispatch<SetStateAction<ClockPreferences>>; now: Date; onSelect: (name: string) => void}){
 const [query,setQuery]=useState(''),[results,setResults]=useState<ClockCity[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[conditions,setConditions]=useState<Record<string, Awaited<ReturnType<typeof fetchWeather>>['current'] | null>>({});
 const request=useRef<AbortController | null>(null);
 useEffect(()=>()=>{request.current?.abort();},[]);
 useEffect(()=>{
  let active=true;let controller: AbortController | undefined;
  async function refresh(){
   controller?.abort();const c=new AbortController();controller=c;
   const timer=setTimeout(()=>c.abort('timeout'),15000);
   const cities=[preferences.home,...preferences.favorites.slice(0,MAX_FAVORITES)];
   const entries=await Promise.all(cities.map(async city=>{try{const w=await fetchWeather(city,c.signal);return [cityKey(city),w.current] as const;}catch{return [cityKey(city),null] as const;}}));
   clearTimeout(timer);if(active&&controller===c)setConditions(Object.fromEntries(entries));
  }
  refresh();const interval=setInterval(refresh,15*60000);
  return()=>{active=false;clearInterval(interval);controller?.abort();};
 },[preferences]);
 async function search(e: FormEvent<HTMLFormElement>){
  e.preventDefault();request.current?.abort();const c=new AbortController();request.current=c;setBusy(true);setMessage('');setResults([]);
  const timer=setTimeout(()=>c.abort('timeout'),12000);
  try{const found=await findClockCities(query,c.signal);if(request.current===c&&!c.signal.aborted){setResults(found);if(!found.length)setMessage('No city found. Try another name.');}}
  catch(err){if(request.current===c&&(!c.signal.aborted||c.signal.reason==='timeout'))setMessage(c.signal.reason==='timeout'?'City search is taking longer than usual. Try again.':'We couldn’t find that city right now. Try again.');}
  finally{clearTimeout(timer);if(request.current===c)setBusy(false);}
 }
 function choose(city: ClockCity,action: ClockAction){setPreferences(p=>updatePreferences(p,city,action));setMessage(action==='home'?'Home city updated.':action==='add'?'City added.':'City removed.');if(action!=='remove'){setResults([]);setQuery('');onSelect(city.name);}}
 function renderCity(city: ClockCity,isHome: boolean){
  const time=clock(now,city.zone),weather=conditions[cityKey(city)],description=describeWeather(weather?.code);
  return <article className={'ww-saved-city'+(isHome?' ww-saved-home':'')} key={cityKey(city)}><div className="ww-saved-top"><span className="ww-kicker">{isHome?'★ HOME CITY':'FAVORITE CITY'}</span>{!isHome&&<button type="button" aria-label={'Remove '+city.name} onClick={()=>choose(city,'remove')}>×</button>}</div><button className="ww-city-name" type="button" onClick={()=>onSelect(city.name)}>{city.name}</button><strong>{time.time}</strong><small>{time.date} · {time.offset}</small><p className="ww-saved-weather">{weather?description.icon+' '+Math.round(weather.temperature)+'°C · '+description.label:weather===null?'Weather unavailable':'Loading weather…'}</p>{weather?.time&&<small>Forecast updated {weather.time.replace('T',' ')}</small>}</article>;
 }
 return <section className="ww-panel ww-clock-settings" aria-label="My city clocks"><div className="ww-section-head"><div><span className="ww-kicker">MAKE IT YOURS</span><h2>My city clocks</h2><p>Choose one home city and up to {MAX_FAVORITES} favorites. Saved on this device.</p></div><span className="ww-pill">{Math.min(preferences.favorites.length,MAX_FAVORITES)}/{MAX_FAVORITES} favorites</span></div><div className="ww-saved-grid">{renderCity(preferences.home,true)}{preferences.favorites.slice(0,MAX_FAVORITES).map(c=>renderCity(c,false))}</div>{preferences.favorites.length>MAX_FAVORITES&&<details><summary>Previously saved favorites</summary><p>These cities are still saved. Remove a favorite from the board to bring the next one onto it.</p><ul>{preferences.favorites.slice(MAX_FAVORITES).map(c=><li key={cityKey(c)}>{c.name} <button className="ww-secondary" type="button" onClick={()=>choose(c,'remove')}>Remove {c.name}</button></li>)}</ul></details>}<div className="ww-search ww-clock-search"><form onSubmit={search}><input aria-label="Find a clock city" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find any city, e.g. Shenzhen" required maxLength={100}/><button disabled={busy}>{busy?'Searching…':'Find city'}</button></form>{message&&<p role="status">{message}</p>}{results.map(city=><div className="ww-city-result" key={cityKey(city)}><div><b>{city.name}</b><small>{city.zone.replaceAll('_',' ')}</small></div><button type="button" className="ww-secondary" onClick={()=>choose(city,'home')}>Set as home</button><button type="button" disabled={preferences.favorites.length>=MAX_FAVORITES||cityKey(preferences.home)===cityKey(city)||preferences.favorites.some(c=>cityKey(c)===cityKey(city))} onClick={()=>choose(city,'add')}>Add favorite</button></div>)}</div><small>Weather updates every 15 minutes while this page is open.</small></section>;
}
