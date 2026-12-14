import {addDays,localDate} from './eventCities.mjs';
import type {EventCity} from './eventCities.mjs';
import {reliableCityForecastDay} from './tripDecisionEvidence.ts';
import type {WeatherForecast} from './weatherData.mjs';

export type TripWeatherRisk={label:string;level:'adverse'|'severe'};
export type TripWeatherByDate=ReadonlyMap<string,TripWeatherRisk>;

export function inTripForecastWindow(city:EventCity,start:string,end:string,now=new Date()){
 if(!start||!end)return false;
 try{
  const today=localDate(city.zone,now);
  return start<=addDays(today,6)&&end>=today;
 }catch{return false;}
}

// Open-Meteo daily WMO codes are the expected worst conditions of the day, not official warnings.
// https://open-meteo.com/en/docs#weather_variable_documentation
export function tripWeatherForDate(city:EventCity,date:string,forecast:WeatherForecast,now=new Date()):TripWeatherRisk|undefined{
 const day=reliableCityForecastDay(city,date,forecast,now);
 if(!day)return;
 const code=day.code;
 if(code===95||code===96||code===97||code===99)return {label:'Thunderstorms',level:'severe'};
 if(code===65||code===82)return {label:'Heavy rain',level:'severe'};
 if(code===75||code===86)return {label:'Heavy snow',level:'severe'};
 if(code===56||code===57||code===66||code===67||code===48)return {label:'Freezing precipitation or ice',level:'severe'};
 if(typeof day.high==='number'&&day.high>=38)return {label:'Very high temperatures',level:'severe'};
 if(typeof day.low==='number'&&day.low<=-15)return {label:'Very low temperatures',level:'severe'};
 if(code===45)return {label:'Fog',level:'adverse'};
 if(code===71||code===73||code===77||code===85)return {label:'Snow',level:'adverse'};
 if(code===51||code===53||code===55||code===61||code===63||code===80||code===81)return {label:'Rain or showers',level:'adverse'};
}

export function tripWeatherByDate(city:EventCity,dates:readonly string[],forecast:WeatherForecast,now=new Date()):TripWeatherByDate{
 return new Map(dates.flatMap(date=>{const risk=tripWeatherForDate(city,date,forecast,now);return risk?[[date,risk]]:[];}));
}
