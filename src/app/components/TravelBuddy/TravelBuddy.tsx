import React from 'react';
import {FiMessageCircle} from 'react-icons/fi';
import type {WeatherForecast} from '../../../utils/weatherData.mjs';
import {travelAdvice} from '../../../utils/weatherData.mjs';
import './travel-buddy.css';
export default function TravelBuddy({city,weather,location}: {city?: string; weather?: WeatherForecast | null; location?: {lat: number; lng: number} | null}){
 const tips=travelAdvice(weather);
 const jump=(i: number)=>{const target=document.getElementById('weather-advice-'+i);if(!target)return;target.focus({preventScroll:true});target.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});target.classList.remove('ww-advice-highlight');void target.offsetWidth;target.classList.add('ww-advice-highlight');};
 const show=(question?: string)=>window.dispatchEvent(new CustomEvent('pip-open',{detail:{question,location:location?{lat:location.lat,lng:location.lng,label:city}:null}}));
 return <section className="ww-buddy ww-panel" aria-label="Travel tips for your day"><div className="ww-buddy-heading"><div><span className="ww-kicker">PACK SMART</span><h2>Travel tips for your day</h2><p>Weather, packing and time-zone help from Pip.</p></div></div><div className="ww-offline-tips"><b>Pip’s quick travel tips</b>{tips.length?<div className="ww-tip-grid">{tips.map((t,i)=><button type="button" className="ww-tip-jump" key={t.title} aria-controls={'weather-advice-'+i} onClick={()=>jump(i)}><span aria-hidden="true">{t.icon}</span><strong>{t.title}</strong><span aria-hidden="true">↓</span></button>)}</div>:<p>Choose a destination to see weather-aware travel tips.</p>}</div><div className="ww-chips">{['What should I pack today?','Plan a weather-friendly day.','What time is it in Tokyo?'].map(q=><button type="button" key={q} onClick={()=>show(q)}>{q}</button>)}</div><button className="ww-weather-pip-cta" type="button" onClick={()=>show()}><FiMessageCircle aria-hidden="true"/><span>Ask Pip for travel advice</span></button></section>;
}
