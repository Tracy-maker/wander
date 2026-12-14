import test from 'node:test';
import assert from 'node:assert/strict';
import {inTripForecastWindow,tripWeatherByDate,tripWeatherForDate} from '../src/utils/tripWeather.ts';
import {fillTripDraft,tripCandidates} from '../src/utils/pipFillTrip.ts';
import type {SavedItinerary} from '../src/utils/pipItinerary.ts';
import {buildStarterItinerary} from '../src/utils/pipItinerary.mjs';

const city={name:'Dalian',country:'CN',zone:'Asia/Shanghai',lat:38.92,lng:121.62};
const now=new Date('2026-12-14T11:05:00Z');
const forecast={timezone:city.zone,current:{time:'2026-12-14T19:00',temperature:12},days:[
 {date:'2026-12-14',code:61},{date:'2026-12-15',code:95},{date:'2026-12-16',code:2},{date:'2026-12-17',code:71},{date:'2026-12-22',code:95}
]};
test('fresh forecast uses only the destination local date and its seven-day window',()=>{
 assert.equal(tripWeatherForDate(city,'2026-12-14',forecast,now)?.label,'Rain or showers');
 assert.equal(tripWeatherForDate(city,'2026-12-15',forecast,now)?.level,'severe');
 assert.equal(tripWeatherForDate(city,'2026-12-16',forecast,now),undefined);
 assert.equal(tripWeatherForDate(city,'2026-12-17',forecast,now)?.label,'Snow');
 assert.equal(tripWeatherForDate(city,'2026-12-22',forecast,now),undefined);
 assert.equal(tripWeatherForDate(city,'2026-12-13',forecast,now),undefined);
 assert.equal(tripWeatherForDate(city,'2026-12-14',{...forecast,timezone:'Asia/Tokyo'},now),undefined);
 assert.equal(tripWeatherForDate(city,'2026-12-14',{...forecast,current:{time:'2026-12-13T19:00',temperature:12}},now),undefined);
 assert.equal(inTripForecastWindow(city,'2026-12-21','2026-12-22',now),false);
});

test('Pip leaves sightseeing open in rain and leaves all new stops open in severe weather',()=>{
 const plan:SavedItinerary={...buildStarterItinerary({destination:'Dalian, China',startDate:'2026-12-14',days:3,currency:'CNY',budget:100}),id:'sample'};
 const make=(id:string,name:string,kind:string,hours?:string)=>({id,name,kind,hours,latitude:city.lat,longitude:city.lng,source:'Test',rating:null});
 const candidates=tripCandidates(city,[],[make('museum','City Museum','museum')],[
  make('cafe','Indoor Coffee','cafe','24/7'),make('diner','City Diner','restaurant','24/7'),
  make('food','Lakeside Restaurant','restaurant','24/7'),make('truck','Market Food Truck','food truck','24/7'),make('unknown','Unverified hours','restaurant')
 ]);
 const weather=tripWeatherByDate(city,['2026-12-14','2026-12-15','2026-12-16'],forecast,now);
 const [rain,storm,clear]=fillTripDraft(plan,city,candidates,'balanced',true,0,'',true,undefined,weather);
 assert.deepEqual(rain.slots.map(s=>s.label),['Breakfast','Lunch','Dinner']);
 assert.ok(rain.slots.every(s=>!s.open&&s.activity.category==='Food'));
 assert.ok(rain.slots.every(s=>!/Food Truck|Unverified/.test(s.activity.title)));
 assert.deepEqual(storm.slots,[]);
 assert.ok(clear.slots.some(s=>s.activity.title==='City Museum'));
 assert.deepEqual(plan.days.map(d=>d.items),[[],[],[]]);
});
