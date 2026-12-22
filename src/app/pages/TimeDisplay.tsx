import React, {useContext,useEffect,useLayoutEffect,useMemo,useState} from 'react';
import {solarPosition,solarAltitude,daylight,project,clock,shadePaths,worldClockGreeting} from '../../utils/worldTime.mjs';
import {clockAtmosphere,type ClockAtmosphereScene} from '../../utils/clockAtmosphere';
import {TravelEssentialsVisitContext} from '../components/TravelEssentialsVisit';
import type {ClockCity} from '../../utils/cityPreferences.mjs';
import CityClockPreferences from '../components/CityClockPreferences/CityClockPreferences';
import {CITY_STORAGE,cityKey,availableFavoriteClocks,sanitizePreferences} from '../../utils/cityPreferences.mjs';
import worldLand from '../../assets/world-land.svg';
import '../../wander.css';
const symbols={Daylight:'☀',Twilight:'◒',Night:'☾'};
const labels: Record<string,[number,number]>={'Honolulu':[-8,18],'Los Angeles':[-8,-9],'New York':[8,-10],'São Paulo':[8,17],'London':[-8,-10],'Cairo':[9,15],'Delhi':[10,-8],'Tokyo':[-8,-10],'Melbourne':[-9,19],'Auckland':[-8,-9]};
export default function TimeDisplay({switcher,onAtmosphereChange}: {switcher?: React.ReactNode;onAtmosphereChange?:(scene:ClockAtmosphereScene)=>void}){
 const [now,setNow]=useState(()=>new Date());
 const [preferences,setPreferences]=useState(()=>{try{return sanitizePreferences(JSON.parse(localStorage.getItem(CITY_STORAGE)!));}catch{return sanitizePreferences(null);}});
 const visit=useContext(TravelEssentialsVisitContext);
 const [localCity,setLocalCity]=useState<ClockCity|null>(()=>visit?.clockLocalCity??null);
 const [selected,setSelected]=useState(()=>visit?.clockSelection??cityKey(preferences.home));
 useLayoutEffect(()=>{if(visit){visit.clockSelection=selected;visit.clockLocalCity=localCity;}},[visit,selected,localCity]);
 useEffect(()=>{try{localStorage.setItem(CITY_STORAGE,JSON.stringify(preferences));}catch{}},[preferences]);
 useEffect(()=>{const id=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(id);},[]);
 const minute=Math.floor(now.getTime()/60000);
 const sun=useMemo(()=>solarPosition(new Date(minute*60000)),[minute]);
 const shade=useMemo(()=>shadePaths(sun),[sun]);
 const allCities=useMemo(()=>Array.from(new Map([preferences.home,...preferences.favorites.slice(0,availableFavoriteClocks(preferences))].filter((city): city is ClockCity => city !== null).map(c=>[cityKey(c),c])).values()),[preferences]);
 const cities=allCities.map(c=>({...c,...clock(now,c.zone),light:daylight(solarAltitude(c.lat,c.lng,sun))}));
 const active=cities.find(c=>cityKey(c)===selected)||cities.find(c=>cityKey(c)===cityKey(preferences.home));
 const activeKey=cityKey(active);
 const sceneCity=active??localCity;
 const sceneName=sceneCity?.name,sceneZone=sceneCity?.zone,sceneLat=sceneCity?.lat,sceneLng=sceneCity?.lng;
 useEffect(()=>{
  if(!onAtmosphereChange)return;
  const location=sceneName&&sceneZone&&sceneLat!==undefined&&sceneLng!==undefined?{name:sceneName,zone:sceneZone,lat:sceneLat,lng:sceneLng}:null;
  onAtmosphereChange(clockAtmosphere(new Date(minute*60000),location));
 },[minute,sceneName,sceneZone,sceneLat,sceneLng,onAtmosphereChange]);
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
  for(const city of cities){
   const [x,y]=project(city.lat,city.lng), point=new DOMPoint(x,y).matrixTransform(transform);
   const distance=(point.x-event.clientX)**2+(point.y-event.clientY)**2;
   if(distance<=best){nearest=cityKey(city);best=distance;}
  }
  if(nearest)setSelected(nearest);
 }
 const [sx,sy]=project(sun.declination*180/Math.PI,sun.longitude);
 const local=clock(now,localCity?.zone);
 return <main className="ww-page ww-world"><div className="ww-shell">
 {switcher}
 <header className="ww-heading"><div><span className="ww-kicker">THE WORLD, TOGETHER</span><h1>{worldClockGreeting(now)}</h1><p>{worldClockGreeting(now).startsWith('Good morning')?'Ready to begin a new journey today? ':''}Follow the sun across the world. Every clock updates live.</p></div>{preferences.home&&<div className="ww-local"><span>{localCity?localCity.name+' local time':'Your local time'}</span><strong>{local.time}</strong><small>{local.date} · {local.offset}</small></div>}</header>
 <CityClockPreferences preferences={preferences} setPreferences={setPreferences} now={now} local={local} localCity={localCity} onLocalCity={setLocalCity} selectedKey={activeKey} onSelect={setSelected} cityDetail={cityDetail}/>
 <div className="ww-world-layout"><section className="ww-map-card"><div className="ww-map-top"><div><span className="ww-kicker">LIVE WORLD CLOCK</span><h2>One planet. Many moments.</h2></div><span className="ww-live"><i/> LIVE · UTC {clock(now,'UTC').time}</span></div>
 <svg className="ww-world-svg" viewBox="0 0 1000 500" role="group" onClick={selectMapCity} aria-label="World map with approximate daylight, twilight and night regions">
 <defs><clipPath id="ww-world-clip"><rect width="1000" height="500" rx="10"/></clipPath></defs><g clipPath="url(#ww-world-clip)"><rect width="1000" height="500" fill="#d9eaf0"/><image href={worldLand} width="1000" height="500"/>
 {Array.from({length:11},(_,i)=><path key={'v'+i} d={'M'+(i+1)*1000/12+' 0V500'} stroke="#fff" strokeOpacity=".45" strokeWidth=".8"/>)}
 {Array.from({length:5},(_,i)=><path key={'h'+i} d={'M0 '+(i+1)*500/6+'H1000'} stroke="#fff" strokeOpacity=".45" strokeWidth=".8"/>)}
 <path d={shade.night} fill="#172950" opacity=".79"/><path d={shade.twilight} fill="#b7808e" opacity=".55"/>
 <circle cx={sx} cy={sy} r="12" fill="#ffe39b" opacity=".7"/><circle cx={sx} cy={sy} r="5" fill="#ffe39b"/>
 {cities.map(c=>{
  const [x,y]=project(c.lat,c.lng), key=cityKey(c), current=key===activeKey;
  const detail=cityDetail(c), [labelX,labelY]=labels[c.name]||[8,-10];
  return <g key={key} role="button" tabIndex={0} aria-label={c.name+(detail?', '+detail:'')+' '+c.time+', '+c.light} aria-pressed={current} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(key);}}} style={{cursor:'pointer'}}><circle cx={x} cy={y} r="12" fill="transparent"/><circle cx={x} cy={y} r={current?7:4.5} fill={c.light==='Night'?'#e1e6ff':'#f5ae4d'} stroke={current?'#e86d54':'white'} strokeWidth={current?3:1.5}/>{current&&<circle cx={x} cy={y} r="12" fill="none" stroke="#e86d54" strokeWidth="1.5"/>}{(labels[c.name]||current)&&<text x={x+labelX} y={y+labelY} textAnchor={labelX<0?'end':'start'} fontSize="12" fontWeight="700" fill={c.light==='Night'?'#ffffff':'#173f43'} stroke={c.light==='Night'?'#233c59':'#e9f4ef'} strokeWidth="2.3" paintOrder="stroke" pointerEvents="none">{c.name} {c.time.slice(0,5)}</text>}</g>;
 })}</g></svg>
 <div className="ww-map-legend"><span><i style={{background:'#a6cfc1'}}/> Daylight</span><span><i style={{background:'#b7808e'}}/> Twilight</span><span><i style={{background:'#243658'}}/> Night</span><small>Approximate solar illumination · Natural Earth</small></div></section>
 <aside className={'ww-city-spotlight '+(active?.light==='Night'?'ww-night':'')}><span className="ww-kicker">CITY SPOTLIGHT</span>{active?<><div className="ww-orb">{symbols[active.light]}</div><h2>{active.name}</h2>{cityDetail(active)&&<small>{cityDetail(active)}</small>}<strong>{active.time}</strong><p>{active.date} · {active.offset}</p><span className="ww-pill">{active.light}</span></>:<><h2>Compare a city</h2><p>Choose a saved city to compare its time with yours.</p></>}<p className="ww-small">Select a saved city on the map or in your personal clock board.</p></aside></div>
 </div></main>;
}
