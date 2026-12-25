import test from 'node:test';
import assert from 'node:assert/strict';
import {freshWeatherClock,freshWeatherDay,normalizeWeather} from '../src/utils/weatherData.mjs';
import {fetchWeather} from '../src/utils/travelWeather.mjs';
import {runTravelAgent,makeTravelTools} from '../server/travel-agent.mjs';
const at=new Date('2026-12-25T03:00:00Z');
const city={lat:1.35,lng:103.82,label:'Singapore'};
const raw={timezone:'Asia/Singapore',current:{time:'2026-12-25T10:45',temperature_2m:30,weather_code:0},daily:{time:['2026-12-24','2026-12-25','2026-12-26','2027-01-04'],temperature_2m_max:[31,31,30,30],temperature_2m_min:[24,24,23,23]}};
const fresh=normalizeWeather(raw);
const stale=normalizeWeather({...raw,current:{...raw.current,time:'2026-12-20T12:00'}});
test('current/daily weather trust uses destination time, age, valid zone and exact forecast horizon',()=>{
 assert.equal(freshWeatherClock(fresh,at,'Asia/Singapore')?.localDate,'2026-12-25');
 assert.equal(freshWeatherDay(fresh,'2026-12-26',at)?.high,30);
 assert.equal(freshWeatherDay(fresh,'2026-12-24',at),undefined);
 assert.equal(freshWeatherDay(fresh,'2027-01-04',at),undefined);
 assert.equal(freshWeatherClock(stale,at),undefined);
 assert.equal(freshWeatherClock({...fresh,timezone:'Europe/Rome'},at,'Asia/Singapore'),undefined);
 assert.equal(freshWeatherClock({...fresh,current:{...fresh.current,time:undefined}},at),undefined);
 assert.equal(freshWeatherClock({...fresh,current:{...fresh.current,time:'2026-12-25T11:16'}},at),undefined);
 assert.equal(freshWeatherClock({...fresh,current:{...fresh.current,time:'2026-12-25T09:00'}},at)?.age,120*60_000);
 const acrossMidnight=new Date('2026-12-24T16:15:00Z');
 assert.equal(freshWeatherClock({...fresh,current:{...fresh.current,time:'2026-12-24T23:45'}},acrossMidnight)?.localDate,'2026-12-25');
});
test('Pip refuses stale current and tomorrow claims without model fallback',async()=>{
 for(const question of ['What is the weather right now?','Weather tomorrow?','现在天气怎么样']){
  const result=await runTravelAgent({question,location:city},{weather:async()=>stale,now:()=>at,complete:async()=>assert.fail('No fabricated model fallback')});
  assert.equal(result.unverified,true);assert.deepEqual(result.trace,[]);assert.doesNotMatch(result.answer,/30°C/);
 }
 const result=await runTravelAgent({question:'Weather tomorrow?',location:city},{weather:async()=>fresh,now:()=>at,complete:async()=>assert.fail('Not a model request')});
 assert.match(result.answer,/2026-12-26.*23°C–30°C/);
 const tools=makeTravelTools(city,{now:()=>at,weather:async()=>stale});
 await assert.rejects(tools.get_forecast(),/outdated/);await assert.rejects(tools.get_packing_tips(),/outdated/);
});
test('strict UI consumers reject stale responses and recover with fresh dated data',async t=>{
 t.mock.timers.enable({apis:['Date'],now:at});
 let calls=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(++calls===1?{...raw,current:{...raw.current,time:'2026-12-20T12:00'}}:raw));
 await assert.rejects(fetchWeather(city,undefined,{requireFresh:true,zone:'Asia/Singapore',publicCity:true}),/outdated/);
 const got=await fetchWeather(city,undefined,{requireFresh:true,zone:'Asia/Singapore',publicCity:true});
 assert.equal(got.current.temperature,30);assert.deepEqual(got.days.map(day=>day.date),['2026-12-25','2026-12-26']);
 const cached=await fetchWeather(city,undefined,{requireFresh:true,zone:'Asia/Singapore',publicCity:true});
 assert.deepEqual(cached.days,got.days);assert.equal(calls,2);
});
