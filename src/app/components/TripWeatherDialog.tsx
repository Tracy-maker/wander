import {workspaceSessionStorage} from '../../utils/deviceWorkspaceScope';
import {useEffect,useId,useRef} from 'react';
import {FiCloud} from 'react-icons/fi';
import type {TripWeatherRisk} from '../../utils/tripWeather';
import {describeWeather} from '../../utils/weatherData.mjs';
import type {WeatherForecast} from '../../utils/weatherData.mjs';
import TripWeatherNotice from './TripWeatherNotice';

type Props={
 tripId:string;dayId:string;city:string;date:string;
 risk?:TripWeatherRisk;forecastDay?:NonNullable<WeatherForecast['days']>[number];
 allowAuto:boolean;onClear?:()=>boolean;onReschedule?:(trigger:HTMLButtonElement)=>void;
};
const field=(value:number|null|undefined,suffix:string)=>value==null?'—':Math.round(value)+suffix;

export default function TripWeatherDialog({tripId,dayId,city,date,risk,forecastDay,allowAuto,onClear,onReschedule}:Props){
 const sessionStorage=workspaceSessionStorage();
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const autoSeen=useRef(new Set<string>());
 const title=useId(),description=useId();
 // Weather refreshes do not reopen the same notice. A changed risk may merit a fresh notice.
 // Don’t interrupt routine planning for ordinary rain or fog. The Weather button still shows those forecasts.
 const autoRisk=risk?.level==='severe'||risk?.label==='Snow';
 const key='wanderwhiz.trip-weather-viewed.v1:'+JSON.stringify([tripId,dayId,date,risk?.label]);
 function markSeen(){
  if(!risk)return;
  autoSeen.current.add(key);
  try{sessionStorage.setItem(key,'1');}catch{/* Keep the session-local fallback. */}
 }
 useEffect(()=>{
  const panel=dialog.current;
  if(!autoRisk||!allowAuto||!panel||autoSeen.current.has(key))return;
  try{if(sessionStorage.getItem(key)==='1')return;}catch{/* Storage is optional. */}
  if(document.querySelector('dialog[open]:not(.ww-trip-weather-dialog)'))return;
  if(!panel.open)panel.showModal();
  autoSeen.current.add(key);
  try{sessionStorage.setItem(key,'1');}catch{/* Storage is optional. */}
 },[allowAuto,key,autoRisk]);
 const close=()=>dialog.current?.close();
 const condition=describeWeather(forecastDay?.code);
 return <>
  <button ref={trigger} type="button" aria-label="Weather for this day" aria-haspopup="dialog" onClick={()=>{
   if(dialog.current&&!dialog.current.open){dialog.current.showModal();markSeen();}
  }}><FiCloud aria-hidden="true"/> Weather{risk&&<span className="ww-trip-weather-dot" aria-hidden="true"/>}</button>
  <dialog ref={dialog} className="ww-trip-weather-dialog" aria-labelledby={title} aria-describedby={description}
   onClose={()=>trigger.current?.focus({preventScroll:true})}>
   <div className="ww-trip-weather-dialog-head">
    <div><h3 id={title}>{risk?'Weather may affect this day':'Weather for this day'}</h3>
     <p id={description}>{city} · <time dateTime={date}>{date}</time> (local)</p></div>
    <button type="button" className="ww-secondary" onClick={close} aria-label="Close weather forecast">✕</button>
   </div>
   {forecastDay?<dl className="ww-trip-weather-facts">
    <div><dt>Forecast</dt><dd>{condition.label}</dd></div>
    <div><dt>High</dt><dd>{field(forecastDay.high,'°C')}</dd></div>
    <div><dt>Low</dt><dd>{field(forecastDay.low,'°C')}</dd></div>
    <div><dt>Chance of rain</dt><dd>{field(forecastDay.rain,'%')}</dd></div>
   </dl>:!risk&&<p>No forecast is available for this trip date yet.</p>}
   {risk&&<TripWeatherNotice key={key} city={city} date={date} risk={risk} compact
    onKeep={close} onClear={onClear?()=>{const changed=onClear();if(changed)close();return changed;}:undefined}
    onReschedule={onReschedule?()=>{close();if(trigger.current)onReschedule(trigger.current);}:undefined}/>}
  </dialog>
 </>;
}
