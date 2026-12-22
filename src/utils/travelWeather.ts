import {coordinate} from './mapData.mjs';
import {normalizeWeather} from './weatherData.mjs';

type PendingForecast={controller:AbortController;response:Promise<ReturnType<typeof normalizeWeather>>;listeners:number};
const pendingForecasts=new Map<string,PendingForecast>();
const MAX_PENDING_FORECASTS=32;
async function loadForecast(url:string,signal?:AbortSignal){
 const res=await fetch(url,{signal});if(!res.ok)throw Error('Weather service unavailable. Try again later.');
 return normalizeWeather(await res.json());
}
export async function fetchWeather(location: {lat?: unknown; lng?: unknown} | null | undefined,signal?: AbortSignal,options?:{hourly?:boolean}){
 signal?.throwIfAborted();
 const p=coordinate(location?.lat,location?.lng);if(!p)throw Error('Choose a valid location.');
 const url=new URL(process.env.REACT_APP_WEATHER_URL||'https://api.open-meteo.com/v1/forecast');
 const params={latitude:p.lat,longitude:p.lng,current:'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset',timezone:'auto',forecast_days:7};
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
 if(options?.hourly){
  url.searchParams.set('hourly','weather_code,precipitation_probability,temperature_2m,apparent_temperature,wind_gusts_10m');
  url.searchParams.set('temperature_unit','celsius');
  url.searchParams.set('wind_speed_unit','kmh');
 }
 const key=url.href;
 let pending=pendingForecasts.get(key);
 if(!pending){
  // Keep exact request coordinates only while the request is active.
  if(pendingForecasts.size>=MAX_PENDING_FORECASTS)return loadForecast(key,signal);
  const controller=new AbortController();
  const entry:PendingForecast={controller,listeners:0,response:Promise.resolve().then(()=>{
   controller.signal.throwIfAborted();return loadForecast(key,controller.signal);
  })};
  pendingForecasts.set(key,entry);pending=entry;
  const forget=()=>{if(pendingForecasts.get(key)===entry)pendingForecasts.delete(key);};
  void entry.response.then(forget,forget);
 }
 const entry=pending;
 entry.listeners++;
 let onAbort:(()=>void)|undefined;
 try{
  const canceled=signal?new Promise<never>((_,reject)=>{
   onAbort=()=>reject(signal.reason);
   signal.addEventListener('abort',onAbort,{once:true});
  }):undefined;
  const result=await (canceled?Promise.race([entry.response,canceled]):entry.response);
  signal?.throwIfAborted();
  return result;
 }finally{
  if(onAbort)signal?.removeEventListener('abort',onAbort);
  if(--entry.listeners===0&&pendingForecasts.get(key)===entry){
   pendingForecasts.delete(key);entry.controller.abort();
  }
 }
}
