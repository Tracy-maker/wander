import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decisionRainForecast,savedDayDecisionInput,stopWeatherSetting} from '../src/utils/tripDecisionEvidence.ts';
import type {Expense} from '../src/utils/tripPlan.mjs';
import type {WeatherForecast} from '../src/utils/weatherData.mjs';

const city={name:'Tokyo',zone:'Asia/Tokyo',lat:35.68,lng:139.76,country:'JP'};
const now=new Date('2026-12-13T16:00:00Z'); // 01:00 on 14 Dec at the destination, still 13 Dec UTC.
const fresh:WeatherForecast={timezone:'Asia/Tokyo',current:{time:'2026-12-14T00:45',temperature:12},days:[
 {date:'2026-12-14',rain:73}, {date:'2026-12-15',rain:33},
]};
test('rain evidence uses the exact destination date, zone and a current snapshot',()=>{
 assert.equal(decisionRainForecast(city,'2026-12-14',fresh,now)?.probability,73);
 assert.equal(decisionRainForecast(city,'2026-12-15',fresh,now)?.probability,33);
 assert.equal(decisionRainForecast(city,'2026-12-13',fresh,now),undefined);
 assert.equal(decisionRainForecast(city,'2026-12-16',fresh,now),undefined);
 assert.equal(decisionRainForecast(city,'2026-12-14',{...fresh,timezone:'Australia/Melbourne'},now),undefined);
 assert.equal(decisionRainForecast(city,'2026-12-14',{...fresh,current:{...fresh.current!,time:'2026-12-13T16:30'}},now),undefined);
 assert.equal(decisionRainForecast(city,'2026-12-14',{...fresh,days:[{date:'2026-12-14',rain:101}]},now),undefined);
 assert.equal(decisionRainForecast(city,'2026-12-14',{...fresh,days:[{date:'2026-12-14',rain:10},{date:'2026-12-14',rain:73}]},now),undefined);
});
test('adapts the stored budget and linked receipts without guessing settings, currency or legacy zero',()=>{
 const plan={id:'one',currency:'AUD',budget:20.10};
 const day={id:'day',day:1,items:[{id:'stop',time:'Morning',title:'Outdoor attraction?',category:'Activity',estimate:null}]};
 const e:Expense={id:'expense',amount:1600,name:'Fixture',day:'2026-12-14',category:'Food',currency:'JPY',itineraryId:'one'};
 const input=savedDayDecisionInput(plan,day,e.day,city,[e,{...e,itineraryId:'two'},{...e,itineraryId:undefined}]);
 assert.deepEqual(input.budget,{currency:'AUD',minor:2010});
 assert.deepEqual(input.receipts,[{tripId:'one',currency:'JPY',minor:1600}]);
 assert.equal(input.stops[0].setting,'unknown');
 assert.equal(savedDayDecisionInput({...plan,budget:0},day,e.day,city,[]).budget,undefined);
 assert.equal(savedDayDecisionInput(plan,day,e.day,city,null).budget,undefined);
 assert.equal(stopWeatherSetting('Outdoors'),'outdoor');
 assert.equal(stopWeatherSetting('Gallery'),'indoor');
 assert.equal(stopWeatherSetting('Activity'),'unknown');
});
