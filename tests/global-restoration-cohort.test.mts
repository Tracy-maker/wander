import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {searchCities,searchPlaces} from '../src/utils/mapProviders.ts';
import {findClockCities} from '../src/utils/cityPreferences.ts';
import {searchEventCities} from '../src/utils/eventCities.ts';
import {globalClock} from '../src/utils/pipDirectTools.ts';
import {currencyForCountry} from '../src/utils/tripCurrency.ts';
import {normalizeRates,convertAmount} from '../src/utils/exchangeRates.ts';
import {normalizeWeather} from '../src/utils/weatherData.ts';
import {clock} from '../src/utils/worldTime.ts';
import {radiusCandidates,findNearbyFood} from '../server/discovery.mts';
import {createEventsService} from '../server/events/index.mts';

type City={city:string;country:string;zone:string;coords:[number,number];currency:string};
const cities=JSON.parse(readFileSync(new URL('./fixtures/restoration-city-cohort.json',import.meta.url),'utf8')) as City[];
const fixed=new Date('2026-12-24T10:00:00Z');
// Synthetic service contracts only: no listed venue, price, current forecast or FX rate is real.
// Every network request in this test is intercepted; unknown outbound requests fail.
for(const [index,r] of cities.entries())test(`global restoration synthetic city contract — ${r.city}, ${r.country}`,async t=>{
 const [lat,lng]=r.coords;
 const point={lat,lng};
 const country=new Intl.DisplayNames(['en'],{type:'region'}).of(r.country)!;
 const fixture={id:9000000+index,name:r.city,country,country_code:r.country,latitude:lat,longitude:lng,timezone:r.zone};
 const query=r.city+', '+r.country;
 let geocoding=0,overpass=0;
 const mock=t.mock.method(globalThis,'fetch',async (input:RequestInfo|URL)=>{
  const url=new URL(String(input));
  if(url.hostname==='geocoding-api.open-meteo.com'){
   geocoding++;
   assert.equal(url.searchParams.get('countryCode'),r.country);
   return Response.json({results:[fixture]});
  }
  if(url.hostname==='overpass.private.coffee'){
   overpass++;
   assert.match(url.searchParams.get('data')!,/tourism.*hotel/);
   return Response.json({elements:[{type:'node',id:index+1,lat,lon:lng,tags:{name:'Synthetic test lodging',tourism:'hotel'}}]});
  }
  assert.fail('Unexpected external request: '+url.hostname);
 });
 const [map,clockRows,eventRows]=await Promise.all([searchCities(query,new AbortController().signal),findClockCities(query),searchEventCities(query,undefined)]);
 assert.ok(map.some(x=>x.identity?.country===r.country&&x.identity.zone===r.zone&&x.identity.currency===r.currency),'Explore city identity');
 assert.ok(clockRows.some(x=>x.country===r.country&&x.zone===r.zone),'clock city identity');
 assert.ok(eventRows.some(x=>x.country===r.country&&x.zone===r.zone),'Agenda city identity');
 assert.equal(geocoding,1,'identical public lookups share one request');
 const time=await globalClock('What time is it in '+query+'?',{date:fixed});
 assert.equal(time?.mode,'tool','Pip uses deterministic time tool');
 assert.ok(time?.text.includes(r.city)||time?.text.includes(country),'Pip names intended city or country');
 assert.doesNotMatch(time?.text??'',/couldn.t verify|couldn.t reach|several places/i);
 assert.match(clock(fixed,r.zone).time,/^\d\d:\d\d:\d\d$/);
 assert.equal(currencyForCountry(r.country),r.currency);
 const rates={USD:1,[r.currency]:r.currency==='USD'?1:2,AUD:2,EUR:2};
 const quote=normalizeRates({result:'success',base_code:'USD',rates,time_last_update_unix:fixed.getTime()/1000},fixed.getTime());
 assert.equal(convertAmount(quote.rates,10,'USD',r.currency)?.total,r.currency==='USD'?10:20);
 const date='2026-12-24';
 const weather=normalizeWeather({timezone:r.zone,current:{time:date+'T12:00',temperature_2m:20},daily:{time:[date],temperature_2m_max:[22],temperature_2m_min:[15],precipitation_probability_max:[10]}});
 assert.equal(weather.timezone,r.zone);assert.equal(weather.days[0].date,date);
 const stays=await searchPlaces('hotels',point,new AbortController().signal);
 assert.equal(stays[0]?.name,'Synthetic test lodging');assert.equal(stays[0]?.rating,null);assert.equal(overpass,1);
 const attraction={id:'a',name:'Synthetic test attraction',latitude:lat,longitude:lng,source:'Synthetic fixture'};
 assert.equal(radiusCandidates([attraction,{...attraction,id:'far',latitude:lat+(lat>0?-4:4)}],point,10).length,1);
 const food={id:'b',name:'Synthetic test food',latitude:lat,longitude:lng,source:'Synthetic fixture',kind:'restaurant',rating:null};
 const foods=await findNearbyFood(point,'',{rapid:async()=>null,photon:async()=>[food],open:async()=>[]});
 assert.equal(foods.places[0]?.id,'b');
 const events=createEventsService({now:()=>fixed.getTime(),plan:()=>[{name:'synthetic fixture',run:async()=>[]}]});
 const calendar=await events({city:r.city,country:r.country,zone:r.zone,lat,lng,from:date,to:'2027-01-23'});
 assert.equal(calendar.coverage,'single-source');assert.deepEqual(calendar.events,[]);assert.ok(Array.isArray(calendar.holidays));
 assert.equal(mock.mock.callCount(),geocoding+overpass);
});
