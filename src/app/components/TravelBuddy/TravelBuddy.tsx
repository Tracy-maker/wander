import React from 'react';
import {FiMessageCircle} from 'react-icons/fi';
import type {WeatherForecast} from '../../../utils/weatherData.mjs';
import {travelAdvice} from '../../../utils/weatherData.mjs';
import './travel-buddy.css';
export default function TravelBuddy({city,weather,location}: {city?: string; weather?: WeatherForecast | null; location?: {lat: number; lng: number} | null}){
 const tips=travelAdvice(weather);
 const show=(question?:string,weatherTip?:{title:string;text:string},trigger?:HTMLButtonElement)=>
  window.dispatchEvent(new CustomEvent('pip-open',{detail:{question,weatherTip,trigger,location:location?{lat:location.lat,lng:location.lng,label:city||'Current location'}:null}}));
 return <section className="ww-buddy ww-panel" aria-label="Travel tips for your day"><div className="ww-buddy-heading"><div><span className="ww-kicker">PACK SMART</span><h2>Travel tips for your day</h2><p>Weather, packing and time-zone help from Pip.</p></div></div><div className="ww-offline-tips"><b>Pip’s quick travel tips</b>{tips.length?<div className="ww-tip-grid">{tips.map(t=><button type="button" className="ww-tip-ask" key={t.title} onClick={event=>show(undefined,t,event.currentTarget)}><span aria-hidden="true">{t.icon}</span><strong>{t.title}</strong></button>)}</div>:<p>Choose a destination to see weather-aware travel tips.</p>}</div><div className="ww-chips ww-weather-prompts">{[
  ['What should I pack?','What should I pack today?'],
  ['Plan my day','Plan a weather-friendly day.'],
  ['Time in Tokyo?','What time is it in Tokyo?'],
 ].map(([label,question])=><button type="button" key={question} onClick={()=>show(question)}>{label}</button>)}</div><button className="ww-weather-pip-cta" type="button" onClick={()=>show()}><FiMessageCircle aria-hidden="true"/><span>Ask Pip for travel advice</span></button></section>;
}
