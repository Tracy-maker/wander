import React from 'react';
import {travelAdvice} from '../../../utils/weatherData.mjs';
export default function TravelBuddy({city,weather,location}){
 const tips=travelAdvice(weather);
 const show=question=>window.dispatchEvent(new CustomEvent('pip-open',{detail:{question,location:location?{lat:location.lat,lng:location.lng,label:city}:null}}));
 return <section className="ww-buddy ww-panel"><div className="ww-buddy-heading"><div><span className="ww-kicker">PACK SMART</span><h2>Travel tips for your day</h2><p>Weather, packing and time-zone help from Pip.</p></div></div><div className="ww-offline-tips"><b>Pip’s quick travel tips</b>{tips.length?<div className="ww-tip-grid">{tips.map(t=><details key={t.title}><summary><span aria-hidden="true">{t.icon}</span><strong>{t.title}</strong></summary><p>{t.text}</p></details>)}</div>:<p>Choose a destination to see weather-aware travel tips.</p>}</div><div className="ww-chips">{['What should I pack today?','Plan a weather-friendly day.','What time is it in Tokyo?'].map(q=><button type="button" key={q} onClick={()=>show(q)}>{q}</button>)}<button type="button" onClick={()=>show()}>Open Pip</button></div></section>;
}
