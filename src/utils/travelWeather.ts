import {coordinate} from './mapData.mjs';
import {normalizeWeather} from './weatherData.mjs';
export async function fetchWeather(location: {lat?: unknown; lng?: unknown} | null | undefined,signal?: AbortSignal,options?:{hourly?:boolean}){
 const p=coordinate(location?.lat,location?.lng);if(!p)throw Error('Choose a valid location.');
 const url=new URL(process.env.REACT_APP_WEATHER_URL||'https://api.open-meteo.com/v1/forecast');
 const params={latitude:p.lat,longitude:p.lng,current:'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset',timezone:'auto',forecast_days:7};
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
 if(options?.hourly){
  url.searchParams.set('hourly','weather_code,precipitation_probability,temperature_2m,apparent_temperature,wind_gusts_10m');
  url.searchParams.set('temperature_unit','celsius');
  url.searchParams.set('wind_speed_unit','kmh');
 }
 const res=await fetch(url,{signal});if(!res.ok)throw Error('Weather service unavailable. Try again later.');return normalizeWeather(await res.json());
}
