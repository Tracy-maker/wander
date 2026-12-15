import {useEffect,useState} from 'react';
import type {EventCity} from '../../utils/eventCities.mjs';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {DAY_FORECAST_TTL_MS} from '../../utils/tripDecisionEvidence';
import {inTripForecastWindow} from '../../utils/tripWeather';
import type {TripWeatherRisk} from '../../utils/tripWeather';
import type {WeatherForecast} from '../../utils/weatherData.mjs';
import './trip-weather-notice.css';

export function useTripForecast(city:EventCity|null,start:string,end:string){
 const lat=city?.lat,lng=city?.lng,zone=city?.zone;
 const key=lat===undefined||lng===undefined||!zone?'':[lat,lng,zone].join(':');
 const ready=city!==null&&inTripForecastWindow(city,start,end);
 const [data,setData]=useState<{key:string;forecast:WeatherForecast;seen:Date}|null>(null);
 useEffect(()=>{
  if(!ready||!key)return;
  const ctrl=new AbortController();
  let refresh:number|undefined;
  async function load(){
   const request=new AbortController();
   const abort=()=>request.abort();
   const limit=window.setTimeout(abort,5000);
   ctrl.signal.addEventListener('abort',abort,{once:true});
   try{
    const forecast=await fetchWeather({lat,lng},request.signal);
    if(!request.signal.aborted)setData({key,forecast,seen:new Date()});
   }catch{if(!ctrl.signal.aborted)setData(previous=>previous?.key===key?null:previous);}
   finally{
    window.clearTimeout(limit);
    ctrl.signal.removeEventListener('abort',abort);
    if(!ctrl.signal.aborted)refresh=window.setTimeout(()=>void load(),DAY_FORECAST_TTL_MS);
   }
  }
  void load();
  return()=>{ctrl.abort();window.clearTimeout(refresh);};
 },[key,lat,lng,ready]);
 return ready&&data?.key===key&&Date.now()-data.seen.getTime()<=DAY_FORECAST_TTL_MS+5000?data:null;
}

export default function TripWeatherNotice({city,date,risk,draft=false,soon=false,compact=false,onView,onClear,onReschedule,onKeep}:{
 city:string;date:string;risk:TripWeatherRisk;draft?:boolean;soon?:boolean;compact?:boolean;onView?:()=>void;onKeep?:()=>void;
 onClear?:()=>boolean;onReschedule?:(trigger:HTMLButtonElement)=>void;
}){
 const [choice,setChoice]=useState<'keep'|'clear'|null>(null);
 return <aside className="ww-trip-weather-notice" aria-label={soon?'Tomorrow’s weather forecast':'Trip weather forecast'}>
  <p><strong>{soon?'Tomorrow · ':''}{risk.label} forecast</strong>{!compact&&<span> · {city} · <time dateTime={date}>{date}</time> (local)</span>}</p>
  {risk.level==='severe'&&<p>Check local official warnings and travel updates before going out. This is a forecast, not an official warning.</p>}
  {draft?<p>{risk.level==='severe'?'This draft adds no outings or meal venues for this day. Keep it open and decide later.':'Pip has left sightseeing open and suggested only meal options where listed hours match. Check indoor seating and conditions before going.'}</p>:
   soon?<div className="ww-trip-actions"><button type="button" className="ww-secondary" onClick={onView}>View tomorrow’s plan</button></div>:
   (onClear||onReschedule||onKeep)&&<>
    {choice==='clear'?<div role="group" aria-label="Confirm leaving day open">
     <p>Remove the stops from this date? The day stays in your trip. This won’t cancel bookings or remove Favorites.</p>
     <div className="ww-trip-actions">
      <button type="button" className="ww-trip-danger" onClick={()=>{if(onClear?.())setChoice(null);}}>Confirm leave day open</button>
      <button type="button" className="ww-secondary" onClick={()=>setChoice(null)}>Cancel</button>
     </div>
    </div>:<div className="ww-trip-actions">
     <button type="button" className="ww-secondary" onClick={onKeep??(()=>setChoice('keep'))}>Keep current plan</button>
     {onClear&&<button type="button" className="ww-secondary" onClick={()=>setChoice('clear')}>Leave day open</button>}
     {onReschedule&&<button type="button" className="ww-secondary" onClick={event=>onReschedule(event.currentTarget)}>Reschedule stops</button>}
    </div>}
    {choice==='keep'&&<p role="status">Plan unchanged.</p>}
   </>}
 </aside>;
}
