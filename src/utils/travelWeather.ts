import {coordinate} from './mapData.mjs';
import {normalizeWeather} from './weatherData.mjs';

type PendingForecast={controller:AbortController;response:Promise<ReturnType<typeof normalizeWeather>>;listeners:number};
const pendingForecasts=new Map<string,PendingForecast>();
const MAX_PENDING_FORECASTS=32;
// Only explicit public-city consumers opt in. Device coordinates and private
// itinerary-only requests remain transient, even when the same transport is shared.
type Forecast=Awaited<ReturnType<typeof loadForecast>>;
const publicForecasts=new WeakMap<typeof fetch,Map<string,{value:Forecast;until:number}>>();
const PUBLIC_FORECAST_TTL=5*60_000;
function forecastCanCache(value:Forecast){
 if(!value.current.time||!value.timezone)return false;
 try{
  const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:value.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const parts=formatter.formatToParts(new Date());
  const part=(name:string)=>parts.find(row=>row.type===name)?.value??'';
  const localDay=part('year')+'-'+part('month')+'-'+part('day');
  const localClock=localDay+'T'+part('hour')+':'+part('minute')+'Z';
  const age=Date.parse(localClock)-Date.parse(value.current.time+'Z');
  return Number.isFinite(age)&&age>=-15*60_000&&age<=120*60_000&&value.current.time.startsWith(localDay+'T')&&value.days.some(day=>day.date===localDay);
 }catch{return false;}
}
async function loadForecast(url:string,signal?:AbortSignal){
 const res=await fetch(url,{signal});if(!res.ok)throw Error('Weather service unavailable. Try again later.');
 return normalizeWeather(await res.json());
}
export async function fetchWeather(location: {lat?: unknown; lng?: unknown} | null | undefined,signal?: AbortSignal,options?:{hourly?:boolean;publicCity?:boolean}){
 signal?.throwIfAborted();
 const p=coordinate(location?.lat,location?.lng);if(!p)throw Error('Choose a valid location.');
 const url=new URL(process.env.REACT_APP_WEATHER_URL||'https://api.open-meteo.com/v1/forecast');
 const params={latitude:p.lat,longitude:p.lng,current:'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset',timezone:'auto',forecast_days:7,temperature_unit:'celsius',wind_speed_unit:'kmh'};
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
 if(options?.hourly){
  url.searchParams.set('hourly','weather_code,precipitation_probability,temperature_2m,apparent_temperature,wind_gusts_10m');
 }
 const key=url.href;
 const cache=options?.publicCity?(publicForecasts.get(fetch)??new Map<string,{value:Forecast;until:number}>()):undefined;
 if(cache){
  publicForecasts.set(fetch,cache);
  const saved=cache.get(key);
  if(saved&&saved.until>Date.now()&&forecastCanCache(saved.value))return saved.value;
  if(saved)cache.delete(key);
 }
 let pending=pendingForecasts.get(key);
 if(!pending){
  // Keep exact request coordinates only while the request is active.
  if(pendingForecasts.size>=MAX_PENDING_FORECASTS)throw Error('Weather service is busy. Try again later.');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort('forecast timeout'),15_000);
  const entry:PendingForecast={controller,listeners:0,response:Promise.resolve().then(()=>{
   controller.signal.throwIfAborted();return loadForecast(key,controller.signal);
  })};
  pendingForecasts.set(key,entry);pending=entry;
  const forget=()=>{clearTimeout(timer);if(pendingForecasts.get(key)===entry)pendingForecasts.delete(key);};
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
  if(cache&&forecastCanCache(result)){
   if(cache.size>=MAX_PENDING_FORECASTS&&!cache.has(key))cache.delete(cache.keys().next().value!);
   cache.set(key,{until:Date.now()+PUBLIC_FORECAST_TTL,value:result});
  }
  return result;
 }finally{
  if(onAbort)signal?.removeEventListener('abort',onAbort);
  if(--entry.listeners===0&&pendingForecasts.get(key)===entry){
   pendingForecasts.delete(key);entry.controller.abort();
  }
 }
}
