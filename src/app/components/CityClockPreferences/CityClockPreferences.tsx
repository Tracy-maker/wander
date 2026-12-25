import {TravelEssentialsVisitContext} from '../TravelEssentialsVisit';
import ScrollablePanel from '../ScrollablePanel';
import {ActionButton} from '../../design/ActionButton';
import {CitySearchInput,citySuggestionLabel} from '../CitySearchInput';
import {withCitySearchDeadline} from '../../../utils/citySearchFlow';
import ServiceNotice from '../ServiceNotice';
import {useContext,useEffect,useState,useRef} from 'react';
import {FiNavigation,FiX,FiSearch,FiArrowRight} from 'react-icons/fi';
import './clock-board.css';
import {cityKey,findClockCities,availableFavoriteClocks,MAX_FAVORITES,updatePreferences} from '../../../utils/cityPreferences.mjs';
import {clock,daylight,solarAltitude,solarPosition} from '../../../utils/worldTime.mjs';
import {requestDeviceLocation} from '../../../utils/deviceLocation.mjs';
import {fetchLocalEventCity} from '../../../utils/eventCities.mjs';
import {fetchWeather} from '../../../utils/travelWeather.ts';
import {describeWeather,freshWeatherClock} from '../../../utils/weatherData.mjs';
import type {CSSProperties,Dispatch, FormEvent, SetStateAction} from 'react';
import type {ClockAction, ClockCity, ClockPreferences} from '../../../utils/cityPreferences.mjs';
import {clockCityLabel} from '../../../utils/clockCityLabel';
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

const atlasMeta:CSSProperties={display:'flex',justifyContent:'space-between',gap:'.5rem',flexWrap:'wrap',fontSize:'.75rem',color:'var(--ww-muted)'};
type ClockMark={key:string;city:ClockCity|null;local:boolean;home:boolean;time:ReturnType<typeof clock>;position:number;lane:number;left:number;stack:number};
function timelineMarks(now:Date,local:ReturnType<typeof clock>,localCity:ClockCity|null,home:ClockCity|null,favorites:ClockCity[]){
 const position=(time:ReturnType<typeof clock>)=>{const [h,m,sec]=time.time.split(':').map(Number);return (h+m/60+sec/3600)/24*100;};
 const marks:ClockMark[]=[{key:'device',city:localCity,local:true,home:false,time:local,position:position(local),lane:0,left:0,stack:0},...[home,...favorites].filter((c):c is ClockCity=>!!c).map(city=>{const time=clock(now,city.zone);return {key:cityKey(city),city,local:false,home:cityKey(city)===cityKey(home),time,position:position(time),lane:0,left:0,stack:0};})];
 marks.sort((a,b)=>a.position-b.position||Number(b.local)-Number(a.local)||a.key.localeCompare(b.key));
 marks.forEach((mark,i)=>{
  mark.lane=i%2;
  mark.stack=i>0&&mark.position-marks[i-1].position<1.3?marks[i-1].stack+1:0;
 });
 for(const lane of [0,1]){
  const items=marks.filter(mark=>mark.lane===lane);
  for(const item of items)item.left=Math.max(0,Math.min(75,Math.round(item.position-12.5)));
  // At most two labels in each lane; reserve a full 25% per label and a
  // small gap. Shift labels, never their true local-time marker.
  if(items.length===2&&items[1].left-items[0].left<27){
   items[0].left=Math.max(0,Math.min(48,Math.round((items[0].left+items[1].left-27)/2)));
   items[1].left=items[0].left+27;
  }
 }
 return marks;
}

function ClockReadout({value}: {value:ReturnType<typeof clock>}){
 const [hours,minutes,seconds]=value.time.split(':');
 return <div className="ww-clock-readout">
  <strong style={{fontSize:'clamp(1.6rem,3vw,2.45rem)',lineHeight:1.05,letterSpacing:'-.04em',fontVariantNumeric:'tabular-nums',whiteSpace:'nowrap'}}>{hours}:{minutes}{seconds!==undefined&&<span style={{fontSize:'.55em',color:'var(--ww-muted)'}}>:{seconds}</span>}</strong>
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
  let poll:ReturnType<typeof setTimeout>|undefined,lastCompletedAt:number|undefined;
  async function refresh(){
   if(document.hidden)return;
   controller?.abort();const c=new AbortController();controller=c;
   const timer=setTimeout(()=>c.abort('timeout'),15000);
   const cities=[preferences.home,...preferences.favorites.slice(0,favoriteLimit)].filter((city): city is ClockCity => city !== null);
   const cache=visit?(visit.clockWeather??=new Map()):undefined;
   const entries=await Promise.all(cities.map(async city=>{
    const key=cityKey(city),saved=cache?.get(key);
    if(saved&&Date.now()-saved.fetchedAt<15*60_000&&freshWeatherClock({timezone:city.zone,current:saved.current},new Date(),city.zone))return [key,saved.current] as const;
    try{
     const w=await fetchWeather(city,c.signal,{publicCity:true,requireFresh:true,zone:city.zone});
     if(active&&!c.signal.aborted&&cache){if(cache.size>=16&&!cache.has(key))cache.delete(cache.keys().next().value!);cache.set(key,{current:w.current,fetchedAt:Date.now()});}
     return [key,w.current] as const;
    }catch{return [key,null] as const;}
   }));
   clearTimeout(timer);if(active&&controller===c){lastCompletedAt=Date.now();setConditions(Object.fromEntries(entries));schedule();}
  }
  function schedule(){
   clearTimeout(poll);poll=undefined;
   if(!active||document.hidden)return;
   const delay=lastCompletedAt===undefined?0:Math.max(0,15*60000-(Date.now()-lastCompletedAt));
   if(!delay)void refresh();else poll=setTimeout(()=>void refresh(),delay);
  }
  const visibility=()=>{
   if(document.hidden){clearTimeout(poll);poll=undefined;controller?.abort();controller=undefined;return;}
   schedule();
  };
  visibility();document.addEventListener('visibilitychange',visibility);
  return()=>{active=false;clearTimeout(poll);controller?.abort();document.removeEventListener('visibilitychange',visibility);};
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
 const favorites=preferences.favorites.slice(0,favoriteLimit);
 const marks=timelineMarks(now,local,localCity,preferences.home,favorites);
 const sun=solarPosition(now);
 const line=(lane:number)=><svg className="ww-atlas-connector" style={{gridRow:lane===0?2:4}} viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">{marks.filter(m=>m.lane===lane).map(m=><path key={m.key} d={lane===0?`M${m.left+12.5} 0 L${m.position} 32`:`M${m.position} 0 L${m.left+12.5} 32`} fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}</svg>;
 function renderMark(mark:ClockMark){
  const {city,local:isLocal}=mark;
  const label=city?clockCityLabel(city):{name:'Your local time',country:''},detail=city&&!isLocal?cityDetail(city):'',accessible=city?[city.name,detail].filter(Boolean).join(', '):'Your local time';
  const reading=city&&!isLocal?conditions[mark.key]:null;
  const weather=reading&&city&&!freshWeatherClock({timezone:city.zone,current:reading},now,city.zone)?null:reading;
  const description=describeWeather(weather?.code);
  const light=city?daylight(solarAltitude(city.lat,city.lng,sun)):'Daylight unknown';
  return <article className={`ww-saved-city ww-atlas-note${isLocal?' ww-device-clock':mark.home?' ww-saved-home':''}${selectedKey===mark.key||isLocal&&selectedKey===null?' ww-clock-selected':''}`} key={mark.key} aria-label={isLocal?'Device local time':undefined} data-at={mark.position.toFixed(5)} data-clock-key={mark.key} data-lane={mark.lane} style={{'--clock-start':mark.left+1,'--clock-row':mark.lane===0?1:5} as CSSProperties}>
   <div className="ww-atlas-role" style={{color:'var(--ww-muted)',fontSize:'.7rem',fontWeight:650,textTransform:'uppercase',letterSpacing:'.025em'}}><span>{isLocal?'Local time':mark.home?'Home':'Saved'}</span><span> · {light}</span></div>
   <div className="ww-atlas-title" style={{display:'flex',alignItems:'center',gap:'.15rem',flexWrap:'wrap'}}>
    <button type="button" className="ww-city-name" aria-label={accessible} aria-pressed={isLocal?selectedKey===null:selectedKey===mark.key} onClick={()=>onSelect(isLocal?null:mark.key)} title={city?.name??accessible}><span>{label.name}</span>{label.country&&<small aria-hidden="true"> {label.country}</small>}</button>
    {isLocal?<ActionButton variant={localCity?'icon':'secondary'} className="ww-clock-quiet ww-clock-location" style={localCity?{background:'transparent',borderColor:'transparent'}:undefined} disabled={locating} onClick={useCurrentLocation} aria-label={localCity?'Update location':'Use my location'} title={localCity?'Update location':'Use my location'}><FiNavigation aria-hidden="true"/>{!localCity&&<span>Use my location</span>}</ActionButton>:mark.home?<ActionButton className="ww-clock-quiet" onClick={resetToLocal}>Use local time</ActionButton>:<ActionButton variant="icon" className="ww-clock-quiet" style={{background:'transparent',borderColor:'transparent'}} aria-label={'Remove '+accessible} title={'Remove '+accessible} onClick={()=>{if(city)choose(city,'remove');form.current?.querySelector('input')?.focus();}}><FiX aria-hidden="true"/></ActionButton>}
   </div>
   {detail&&<small title={detail}>{detail}</small>}
   <ClockReadout value={mark.time}/>
   {isLocal?<>{locationStatus&&<p className="ww-small" role="status">{locationStatus}</p>}</>:<div className="ww-clock-weather">
    <p className="ww-saved-weather">{weather?description.icon+' '+Math.round(weather.temperature)+'°C · '+description.label:weather===null?'Weather unavailable':'Loading weather…'}</p>
    {weather?.time&&<small>Forecast updated {weather.time.replace('T',' ')}</small>}
   </div>}
  </article>;
 }
 return <section className="ww-clock-settings" aria-label="My city clocks">
  <div className="ww-section-head">
   <div><span className="ww-kicker">The world at this moment</span><h2 className="ww-section-title">My city clocks</h2><p>Different places. Same moment. Compare your local time with up to {MAX_FAVORITES} saved cities.</p></div>
   <div className="ww-clock-search ww-search"><div className="ww-atlas-search-head" style={{...atlasMeta,marginBottom:'.35rem'}}><span>Find a city</span><span>{Math.min(preferences.favorites.length,favoriteLimit)+(preferences.home?1:0)}/{MAX_FAVORITES} saved</span></div><form ref={form} onSubmit={search}><FiSearch aria-hidden="true"/><CitySearchInput onCityPick={city=>{locationInteracted.current=true;cancelLocation();request.current?.abort();request.current=null;setBusy(false);setMessage('');setSearchResult(null);setQuery(citySuggestionLabel(city));setResults([city]);}} hideSuggestions={busy||results.length>0} aria-label="Find a clock city" value={query} onChange={e=>{request.current?.abort();request.current=null;setBusy(false);setResults([]);setQuery(e.target.value);setSearchResult(null);}} placeholder="Find any city, e.g. Shenzhen" required maxLength={100}/><ActionButton type="submit" variant="primary" disabled={busy} aria-label={busy?'Searching…':'Find city'} title="Find city"><FiArrowRight aria-hidden="true"/></ActionButton></form>{message&&<p role="status">{message}</p>}{searchResult==='error'&&<ServiceNotice kind="unavailable" compact title="City search is temporarily unavailable." message="Your saved clocks still work." onRetry={()=>form.current?.requestSubmit()}/>}{searchResult==='empty'&&<ServiceNotice kind="empty" compact title="No city found." message="Try a different name."/>}{results.length>0&&<ScrollablePanel label="Matching clock cities" initialItems={4} mobileOnly>{results.map(city=><div data-scroll-item className="ww-city-result" key={cityKey(city)}><div><b>{city.name}</b><small>{city.zone.replaceAll('_',' ')}</small></div><button type="button" className="ww-secondary" onClick={()=>choose(city,'home')}>Set as home</button><button type="button" disabled={preferences.favorites.length>=favoriteLimit||cityKey(preferences.home)===cityKey(city)||preferences.favorites.some(c=>cityKey(c)===cityKey(city))} onClick={()=>choose(city,'add')}>Add favorite</button></div>)}</ScrollablePanel>}</div>
  </div>
  <div className="ww-atlas-titlebar" style={{...atlasMeta,borderTop:'1px solid var(--ww-line)',paddingTop:'1rem',fontWeight:650,textTransform:'uppercase',letterSpacing:'.05em'}}><span>Your world in 24 hours</span><span>Current moment · {clock(now,'UTC').time.slice(0,5)} UTC</span></div>
  <div className="ww-clock-atlas">
   <div className="ww-atlas-scale" aria-label="24-hour local clock scale">
    <div className="ww-atlas-rail" style={{display:'grid',gridTemplateColumns:'repeat(4,minmax(0,1fr))',height:'2rem',position:'relative',borderRadius:'2rem',background:'#244b4d',isolation:'isolate'}} aria-hidden="true">{['Overnight','Morning','Afternoon','Evening'].map((phase,i)=><span key={phase} style={{display:'grid',placeItems:'center',overflow:'hidden',borderRadius:i===0?'2rem 0 0 2rem':i===3?'0 2rem 2rem 0':0,fontSize:'min(.65rem,3.1vw)',background:['#244b4d','#dce9d9','#eedec2','#394f53'][i],color:['#fff','#35594b','#634b2b','#fff'][i]}}>{phase}</span>)}{marks.map(m=><i key={m.key} className={m.local?'ww-atlas-local-dot':''} style={{position:'absolute',width:10,height:10,borderRadius:'50%',background:m.local?'var(--ww-teal)':'#bd8548',border:'2px solid #fffef9',boxShadow:'0 0 0 1px '+(m.local?'var(--ww-teal)':'#bd8548'),transform:'translate(-50%,-50%)',zIndex:1,left:m.position+'%',top:(m.stack===0?50:m.stack===1?22:m.stack===2?78:6)+'%'}}/>)}</div>
    <div className="ww-atlas-ticks" style={{display:'flex',justifyContent:'space-between',color:'var(--ww-muted)',fontSize:'min(.7rem,3.8vw)',fontVariantNumeric:'tabular-nums',marginTop:'.35rem'}} aria-hidden="true">{['00:00','06:00','12:00','18:00','24:00'].map(t=><span key={t}>{t}</span>)}</div>
   </div>
   {line(0)}{line(1)}{marks.map(renderMark)}
  </div>
  <p className="ww-atlas-caption">Each marker shows local clock time on the same 24-hour scale. Daylight labels reflect estimated sunlight, not the clock-time bands.</p>
  {preferences.favorites.length>favoriteLimit&&<details><summary>Previously saved favorites</summary><p>These cities are still saved. Remove a favorite from the board to bring the next one onto it.</p><ScrollablePanel label="Previously saved cities" initialItems={4} mobileOnly><ul>{preferences.favorites.slice(favoriteLimit).map(c=><li data-scroll-item key={cityKey(c)}>{c.name} <button className="ww-secondary" type="button" onClick={()=>choose(c,'remove')}>Remove {c.name}</button></li>)}</ul></ScrollablePanel></details>}
  <small>Clock times update live · Weather updates every 15 minutes · Saved on this device.</small>
 </section>;
}
