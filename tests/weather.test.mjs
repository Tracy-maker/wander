import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeWeather,packingTips,describeWeather,travelAdvice} from '../src/utils/weatherData.mjs';
export const fixture={timezone:'Australia/Melbourne',current:{time:'2026-12-06T09:00',temperature_2m:8,apparent_temperature:6,relative_humidity_2m:80,weather_code:61,wind_speed_10m:40,is_day:1},daily:{time:['2026-12-06','2026-12-07'],temperature_2m_max:[14,21],temperature_2m_min:[7,10],precipitation_probability_max:[80,10],weather_code:[61,0],sunrise:['2026-12-06T05:50'],sunset:['2026-12-06T20:35']}};
test('current and destination-local daily forecast map correctly',()=>{const w=normalizeWeather(fixture);assert.equal(w.timezone,'Australia/Melbourne');assert.equal(w.current.temperature,8);assert.equal(w.days[0].rain,80);assert.equal(w.days[1].sunrise,null);});
test('incomplete forecasts rejected and missing fields not invented',()=>{assert.throws(()=>normalizeWeather({}));const w=normalizeWeather({...fixture,current:{temperature_2m:0}});assert.equal(w.current.temperature,0);assert.equal(w.current.humidity,null);});
test('packing suggestions use cold, rain and wind inputs',()=>{const t=packingTips(normalizeWeather(fixture));assert.equal(t.length,4);assert.match(t.join(' '),/warm layer.*umbrella.*outdoor/i);assert.equal(packingTips(null).length,1);});
test('weather codes and unavailable values are labelled',()=>{assert.equal(describeWeather(0).label,'Clear sky');assert.equal(describeWeather(95).label,'Thunderstorm');assert.equal(describeWeather(null).label,'Weather unavailable');});

test('detailed advice covers clothing, sun, rain and plans with daily range',()=>{const w=normalizeWeather({...fixture,daily:{...fixture.daily,uv_index_max:[7,2],temperature_2m_max:[22,21]}});const a=travelAdvice(w);assert.equal(a.length,4);assert.match(a[0].text,/warm layer.*15°C/);assert.match(a[1].text,/waterproof/);assert.match(a[2].text,/UV index 7.0.*sunscreen/);assert.match(a[3].text,/Strong winds/);});
