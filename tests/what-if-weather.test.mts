import test from 'node:test';
import assert from 'node:assert/strict';
import {whatIfWeather,weatherScenarios} from '../src/utils/whatIfWeather.ts';
import {normalizeWeather,type WeatherForecast,type ForecastHour} from '../src/utils/weatherData.ts';

const tokyo={name:'Tokyo',country:'JP',lat:35.6762,lng:139.6503,zone:'Asia/Tokyo'};
const now=new Date('2026-12-20T03:10:00Z'); // 12:10 at the destination
const date='2026-12-20';
const hour=(at:string,code:number|null,fields:Partial<ForecastHour>={}):ForecastHour=>({
 time:date+'T'+at,code,rain:null,gust:null,temperature:null,feelsLike:null,...fields,
});
const forecast=(hours?:ForecastHour[],patch:Partial<WeatherForecast>={}):WeatherForecast=>({
 timezone:tokyo.zone,current:{time:date+'T12:00',temperature:18},
 days:[{date,code:80,rain:80,high:22,low:13},{date:'2026-12-21',code:3,high:19,low:6}],
 hours,...patch,
});
test('only use the selected destination date and remaining local hours',()=>{
 const evidence=whatIfWeather(tokyo,date,forecast([hour('08:00',95),hour('11:00',99,{gust:110}),hour('13:00',61),hour('14:00',61),hour('14:00',null,{time:'2026-12-21T14:00',gust:120})]),now);
 assert.equal(evidence.risk,1);
 assert.equal(evidence.condition,'rain');
 assert.deepEqual(evidence.windows,[{start:730,end:900,risk:1,condition:'rain'}]);
 assert.equal(evidence.source,'forecast');
 assert.equal(evidence.official.label,'Japan Meteorological Agency warnings');
 assert.match(evidence.note,/not verified/i);
});
test('severity combines hazardous forecast signals, not just a storm name',()=>{
 assert.equal(whatIfWeather(tokyo,date,forecast([hour('13:00',95)]),now).risk,2);
 assert.equal(whatIfWeather(tokyo,date,forecast([hour('13:00',99)]),now).risk,2);
 const risk=whatIfWeather(tokyo,date,forecast([hour('13:00',99,{gust:88})]),now);
 assert.equal(risk.risk,3);
 assert.equal(risk.condition,'hail');
 assert.equal(risk.source,'forecast');
 assert.match(risk.note,/not verified/i);
});
test('reports snow, not rain, when precipitation probability accompanies snow',()=>{
 const snow=whatIfWeather(tokyo,date,forecast([hour('13:00',75,{rain:90})]),now);
 assert.equal(snow.condition,'heavy-snow');
 assert.equal(snow.windows.length,1);
});
test('legacy daily forecasts never invent a time window or emergency',()=>{
 const evidence=whatIfWeather(tokyo,date,forecast(),now);
 assert.equal(evidence.risk,1);
 assert.equal(evidence.source,'forecast');
 assert.deepEqual(evidence.windows,[]);
 assert.match(evidence.note,/timing is not known/i);
});
test('reject mismatched zones, past days, stale snapshot and impossible readings',()=>{
 assert.equal(whatIfWeather(tokyo,date,forecast([], {timezone:'UTC'}),now).source,'unavailable');
 assert.equal(whatIfWeather(tokyo,'2026-12-19',forecast(),now).source,'unavailable');
 assert.equal(whatIfWeather(tokyo,date,forecast([], {current:{time:date+'T05:00',temperature:18}}),now).source,'unavailable');
 const broken=whatIfWeather(tokyo,date,forecast([hour('13:00',999,{rain:101,gust:Infinity,feelsLike:10000})],{days:[{date}]}),now);
 assert.equal(broken.source,'unavailable');
});
test('manual emergency scenarios remain explicitly hypothetical',()=>{
 for(const id of ['flood','wildfire','cyclone'] as const){
  const caseStudy=whatIfWeather(null,date,null,now,id);
  assert.equal(caseStudy.risk,3);
  assert.equal(caseStudy.source,'scenario');
  assert.match(caseStudy.note,/not an observed event or official warning/i);
  assert.equal(caseStudy.official.url,'https://severeweather.wmo.int/');
 }
 assert.equal(new Set(weatherScenarios.map(([id])=>id)).size,weatherScenarios.length);
});
test('provider hourly parser preserves DST duplicates and rejects unexpected units',()=>{
 const result=normalizeWeather({timezone:tokyo.zone,current:{time:date+'T12:00',temperature_2m:20},hourly:{
  time:[date+'T13:00',date+'T13:00','2026-02-31T24:00'],weather_code:[61,99,99],wind_gusts_10m:[90,95,120],apparent_temperature:[90,95,120],temperature_2m:[25,22,22],
 },hourly_units:{wind_gusts_10m:'mph',apparent_temperature:'°F',temperature_2m:'°C'}});
 assert.equal(result.hours?.length,2);
 assert.deepEqual(result.hours?.map(x=>[x.code,x.gust,x.feelsLike,x.temperature]),[[61,null,null,25],[99,null,null,22]]);
});

test('choosing a milder simulation cannot bypass an existing high-impact forecast',()=>{
 const evidence=whatIfWeather(tokyo,date,forecast([hour('13:00',99,{gust:95})]),now,'rain');
 assert.equal(evidence.source,'forecast');
 assert.equal(evidence.risk,3);
});

test('extreme apparent heat and cold, and a severe daily signal on a future day, require an official safety stop',()=>{
 for(const feelsLike of [46,-36]){
  const evidence=whatIfWeather(tokyo,date,forecast([hour('13:00',0,{feelsLike})]),now);
  assert.equal(evidence.risk,3);
  assert.equal(evidence.source,'forecast');
  assert.equal(evidence.condition,feelsLike>0?'heat':'cold');
 }
 const future='2026-12-21';
 const day=forecast([hour('13:00',0,{time:future+'T13:00',feelsLike:25})],{days:[{date:future,code:0,high:46,low:25}]});
 assert.equal(whatIfWeather(tokyo,future,day,now).risk,3);
});
