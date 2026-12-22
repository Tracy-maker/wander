import {TravelEssentialsVisitContext} from '../TravelEssentialsVisit';
import ScrollablePanel from '../ScrollablePanel';
import {ActionButton} from '../../design/ActionButton';
import {CitySearchInput,citySuggestionLabel} from '../CitySearchInput';
import {withCitySearchDeadline} from '../../../utils/citySearchFlow';
import ServiceNotice from '../ServiceNotice';
import {useContext,useEffect,useState,useRef} from 'react';
import {FiNavigation,FiX} from 'react-icons/fi';
import './clock-board.css';
import {cityKey,findClockCities,availableFavoriteClocks,MAX_FAVORITES,updatePreferences} from '../../../utils/cityPreferences.mjs';
import {clock,WORLD_CITIES} from '../../../utils/worldTime.mjs';
import {requestDeviceLocation} from '../../../utils/deviceLocation.mjs';
import {fetchLocalEventCity} from '../../../utils/eventCities.mjs';
import {fetchWeather} from '../../../utils/travelWeather.ts';
import {describeWeather} from '../../../utils/weatherData.mjs';
import type {Dispatch, FormEvent, SetStateAction} from 'react';
import type {ClockAction, ClockCity, ClockPreferences} from '../../../utils/cityPreferences.mjs';
interface CityClockPreferencesProps {
 preferences: ClockPreferences;
 setPreferences: Dispatch<SetStateAction<ClockPreferences>>;
 now: Date;
 local: ReturnType<typeof clock>;
 localCity: ClockCity|null;
 onLocalCity: (city: ClockCity|null) => void;
 selectedKey: string|null;
 onSelect: (key: string | null) => void;
 cityDetail: (city: ClockCity) => string;
}

const melbourne=WORLD_CITIES.find(city=>city.name==='Melbourne')!;
const isMelbourne=(city:ClockCity|null)=>Boolean(city&&city.zone===melbourne.zone&&/^Melbourne(?:,|$)/i.test(city.name)&&Math.abs(city.lat-melbourne.lat)<.18&&Math.abs(city.lng-melbourne.lng)<.25);

function ClockReadout({value}: {value:ReturnType<typeof clock>}){
 const [hours,minutes,seconds]=value.time.split(':');
 return <div className="ww-clock-readout">
  <strong>{hours}:{minutes}{seconds!==undefined&&<span>:{seconds}</span>}</strong>
  <small>{value.date} · {value.offset}</small>
 </div>;
}

export default function CityClockPreferences({preferences,setPreferences,now,local,localCity,onLocalCity,selectedKey,onSelect,cityDetail}: CityClockPreferencesProps){
 const visit=useContext(TravelEssentialsVisitContext);
 const [query,setQuery]=useState(''),[results,setResults]=useState<ClockCity[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[conditions,setConditions]=useState<Record<string, Awaited<ReturnType<typeof fetchWeather>>['current'] | null>>({});
 const request=useRef<AbortController | null>(null), form=useRef<HTMLFormElement>(null);
 const locationRequest=useRef<AbortController|null>(null), locationInteracted=useRef(false);
 const [locating,setLocating]=useState(false);
 const [locationStatus,setLocationStatus]=useState('');
 const [searchResult,setSearchResult]=useState<"error"|"empty"|null>(null);
 const [desktop,setDesktop]=useState(()=>window.matchMedia('(min-width: 851px)').matches);
 useEffect(()=>{
  const screen=window.matchMedia('(min-width: 851px)');
  const sync=()=>setDesktop(screen.matches);
  sync();
  screen.addEventListener('change',sync);
  return ()=>screen.removeEventListener('change',sync);
 },[]);
 const favoriteLimit=availableFavoriteClocks(preferences);
 useEffect(()=>()=>{request.current?.abort();locationRequest.current?.abort();},[]);
 useEffect(()=>{
  if(preferences.home||localCity||!navigator.permissions?.query)return;
  let active=true;
  // Reuse existing permission without prompting or guessing a city from a time zone.
  void navigator.permissions.query({name:'geolocation'}).then(permission=>{
   if(active&&permission.state==='granted'&&!locationInteracted.current)useCurrentLocation();
  }).catch(()=>{});
  return()=>{active=false;};
 // Startup-only check; manual city and location actions take priority.
 },[]);
 useEffect(()=>{
  let active=true;let controller: AbortController | undefined;
  async function refresh(){
   controller?.abort();const c=new AbortController();controller=c;
   const timer=setTimeout(()=>c.abort('timeout'),15000);
   const cities=[preferences.home,...preferences.favorites.slice(0,favoriteLimit)].filter((city): city is ClockCity => city !== null);
   const cache=visit?(visit.clockWeather??=new Map()):undefined;
   const entries=await Promise.all(cities.map(async city=>{
    const key=cityKey(city),saved=cache?.get(key);
    if(saved&&Date.now()-saved.fetchedAt<15*60_000)return [key,saved.current] as const;
    try{
     const w=await fetchWeather(city,c.signal);
     if(active&&!c.signal.aborted&&cache){if(cache.size>=16&&!cache.has(key))cache.delete(cache.keys().next().value!);cache.set(key,{current:w.current,fetchedAt:Date.now()});}
     return [key,w.current] as const;
    }catch{return [key,null] as const;}
   }));
   clearTimeout(timer);if(active&&controller===c)setConditions(Object.fromEntries(entries));
  }
  refresh();const interval=setInterval(refresh,15*60000);
  return()=>{active=false;clearInterval(interval);controller?.abort();};
 },[favoriteLimit,preferences,visit]);
 function cancelLocation(){
  locationRequest.current?.abort();
  locationRequest.current=null;
  setLocating(false);
  setLocationStatus('');
 }
 function useCurrentLocation(){
  locationInteracted.current=true;
  cancelLocation();
  const c=new AbortController();
  locationRequest.current=c;
  const current=()=>locationRequest.current===c&&!c.signal.aborted;
  const finish=(message='')=>{
   if(!current()) return;
   clearTimeout(locationTimer);
   locationRequest.current=null;
   setLocating(false);
   setLocationStatus(message&&localCity?'Couldn’t update your city. Still showing '+localCity.name+'.':message);
  };
  const locationTimer=setTimeout(()=>{
   finish('Couldn’t get your location. You can still search by city name.');
   c.abort();
  },14000);
  c.signal.addEventListener('abort',()=>clearTimeout(locationTimer),{once:true});
  setLocating(true);
  setLocationStatus('Finding your city…');
  requestDeviceLocation(navigator.geolocation,{enableHighAccuracy:false,timeout:6500,maximumAge:60000},async position=>{
   if(!current()) return;
   clearTimeout(locationTimer);
   const timer=setTimeout(()=>{
    if(!current()) return;
    finish('Couldn’t find your city. You can still search by name.');
    c.abort();
   },8000);
   try{
    const city=await fetchLocalEventCity(position.coords,c.signal);
    if(!current()) return;
    if(!city){finish('Couldn’t find your city. You can still search by name.');return;}
    onLocalCity(city);
    finish();
   }catch{
    finish('Couldn’t find your city. You can still search by name.');
   }finally{clearTimeout(timer);}
  },error=>finish(error.code===1?'Location is off. You can still search by city name.':'Couldn’t get your location. You can still search by city name.'),current);
 }
 async function search(e: FormEvent<HTMLFormElement>){
  e.preventDefault();locationInteracted.current=true;cancelLocation();request.current?.abort();const c=new AbortController();request.current=c;setBusy(true);setMessage('');setSearchResult(null);setResults([]);
  try{const found=await withCitySearchDeadline(c,signal=>findClockCities(query,signal));if(request.current===c&&!c.signal.aborted){setResults(found);if(!found.length)setSearchResult('empty');}}
  catch(err){if(request.current===c&&(!c.signal.aborted||c.signal.reason==='timeout'))setSearchResult('error');}
  finally{if(request.current===c)setBusy(false);}
 }
 function choose(city: ClockCity,action: ClockAction){if(action==='home')cancelLocation();setPreferences(p=>updatePreferences(p,city,action));setMessage(action==='home'?'Home city updated.':action==='add'?'City added.':'City removed.');if(action!=='remove'){setResults([]);setQuery('');onSelect(cityKey(city));}}
 function resetToLocal(){cancelLocation();onLocalCity(null);setPreferences(p=>updatePreferences(p,null,'local'));setMessage('Using local time.');onSelect(null);}
 function renderCity(city: ClockCity,isHome: boolean,featured=false){
  const time=clock(now,city.zone),weather=conditions[cityKey(city)],description=describeWeather(weather?.code);
  const key=cityKey(city),detail=cityDetail(city),label=[city.name,detail].filter(Boolean).join(', ');
  return <article data-scroll-item className={'ww-saved-city'+(isHome?' ww-saved-home':'')+(selectedKey===key?' ww-clock-selected':'')+(featured?' ww-clock-featured':'')} key={key}>
   <div className="ww-saved-top">
    <span className="ww-clock-badge">{isHome?'Home':featured?'Featured · Australia':'Saved'}</span>
    {isHome?<ActionButton className="ww-clock-quiet" onClick={resetToLocal}>Use local time</ActionButton>:
     <ActionButton variant="icon" className="ww-clock-quiet" aria-label={'Remove '+label} title={'Remove '+label} onClick={()=>{choose(city,'remove');form.current?.querySelector('input')?.focus();}}><FiX aria-hidden="true"/></ActionButton>}
   </div>
   <div className="ww-clock-identity"><button className="ww-city-name" type="button" aria-label={label} aria-pressed={selectedKey===key} onClick={()=>onSelect(key)}>{city.name}</button>{detail&&<small>{detail}</small>}</div>
   <ClockReadout value={time}/>
   <div className="ww-clock-weather">
    <p className="ww-saved-weather">{weather?description.icon+' '+Math.round(weather.temperature)+'°C · '+description.label:weather===null?'Weather unavailable':'Loading weather…'}</p>
    {weather?.time&&<small>Forecast updated {weather.time.replace('T',' ')}</small>}
   </div>
  </article>;
 }
 const favorites=preferences.favorites.slice(0,favoriteLimit);
 const localIsMelbourne=!desktop&&!preferences.home&&isMelbourne(localCity);
 const homeIsMelbourne=isMelbourne(preferences.home);
 const melbourneFavorite=favorites.find(isMelbourne);
 const otherFavorites=favorites.filter(city=>!isMelbourne(city));
 const deviceCard=<article data-scroll-item className={'ww-saved-city ww-device-clock'+(localIsMelbourne?' ww-clock-featured':'')} aria-label="Device local time">
  <div className="ww-saved-top">
   <span className="ww-clock-badge">Local time</span>
   <div className="ww-clock-feature-actions"><ActionButton variant={localCity?'icon':'secondary'} className="ww-clock-quiet ww-clock-location" disabled={locating} onClick={useCurrentLocation}
    aria-label={localCity?'Update location':undefined} title={localCity?'Update location':undefined}>
    <FiNavigation aria-hidden="true"/>{!localCity&&<span>Use my location</span>}
   </ActionButton>
   {localIsMelbourne&&melbourneFavorite&&<ActionButton variant="icon" className="ww-clock-quiet" aria-label="Remove saved Melbourne" title="Remove saved Melbourne" onClick={()=>{choose(melbourneFavorite,'remove');form.current?.querySelector('input')?.focus();}}><FiX aria-hidden="true"/></ActionButton>}
   </div>
  </div>
  {localCity&&<div className="ww-clock-identity"><span className="ww-city-name">{localCity.name}</span></div>}
  <ClockReadout value={local}/>
  {locationStatus&&<p className="ww-small" role="status">{locationStatus}</p>}
 </article>;
 const featured=preferences.home&&homeIsMelbourne?renderCity(preferences.home,true,true):
  localIsMelbourne?deviceCard:melbourneFavorite?renderCity(melbourneFavorite,false,true):
  <article className="ww-saved-city ww-clock-featured">
   <div className="ww-saved-top"><span className="ww-clock-badge">Featured · Australia</span></div>
   <div className="ww-clock-identity"><span className="ww-city-name">Melbourne</span></div>
   <ClockReadout value={clock(now,melbourne.zone)}/>
  </article>;
 return <section className="ww-panel ww-clock-settings" aria-label="My city clocks">
  <div className="ww-section-head">
   <div><h2 className="ww-section-title">My city clocks</h2><p>Compare up to {MAX_FAVORITES} saved cities, including a home city. Saved on this device.</p></div>
   <span className="ww-pill">{Math.min(preferences.favorites.length,favoriteLimit)+(preferences.home?1:0)}/{MAX_FAVORITES} saved</span>
  </div>
  <div className="ww-search ww-clock-search"><form ref={form} onSubmit={search}><CitySearchInput onCityPick={city=>{locationInteracted.current=true;cancelLocation();request.current?.abort();request.current=null;setBusy(false);setMessage('');setSearchResult(null);setQuery(citySuggestionLabel(city));setResults([city]);}} hideSuggestions={busy||results.length>0} aria-label="Find a clock city" value={query} onChange={e=>{request.current?.abort();request.current=null;setBusy(false);setResults([]);setQuery(e.target.value);setSearchResult(null);}} placeholder="Find any city, e.g. Shenzhen" required maxLength={100}/><ActionButton type="submit" variant="primary" disabled={busy}>{busy?'Searching…':'Find city'}</ActionButton></form>{message&&<p role="status">{message}</p>}{searchResult==='error'&&<ServiceNotice kind="unavailable" compact title="City search is temporarily unavailable." message="Your saved clocks still work." onRetry={()=>form.current?.requestSubmit()}/>}{searchResult==='empty'&&<ServiceNotice kind="empty" compact title="No city found." message="Try a different name."/>}{results.length>0&&<ScrollablePanel label="Matching clock cities" initialItems={4} mobileOnly>{results.map(city=><div data-scroll-item className="ww-city-result" key={cityKey(city)}><div><b>{city.name}</b><small>{city.zone.replaceAll('_',' ')}</small></div><button type="button" className="ww-secondary" onClick={()=>choose(city,'home')}>Set as home</button><button type="button" disabled={preferences.favorites.length>=favoriteLimit||cityKey(preferences.home)===cityKey(city)||preferences.favorites.some(c=>cityKey(c)===cityKey(city))} onClick={()=>choose(city,'add')}>Add favorite</button></div>)}</ScrollablePanel>}</div>
  {desktop?<div className="ww-saved-grid ww-clock-comparison">
   {preferences.home?renderCity(preferences.home,true):deviceCard}
   {favorites.map(city=>renderCity(city,false))}
  </div>:<>
  <div className="ww-clock-featured-slot" role="region" aria-label="Melbourne clock">{featured}</div>
  {(!homeIsMelbourne&&!localIsMelbourne||otherFavorites.length>0)&&<section aria-labelledby="ww-other-clocks">
   <h3 id="ww-other-clocks">Other clocks</h3>
   <ScrollablePanel label="Other city clocks" initialItems={4} mobileItems={2} compactOnMobile>
    <div className="ww-saved-grid">
     {!homeIsMelbourne&&!localIsMelbourne&&(preferences.home?renderCity(preferences.home,true):deviceCard)}
     {otherFavorites.map(c=>renderCity(c,false))}
    </div>
   </ScrollablePanel>
  </section>}
  </>}
  {preferences.favorites.length>favoriteLimit&&<details><summary>Previously saved favorites</summary><p>These cities are still saved. Remove a favorite from the board to bring the next one onto it.</p><ScrollablePanel label="Previously saved cities" initialItems={4} mobileOnly><ul>{preferences.favorites.slice(favoriteLimit).map(c=><li data-scroll-item key={cityKey(c)}>{c.name} <button className="ww-secondary" type="button" onClick={()=>choose(c,'remove')}>Remove {c.name}</button></li>)}</ul></ScrollablePanel></details>}
  <small>Weather updates every 15 minutes while this page is open.</small>
 </section>;
}
