import React, {useContext,useEffect,useLayoutEffect,useMemo,useState} from 'react';
import {solarPosition,solarAltitude,daylight,project,clock,shadePaths,WORLD_CITIES} from '../../utils/worldTime.mjs';
import {clockAtmosphere,clockPhaseLabel,type ClockAtmosphereScene} from '../../utils/clockAtmosphere';
import {TravelEssentialsVisitContext} from '../components/TravelEssentialsVisit';
import type {ClockCity} from '../../utils/cityPreferences.mjs';
import CityClockPreferences from '../components/CityClockPreferences/CityClockPreferences';
import {CITY_STORAGE,cityKey,availableFavoriteClocks,sanitizePreferences} from '../../utils/cityPreferences.mjs';
import worldLand from '../../assets/world-land.svg';
import {visualAsset} from '../../utils/visualAssets';
import {EVENT_CITIES} from '../../utils/eventCities';
import {clockCityLabel} from '../../utils/clockCityLabel';
import '../../wander.css';
import './solar-clock.css';
import GlobeViewport from '../components/WorldGlobe/GlobeViewport';
import {useTravelCinema} from './useTravelCinema';
import './travel-cinema.css';
const referenceCities=WORLD_CITIES.filter(c=>['New York','London','Tokyo','Melbourne'].includes(c.name));
const DEVICE='device-local';
const labels: Record<string,[number,number]>={'Honolulu':[-8,18],'Los Angeles':[-8,-9],'New York':[8,-10],'São Paulo':[8,17],'London':[-8,-10],'Cairo':[9,15],'Delhi':[10,-8],'Tokyo':[-8,-10],'Melbourne':[-9,19],'Auckland':[-8,-9]};
export default function TimeDisplay({switcher,onAtmosphereChange}: {switcher?: React.ReactNode;onAtmosphereChange?:(scene:ClockAtmosphereScene)=>void}){
 const cinemaHero=useTravelCinema();
 const [now,setNow]=useState(()=>new Date());
 const [preferences,setPreferences]=useState(()=>{try{return sanitizePreferences(JSON.parse(localStorage.getItem(CITY_STORAGE)!));}catch{return sanitizePreferences(null);}});
 const visit=useContext(TravelEssentialsVisitContext);
 const [localCity,setLocalCity]=useState<ClockCity|null>(()=>visit?.clockLocalCity??null);
 const localMatches=(city:ClockCity)=>!!localCity&&city.zone===localCity.zone&&city.name.split(',')[0].trim().toLowerCase()===localCity.name.split(',')[0].trim().toLowerCase()&&Math.hypot(city.lat-localCity.lat,city.lng-localCity.lng)<.3;
 const [selected,setSelected]=useState(()=>visit?.clockSelection??cityKey(preferences.home)??DEVICE);
 useLayoutEffect(()=>{if(visit){visit.clockSelection=selected;visit.clockLocalCity=localCity;}},[visit,selected,localCity]);
 useEffect(()=>{try{localStorage.setItem(CITY_STORAGE,JSON.stringify(preferences));}catch{}},[preferences]);
 useEffect(()=>{
  let interval:ReturnType<typeof setInterval>|undefined;
  const sync=()=>{
   clearInterval(interval);interval=undefined;
   if(document.hidden)return;
   setNow(new Date());interval=setInterval(()=>setNow(new Date()),1000);
  };
  sync();document.addEventListener('visibilitychange',sync);
  return()=>{clearInterval(interval);document.removeEventListener('visibilitychange',sync);};
 },[]);
 const minute=Math.floor(now.getTime()/60000);
 const sun=useMemo(()=>solarPosition(new Date(minute*60000)),[minute]);
 const shade=useMemo(()=>shadePaths(sun),[sun]);
 const allCities=useMemo(()=>Array.from(new Map([...referenceCities,preferences.home,...preferences.favorites.slice(0,availableFavoriteClocks(preferences))].filter((city): city is ClockCity => city !== null).map(c=>[cityKey(c),c])).values()),[preferences]);
 const catalog=useMemo(()=>{
  const result:ClockCity[]=[...allCities];
  for(const c of EVENT_CITIES){
   const duplicate=result.some(r=>r.zone===c.zone&&r.name.split(',')[0].trim().toLowerCase()===c.name.toLowerCase()&&Math.hypot(r.lat-c.lat,r.lng-c.lng)<.12);
   if(!duplicate)result.push(c);
  }
  return result;
 },[allCities]);
 const selectedCity=selected===DEVICE?null:catalog.find(c=>cityKey(c)===selected)??preferences.home;
 const activeKey=cityKey(selectedCity);
 const mapCities=Array.from(new Map([...allCities,...(selectedCity?[selectedCity]:[])].map(c=>[cityKey(c),c])).values()).map(c=>({...c,...clock(now,c.zone),light:daylight(solarAltitude(c.lat,c.lng,sun))}));
 const active=mapCities.find(c=>cityKey(c)===activeKey)??null;
 // The large catalog's times are minute-precise until selected; existing
 // quick and saved displayed clocks keep updating every second.
 const catalogMinutes=useMemo(()=>catalog.map(c=>({...c,...clock(new Date(minute*60000),c.zone),light:daylight(solarAltitude(c.lat,c.lng,sun))})),[catalog,minute,sun]);
 const cities=catalogMinutes.map(c=>mapCities.find(m=>cityKey(m)===cityKey(c))??c);
 const sceneCity=active??localCity;
 const sceneLabel=sceneCity?clockCityLabel(sceneCity):null;
 const sceneName=sceneCity?.name,sceneZone=sceneCity?.zone,sceneLat=sceneCity?.lat,sceneLng=sceneCity?.lng;
 const scene=useMemo(()=>clockAtmosphere(new Date(minute*60000),sceneName&&sceneZone&&sceneLat!==undefined&&sceneLng!==undefined?{name:sceneName,zone:sceneZone,lat:sceneLat,lng:sceneLng}:null),[minute,sceneName,sceneZone,sceneLat,sceneLng]);
 useEffect(()=>{onAtmosphereChange?.(scene);},[scene,onAtmosphereChange]);
 function cityDetail(city: ClockCity) {
  const sameName=cities.filter(c=>c.name===city.name);
  if(sameName.length<2) return '';
  const zone=city.zone.replaceAll('_',' ');
  return sameName.filter(c=>c.zone===city.zone).length>1
   ? `${zone} · ${city.lat.toFixed(2)}, ${city.lng.toFixed(2)}` : zone;
 }
 // Keep the painted pins small, but recognize taps within 15 CSS pixels.
 // When target areas overlap, pick the nearest city, not whichever pin was painted last.
 function selectMapCity(event:React.MouseEvent<SVGSVGElement>){
  if(!event.detail)return; // Each map pin handles keyboard activation itself.
  const transform=event.currentTarget.getScreenCTM();
  if(!transform)return;
  let nearest='', best=15**2;
  for(const city of mapCities){
   const [x,y]=project(city.lat,city.lng), point=new DOMPoint(x,y).matrixTransform(transform);
   const distance=(point.x-event.clientX)**2+(point.y-event.clientY)**2;
   if(distance<=best){nearest=cityKey(city);best=distance;}
  }
  if(nearest)setSelected(nearest);
 }
 const globePoints=useMemo(()=>catalogMinutes.map(c=>({key:cityKey(c),name:c.name,lat:c.lat,lng:c.lng,zone:c.zone,time:c.time,date:c.date,offset:c.offset,light:c.light,priority:allCities.some(a=>cityKey(a)===cityKey(c)),overview:WORLD_CITIES.some(a=>cityKey(a)===cityKey(c)),label:c.name+(cityDetail(c)?', '+cityDetail(c):'')+' '+c.time+', '+c.light,selected:cityKey(c)===activeKey})),[catalogMinutes,allCities,activeKey]);
 const globeFocus=useMemo(()=>sceneLat!==undefined&&sceneLng!==undefined?{lat:sceneLat,lng:sceneLng}:null,[sceneLat,sceneLng]);
 const [sx,sy]=project(sun.declination*180/Math.PI,sun.longitude);
 const local=clock(now,localCity?.zone);
 const [hours,minutes,seconds]=(active??local).time.split(':');
 const phase=sceneCity?scene.phase:'local';
 return <main className="ww-page ww-world ww-essentials-page"><div className="ww-shell">
 {switcher}
 <section ref={cinemaHero} className="ww-solar-observatory ww-essentials-cinema" data-clock-phase={phase} data-clock-tone={scene.phase} aria-labelledby="ww-solar-title">
  <header className="ww-solar-head">
   <div><span className="ww-solar-kicker">The world at this moment</span><h1 id="ww-solar-title">World Clock</h1><p>Follow daylight around the world, then choose a city to see its time.</p></div>
   <div className="ww-solar-utc"><i aria-hidden="true"/> UTC <time>{clock(now,'UTC').time.slice(0,5)}</time></div>
  </header>
  <div className="ww-solar-grid">
   <figure className="ww-solar-figure">
    <GlobeViewport cities={globePoints} focus={globeFocus} sun={sun} onSelect={setSelected} fallback={<svg className="ww-world-svg" viewBox="0 0 1000 500" role="group" onClick={selectMapCity} aria-label="World map with approximate daylight, twilight and night regions">
     <defs>
      <clipPath id="ww-world-clip"><rect width="1000" height="500" rx="10"/></clipPath>
      <filter id="ww-solar-edge"><feGaussianBlur stdDeviation="3.2"/></filter>
      <mask id="ww-night-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="500"><rect width="1000" height="500" fill="#000"/><g filter="url(#ww-solar-edge)"><path d={shade.night} fill="#fff"/><path d={shade.twilight} fill="#797979"/></g></mask>
      <radialGradient id="ww-solar-glow"><stop stopColor="#fff3bd" stopOpacity=".85"/><stop offset="1" stopColor="#f4cb78" stopOpacity="0"/></radialGradient>
     </defs>
     <g clipPath="url(#ww-world-clip)">
      <rect width="1000" height="500" fill="#a0b4bf"/><image href={worldLand} width="1000" height="500"/>
      <image href={visualAsset("earth/day.webp")} width="1000" height="500" data-satellite="day"/><g mask="url(#ww-night-mask)"><rect width="1000" height="500" fill="#080e24" opacity=".8"/><image href={visualAsset("earth/night.webp")} width="1000" height="500" data-satellite="night"/></g>
      {Array.from({length:11},(_,i)=><path key={'v'+i} d={'M'+(i+1)*1000/12+' 0V500'} stroke="#fff" strokeOpacity=".06" strokeWidth=".8"/>)}
      {Array.from({length:5},(_,i)=><path key={'h'+i} d={'M0 '+(i+1)*500/6+'H1000'} stroke="#fff" strokeOpacity=".06" strokeWidth=".8"/>)}
      <circle cx={sx} cy={sy} r="67" fill="url(#ww-solar-glow)"/><circle cx={sx} cy={sy} r="5" fill="#fff0b8"/>
      {mapCities.map(c=>{
       const [x,y]=project(c.lat,c.lng),key=cityKey(c),current=key===activeKey;
       const detail=cityDetail(c),[labelX,labelY]=labels[c.name]||[9,-12];
       return <g className="ww-solar-pin" key={key} role="button" tabIndex={0} aria-label={c.name+(detail?', '+detail:'')+' '+c.time+', '+c.light} aria-pressed={current} onClick={e=>{if(!e.detail)setSelected(key);}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(key);}}}>
        <circle cx={x} cy={y} r={current?12:9} fill="none" stroke={current?'#ffa97b':'transparent'} strokeWidth="2"/>
        <circle cx={x} cy={y} r={current?6:4.5} fill={current?'#ffe2b5':'#f7f3e3'} stroke="#18263c" strokeWidth="1.6"/>
        {(detail||current)&&<text className="ww-solar-map-label" x={x+labelX} y={y+labelY} textAnchor={labelX<0?'end':'start'}>{c.name}</text>}
       </g>;
      })}
     </g>
    </svg>}/>
    <figcaption className="ww-solar-legend"><span>Daylight</span><span>Twilight</span><span>Night</span><small>NASA Blue Marble / Black Marble · estimated daylight</small></figcaption>
   </figure>
   <div className="ww-city-spotlight ww-solar-readout">
    <span className="ww-solar-kicker">{sceneCity?clockPhaseLabel[scene.phase]:'Device clock'}</span>
    <h2 title={sceneCity?.name} aria-label={sceneCity?.name??'Your local time'}>{sceneLabel?.name??'Your local time'}{sceneLabel?.country&&<small aria-hidden="true"> {sceneLabel.country}</small>}</h2>
    {active&&cityDetail(active)&&<small>{cityDetail(active)}</small>}
    <strong className="ww-solar-time">{hours}:{minutes}<span>:{seconds}</span></strong>
    <p>{(active??local).date} · {(active??local).offset}</p>
    {preferences.home&&active&&<button type="button" className="ww-local" onClick={()=>setSelected(DEVICE)}>Local <strong>{local.time}</strong></button>}
    {!sceneCity&&<p className="ww-solar-hint">Pick a city to see where it sits between day and night.</p>}
   </div>
  </div>
  <nav className="ww-solar-choices" aria-label="Quick world clocks">
   <button type="button" aria-pressed={activeKey===null} onClick={()=>setSelected(DEVICE)}>Local time</button>
   {referenceCities.filter(c=>!localMatches(c)).map(c=><button type="button" key={cityKey(c)} aria-pressed={activeKey===cityKey(c)} onClick={()=>setSelected(cityKey(c))}>{c.name}</button>)}
   <a href="#ww-solar-saved">Manage clocks ↓</a>
  </nav>
 </section>
 <div id="ww-solar-saved" data-cinema-next><CityClockPreferences preferences={preferences} setPreferences={setPreferences} now={now} local={local} localCity={localCity} onLocalCity={setLocalCity} selectedKey={activeKey} onSelect={key=>setSelected(key??DEVICE)} cityDetail={cityDetail}/></div>
 </div></main>;
}
