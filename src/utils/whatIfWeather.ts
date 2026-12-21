import type {EventCity} from './eventCities.mjs';
import {reliableCityForecastDay} from './tripDecisionEvidence.ts';
import {isForecastClock,type WeatherForecast} from './weatherData.mjs';

export const weatherScenarios=[
 ['rain','Rain',1],['heavy-rain','Heavy rain',2],['thunder','Thunderstorms',2],
 ['snow','Snow',1],['heavy-snow','Heavy snow',2],['hail','Hail',2],
 ['flood','Flooding',3],['wind','Strong winds',2],['cyclone','Typhoon, hurricane or cyclone',3],
 ['fog','Fog',2],['dust','Sand or dust storm',2],['heat','Extreme heat',2],
 ['cold','Extreme cold',2],['wildfire','Bushfire or wildfire',3],['smoke','Smoke',2],
] as const;
export type WeatherConditionId=(typeof weatherScenarios)[number][0];
type Risk=0|1|2|3;
type Hazard={condition:WeatherConditionId;risk:1|2|3};
export type WeatherWindow=Hazard&{start:number;end:number};
type OfficialLink={label:string;url:string};
export type WhatIfWeather={
 source:'forecast'|'scenario'|'unavailable';
 risk:Risk;condition:WeatherConditionId|null;label:string;windows:WeatherWindow[];
 official:OfficialLink;note:string;
};
const labels=new Map(weatherScenarios.map(([id,label,risk])=>[id,{label,risk}] as const));
const noAlertCheck='Official alerts, closures and local conditions are not verified here.';
const official=(country?:string):OfficialLink=>{
 switch(country?.toUpperCase()){
 case 'AU':return {label:'Bureau of Meteorology warnings',url:'https://www.bom.gov.au/weather-and-climate/warnings-and-alerts'};
 case 'JP':return {label:'Japan Meteorological Agency warnings',url:'https://www.jma.go.jp/bosai/warning/'};
 case 'US':return {label:'National Weather Service warnings',url:'https://www.weather.gov/'};
 default:return {label:'Official warnings from WMO member agencies',url:'https://severeweather.wmo.int/'};
 }
};
function clockParts(zone:string,now:Date){
 try{
  const format=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const parts=format.formatToParts(now);
  const part=(type:string)=>parts.find(x=>x.type===type)?.value??'';
  return {date:[part('year'),part('month'),part('day')].join('-'),minute:Number(part('hour'))*60+Number(part('minute'))};
 }catch{return null;}
}
const isNumber=(v:unknown,low:number,high:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=low&&v<=high;
const validWeatherCode=(code:unknown):code is number=>typeof code==='number'&&[0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99].includes(code);
type Observed={code?:number|null;rain?:number|null;gust?:number|null;high?:number|null;low?:number|null};
function signals(row:Observed):Hazard[]{
 const out:Hazard[]=[];
 const c=row.code??-1;
 const gust=isNumber(row.gust,0,500)?row.gust:0;
 // Planning thresholds only, not local advisory or emergency criteria.
 if([95,96,99].includes(c))out.push({condition:c===95?'thunder':'hail',risk:c===99&&gust>=85?3:2});
 else if([65,67,82].includes(c))out.push({condition:'heavy-rain',risk:2});
 else if([56,57,66].includes(c))out.push({condition:'rain',risk:2});
 else if([51,53,55,61,63,80,81].includes(c)||(c<4&&isNumber(row.rain,60,100)))out.push({condition:'rain',risk:1});
 if([75,86].includes(c))out.push({condition:'heavy-snow',risk:2});
 else if([71,73,77,85].includes(c))out.push({condition:'snow',risk:1});
 if([45,48].includes(c))out.push({condition:'fog',risk:2});
 if(gust>=65)out.push({condition:'wind',risk:gust>=105?3:2});
 if(isNumber(row.high,38,70))out.push({condition:'heat',risk:row.high>=45?3:2});
 if(isNumber(row.low,-85,-20))out.push({condition:'cold',risk:row.low<=-35?3:2});
 return out;
}
const priority=(condition:WeatherConditionId)=>['flood','wildfire','cyclone','hail','thunder','wind','heavy-snow','heavy-rain','dust','smoke','fog','heat','cold','rain','snow'].indexOf(condition);
const strongest=<T extends Hazard>(rows:T[])=>[...rows].sort((a,b)=>b.risk-a.risk||priority(a.condition)-priority(b.condition))[0];
function addWindow(windows:WeatherWindow[],candidate:WeatherWindow){
 if(candidate.start>=candidate.end)return;
 const recent=windows.filter(x=>x.condition===candidate.condition&&x.risk===candidate.risk).at(-1);
 if(recent&&recent.end>=candidate.start)recent.end=Math.max(recent.end,candidate.end);
 else windows.push(candidate);
}

/** Reuse the destination forecast. These are planning signals, never a route
 * clearance, an official warning, or evidence of wildfire, flooding or a cyclone.
 * Windows use destination-local minutes (0..1440), and are approximate hourly
 * bins, not exact times of onset. Missing values do not prove normal conditions. */
export function whatIfWeather(city:EventCity|null,date:string,forecast:WeatherForecast|null|undefined,receivedAt:Date,override?:WeatherConditionId):WhatIfWeather{
 const link=official(city?.country);
 const fallback={source:'unavailable',risk:0,condition:null,label:'Forecast unavailable',windows:[],official:link,
  note:'No matching destination forecast was available. You can choose a condition to simulate. '+noAlertCheck} as const;
 const local=city?clockParts(city.zone,receivedAt):null;
 const overrideRow=override?labels.get(override):undefined;
 if(override&&overrideRow){
  // A manual assumption must not downgrade a current, high-impact forecast.
  const outside=forecast?whatIfWeather(city,date,forecast,receivedAt):null;
  if(outside?.risk===3&&overrideRow.risk<3)return outside;
  return {source:'scenario',risk:overrideRow.risk,condition:override,label:overrideRow.label,official:link,
   windows:[],note:'This is a simulated condition, not an observed event or official warning.'};
 }
 if(!city||!local||!forecast)return {...fallback,windows:[]};
 const day=reliableCityForecastDay(city,date,forecast,receivedAt);
 if(!day)return {...fallback,windows:[]};
 const cutoff=local.date===date?local.minute:0;
 const hours=(forecast.hours??[]).filter(row=>isForecastClock(row.time)&&row.time.startsWith(date+'T'));
 const windows:WeatherWindow[]=[];
 let checked=0;
 for(const row of [...hours].sort((a,b)=>a.time.localeCompare(b.time))){
  const sample=Number(row.time.slice(11,13))*60+Number(row.time.slice(14,16));
  // Allow for the provider's preceding-hour precipitation/maximum gust
  // samplings and round up rather than implying an exact safe hand-off.
  const start=Math.max(cutoff,sample-60),end=Math.min(1440,sample+60);
  if(end<=start)continue;
  if(validWeatherCode(row.code)||isNumber(row.rain,0,100)||isNumber(row.gust,0,500)||
    isNumber(row.feelsLike??row.temperature,-85,70))checked++;
  const apparent=row.feelsLike??row.temperature;
  for(const hazard of signals({code:row.code,rain:row.rain,gust:row.gust,high:apparent,low:apparent}))
   addWindow(windows,{...hazard,start,end});
 }
 const current=forecast.current;
 // For legacy providers without hourly rows, label daily risk without
 // assigning the day's worst weather to a specific future time.
 const daily=signals({code:day.code,rain:day.rain,high:day.high,low:day.low,
  gust:date===local.date?current?.wind:undefined});
 const match=strongest(checked?[...windows,...(date!==local.date?daily.filter(row=>row.risk===3):[])]:daily);
 if(!checked&&!match&&!validWeatherCode(day.code)&&!isNumber(day.rain,0,100)&&!isNumber(day.high,-85,70)&&!isNumber(day.low,-85,70))
  return {...fallback,windows:[]};
 return {source:'forecast',risk:match?.risk??0,condition:match?.condition??null,
  label:match?labels.get(match.condition)!.label:'No disruption flagged in checked forecast data',
  official:link,windows:windows.sort((a,b)=>a.start-b.start||b.risk-a.risk),
  note:(checked?'Times are approximate and shown in destination local time. ':'Only a daily forecast was available; timing is not known. ')+noAlertCheck};
}
