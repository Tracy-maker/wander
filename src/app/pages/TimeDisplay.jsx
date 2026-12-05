import React, {useEffect,useMemo,useState} from 'react';
import {WORLD_CITIES,solarPosition,solarAltitude,daylight,project,clock,shadePaths} from '../../utils/worldTime.mjs';
import CityClockPreferences from '../components/CityClockPreferences/CityClockPreferences';
import {CITY_STORAGE,cityKey,sanitizePreferences} from '../../utils/cityPreferences.mjs';
import worldLand from '../../assets/world-land.svg';
import '../../wander.css';
const symbols={Daylight:'☀',Twilight:'◒',Night:'☾'};
const labels={'Honolulu':[-8,18],'Los Angeles':[-8,-9],'New York':[8,-10],'São Paulo':[8,17],'London':[-8,-10],'Cairo':[9,15],'Delhi':[10,-8],'Tokyo':[-8,-10],'Melbourne':[-9,19],'Auckland':[-8,-9]};
export default function TimeDisplay(){
 const [now,setNow]=useState(()=>new Date());
 const [preferences,setPreferences]=useState(()=>{const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;try{return sanitizePreferences(JSON.parse(localStorage.getItem(CITY_STORAGE)),zone);}catch{return sanitizePreferences(null,zone);}});
 const [selected,setSelected]=useState(()=>preferences.home.name);
 useEffect(()=>{try{localStorage.setItem(CITY_STORAGE,JSON.stringify(preferences));}catch{}},[preferences]);
 useEffect(()=>{const id=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(id);},[]);
 const minute=Math.floor(now.getTime()/60000);
 const sun=useMemo(()=>solarPosition(new Date(minute*60000)),[minute]);
 const shade=useMemo(()=>shadePaths(sun),[sun]);
 const allCities=useMemo(()=>Array.from(new Map([...WORLD_CITIES,preferences.home,...preferences.favorites].map(c=>[cityKey(c),c])).values()),[preferences]);
 const cities=allCities.map(c=>({...c,...clock(now,c.zone),light:daylight(solarAltitude(c.lat,c.lng,sun))}));
 const active=cities.find(c=>c.name===selected)||cities[0];
 const [sx,sy]=project(sun.declination*180/Math.PI,sun.longitude);
 const local=clock(now,Intl.DateTimeFormat().resolvedOptions().timeZone);
 return <main className="ww-page ww-world"><div className="ww-shell">
 <header className="ww-heading"><div><span className="ww-kicker">THE WORLD, TOGETHER</span><h1>While you were sleeping.</h1><p>Follow the sun across the world. Every clock updates live.</p></div><div className="ww-local"><span>Your local time</span><strong>{local.time}</strong><small>{local.date} · {local.offset}</small></div></header>
 <CityClockPreferences preferences={preferences} setPreferences={setPreferences} now={now} onSelect={setSelected}/>
 <div className="ww-world-layout"><section className="ww-map-card"><div className="ww-map-top"><div><span className="ww-kicker">LIVE WORLD CLOCK</span><h2>One planet. Many moments.</h2></div><span className="ww-live"><i/> LIVE · UTC {clock(now,'UTC').time}</span></div>
 <svg className="ww-world-svg" viewBox="0 0 1000 500" role="group" aria-label="World map with approximate daylight, twilight and night regions">
 <defs><clipPath id="ww-world-clip"><rect width="1000" height="500" rx="10"/></clipPath></defs><g clipPath="url(#ww-world-clip)"><rect width="1000" height="500" fill="#d9eaf0"/><image href={worldLand} width="1000" height="500"/>
 {Array.from({length:11},(_,i)=><path key={'v'+i} d={'M'+(i+1)*1000/12+' 0V500'} stroke="#fff" strokeOpacity=".45" strokeWidth=".8"/>)}
 {Array.from({length:5},(_,i)=><path key={'h'+i} d={'M0 '+(i+1)*500/6+'H1000'} stroke="#fff" strokeOpacity=".45" strokeWidth=".8"/>)}
 <path d={shade.night} fill="#172950" opacity=".79"/><path d={shade.twilight} fill="#b7808e" opacity=".55"/>
 <circle cx={sx} cy={sy} r="12" fill="#ffe39b" opacity=".7"/><circle cx={sx} cy={sy} r="5" fill="#ffe39b"/>
 {cities.map(c=>{const [x,y]=project(c.lat,c.lng);return <g key={c.name} role="button" tabIndex={0} aria-label={c.name+' '+c.time+', '+c.light} aria-pressed={selected===c.name} onClick={()=>setSelected(c.name)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(c.name);}}} style={{cursor:'pointer'}}><circle cx={x} cy={y} r="12" fill="transparent"/><circle cx={x} cy={y} r={selected===c.name?7:4.5} fill={c.light==='Night'?'#e1e6ff':'#f5ae4d'} stroke={selected===c.name?'#e86d54':'white'} strokeWidth={selected===c.name?3:1.5}/>{selected===c.name&&<circle cx={x} cy={y} r="12" fill="none" stroke="#e86d54" strokeWidth="1.5"/>}{(labels[c.name]||selected===c.name)&&<text x={x+(labels[c.name]||[8,-10])[0]} y={y+(labels[c.name]||[8,-10])[1]} textAnchor={(labels[c.name]||[8,-10])[0]<0?'end':'start'} fontSize="12" fontWeight="700" fill={c.light==='Night'?'#ffffff':'#173f43'} stroke={c.light==='Night'?'#233c59':'#e9f4ef'} strokeWidth="2.3" paintOrder="stroke" pointerEvents="none">{c.name} {c.time.slice(0,5)}</text>}</g>})}</g></svg>
 <div className="ww-map-legend"><span><i style={{background:'#a6cfc1'}}/> Daylight</span><span><i style={{background:'#b7808e'}}/> Twilight</span><span><i style={{background:'#243658'}}/> Night</span><small>Approximate solar illumination · Natural Earth</small></div></section>
 <aside className={'ww-city-spotlight '+(active.light==='Night'?'ww-night':'')}><span className="ww-kicker">CITY SPOTLIGHT</span><div className="ww-orb">{symbols[active.light]}</div><h2>{active.name}</h2><strong>{active.time}</strong><p>{active.date} · {active.offset}</p><span className="ww-pill">{active.light}</span><p className="ww-small">Select a city on the map or below to explore its local time.</p></aside></div>
 <div className="ww-city-grid">{cities.map(c=><button type="button" key={c.name} aria-pressed={selected===c.name} onClick={()=>setSelected(c.name)} className={'ww-city '+(c.light==='Night'?'ww-night':'')+(selected===c.name?' ww-active':'')}><span className="ww-city-label"><b>{c.name}</b><span aria-label={c.light}>{symbols[c.light]}</span></span><strong>{c.time.slice(0,5)}</strong><small>{c.date} · {c.offset}</small></button>)}</div>
 </div></main>;
}
