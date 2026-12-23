import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeWeather,packingTips,describeWeather,travelAdvice} from '../src/utils/weatherData.mjs';
export const fixture={timezone:'Australia/Melbourne',current:{time:'2026-12-06T09:00',temperature_2m:8,apparent_temperature:6,relative_humidity_2m:80,weather_code:61,wind_speed_10m:40,is_day:1},daily:{time:['2026-12-06','2026-12-07'],temperature_2m_max:[14,21],temperature_2m_min:[7,10],precipitation_probability_max:[80,10],weather_code:[61,0],sunrise:['2026-12-06T05:50'],sunset:['2026-12-06T20:35']}};
test('current and destination-local daily forecast map correctly',()=>{const w=normalizeWeather(fixture);assert.equal(w.timezone,'Australia/Melbourne');assert.equal(w.current.temperature,8);assert.equal(w.days[0].rain,80);assert.equal(w.days[1].sunrise,null);});
test('incomplete forecasts rejected and missing fields not invented',()=>{assert.throws(()=>normalizeWeather({}));const w=normalizeWeather({...fixture,current:{temperature_2m:0}});assert.equal(w.current.temperature,0);assert.equal(w.current.humidity,null);});
test('packing suggestions use cold, rain and wind inputs',()=>{const t=packingTips(normalizeWeather(fixture));assert.equal(t.length,4);assert.match(t[0],/coat|jacket/i);assert.match(t[0],/windproof/i);assert.match(t[1],/waterproof.*umbrella/i);assert.match(t[2],/UV data is unavailable/i);assert.equal(packingTips(null).length,1);});
test('weather codes and unavailable values are labelled',()=>{assert.equal(describeWeather(0).label,'Clear sky');assert.equal(describeWeather(95).label,'Thunderstorm');assert.equal(describeWeather(null).label,'Weather unavailable');});

test('detailed advice covers clothing, sun, rain and plans with daily range',()=>{const w=normalizeWeather({...fixture,daily:{...fixture.daily,uv_index_max:[7,2],temperature_2m_max:[22,21]}});const a=travelAdvice(w);assert.equal(a.length,4);assert.match(a[0].text,/coat|jacket/i);assert.match(a[0].text,/7–22°C/);assert.match(a[1].text,/waterproof/);assert.match(a[2].text,/Forecast daily peak UV 7\.0.*High.*SPF 50\+/);assert.match(a[3].text,/Strong winds/);});

test('UV protection covers threshold categories and missing values',()=>{for(const [uv,label] of [[0,'Low'],[3,'Moderate'],[6,'High'],[8,'Very high'],[11,'Extreme']]){const a=travelAdvice({current:{temperature:20},days:[{uv}]});assert.ok(a[2].text.includes(label));assert.equal(a[2].text.includes('SPF 50+'),uv>=3);}});

test('different wording seeds vary weather advice without changing severe-weather guidance',()=>{
 const w=normalizeWeather({...fixture,current:{...fixture.current,weather_code:95},daily:{...fixture.daily,weather_code:[95,0],uv_index_max:[7,2]}});
 const variants=[0,1,2,3].map(seed=>travelAdvice(w,seed));assert.ok(new Set(variants.map(a=>a[0].text)).size>1);
 for(const a of variants){assert.match(a[1].text,/Thunderstorms.*official warnings/);assert.match(a[2].text,/High.*SPF 50\+/);assert.match(a[3].text,/severe weather warnings/);}
});
test('missing or malformed timezone and daylight are unknown rather than UTC or night',()=>{
 const w=normalizeWeather({timezone:'not-a-zone',current:{time:'2026-12-06T99:50',temperature_2m:12}});
 assert.equal(w.timezone,'');assert.equal(w.current.time,undefined);assert.equal(w.current.isDay,undefined);
 assert.equal(normalizeWeather({timezone:'Asia/Kathmandu',current:{temperature_2m:8,is_day:0}}).current.isDay,false);
});

test('malformed metrics and incompatible units cannot display impossible weather or trigger false risk advice',()=>{
 assert.throws(()=>normalizeWeather({...fixture,current_units:{temperature_2m:'°F'}}),/incomplete forecast/);
 const forecast=normalizeWeather({...fixture,current:{...fixture.current,relative_humidity_2m:130,wind_speed_10m:-3,weather_code:123},
  current_units:{apparent_temperature:'°F'},
  daily:{...fixture.daily,temperature_2m_max:[3,21],temperature_2m_min:[14,10],precipitation_probability_max:[-20,120],uv_index_max:[-4,0],sunrise:['bogus','2026-12-06T08:00'],sunset:['2026-12-07T18:00']},
  daily_units:{temperature_2m_max:'°C',temperature_2m_min:'°C'}});
 assert.deepEqual([forecast.current.feelsLike,forecast.current.humidity,forecast.current.wind,forecast.current.code],[null,null,null,null]);
 assert.deepEqual([forecast.days[0].high,forecast.days[0].low,forecast.days[0].rain,forecast.days[0].uv,forecast.days[0].sunrise,forecast.days[0].sunset],[null,null,null,null,null,null]);
 assert.equal(forecast.days[1].rain,null);assert.equal(forecast.days[1].uv,0);assert.equal(forecast.days[1].sunrise,null);
});
test('severe thunder remains visible even when current freezing precipitation is present',()=>{
 const weather=normalizeWeather({...fixture,current:{...fixture.current,weather_code:66},daily:{...fixture.daily,weather_code:[95,0]}});
 const advice=travelAdvice(weather);
 assert.match(advice[1].text,/Thunderstorms.*official warnings/);
 assert.match(advice[3].text,/severe weather warnings/);
});
