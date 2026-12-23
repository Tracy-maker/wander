import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchWeather} from '../src/utils/travelWeather.mjs';
const city={lat:41.9,lng:12.5};
const payload=()=>Response.json({timezone:'Europe/Rome',current:{temperature_2m:12},daily:{time:['2027-01-01']}});
function fixture(t){
 const requests=[];
 t.mock.method(globalThis,'fetch',(url,{signal})=>new Promise((resolve,reject)=>{
  requests.push({url:new URL(url),signal,resolve});
  signal?.addEventListener('abort',()=>reject(signal.reason),{once:true});
 }));
 return requests;
}
test('identical Weather requests share one transport and one caller can cancel independently',async t=>{
 const calls=fixture(t),a=new AbortController(),b=new AbortController();
 const first=fetchWeather(city,a.signal),second=fetchWeather(city,b.signal);
 await Promise.resolve();assert.equal(calls.length,1);
 a.abort('navigated');await assert.rejects(first,reason=>reason==='navigated');
 assert.equal(calls[0].signal.aborted,false);
 calls[0].resolve(payload());
 assert.equal((await second).current.temperature,12);
 const fresh=fetchWeather(city);await Promise.resolve();
 assert.equal(calls.length,2,'settled forecast is never reused');
 calls[1].resolve(payload());await fresh;
});
test('Weather isolates hourly and exact coordinate detail, aborts when all callers leave, and can retry',async t=>{
 const calls=fixture(t),a=new AbortController(),b=new AbortController();
 const ordinary=fetchWeather(city,a.signal),same=fetchWeather(city,b.signal);
 const hourly=fetchWeather(city,undefined,{hourly:true}),next=fetchWeather({...city,lng:12.51});
 await Promise.resolve();
 assert.equal(calls.length,3);
 assert.ok(calls[1].url.searchParams.has('hourly'));
 assert.equal(calls[2].url.searchParams.get('longitude'),'12.51');
 a.abort();b.abort();
 await Promise.all([assert.rejects(ordinary,{name:'AbortError'}),assert.rejects(same,{name:'AbortError'})]);
 assert.equal(calls[0].signal.aborted,true);
 assert.equal(calls[1].signal.aborted,false);
 calls[1].resolve(payload());calls[2].resolve(payload());await Promise.all([hourly,next]);
 const fresh=fetchWeather(city);await Promise.resolve();
 assert.equal(calls.length,4);calls[3].resolve(new Response('',{status:503}));
 await assert.rejects(fresh,/Weather service unavailable/);
 const retry=fetchWeather(city);await Promise.resolve();assert.equal(calls.length,5);
 calls[4].resolve(payload());await retry;
});
test('explicit public city shares a fresh forecast but private requests never read or populate the city cache',async t=>{
 const calls=fixture(t);
 const currentDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const freshPayload=()=>Response.json({timezone:'Europe/Rome',current:{time:currentDay+'T12:00',temperature_2m:12},daily:{time:[currentDay]}});
 const first=fetchWeather(city,undefined,{publicCity:true});
 await Promise.resolve();assert.equal(calls.length,1);calls[0].resolve(freshPayload());await first;
 const same=await fetchWeather(city,undefined,{publicCity:true});assert.equal(same.current.temperature,12);assert.equal(calls.length,1);
 const privateCall=fetchWeather(city);await Promise.resolve();assert.equal(calls.length,2);calls[1].resolve(freshPayload());await privateCall;
 const other=fetchWeather({...city,lng:12.6},undefined,{publicCity:true});
 await Promise.resolve();assert.equal(calls.length,3);calls[2].resolve(new Response('',{status:503}));await assert.rejects(other);
 const retry=fetchWeather({...city,lng:12.6},undefined,{publicCity:true});
 await Promise.resolve();assert.equal(calls.length,4);calls[3].resolve(freshPayload());await retry;
});
