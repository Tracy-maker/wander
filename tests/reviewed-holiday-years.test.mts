import assert from 'node:assert/strict';
import test from 'node:test';
import {createEventsService} from '../server/events/index.mts';
import {publicHolidays} from '../src/utils/publicHolidays.ts';

const lookup=(country:string,name:string,zone:string,from:string,to=from)=>publicHolidays({country,name,zone},from,to);
const dateNames=(rows:ReturnType<typeof publicHolidays>)=>rows.map(({day,name,kind})=>[day,name,kind]);

test('official holidays cross calendar years without rolling the previous year forward',()=>{
 assert.deepEqual(dateNames(lookup('GB','London','Europe/London','2027-12-26','2028-01-05')),[
  ['2027-12-27','Christmas Day','observed'],
  ['2027-12-28','Boxing Day','observed'],
  ['2028-01-03','New Year’s Day','observed'],
 ]);
 assert.deepEqual(dateNames(lookup('GB','Edinburgh','Europe/London','2028-01-03','2028-01-04')),[
  ['2028-01-03','New Year’s Day','observed'],
  ['2028-01-04','2nd January','observed'],
 ]);
 assert.deepEqual(lookup('GB','Cardiff','Europe/London','2028-01-04'),[]);
 assert.deepEqual(lookup('GB','Unknown','Europe/London','2028-01-03'),[]);
 assert.deepEqual(dateNames(lookup('TW','Taipei','Asia/Taipei','2027-12-31','2028-01-01')),[
  ['2027-12-31','New Year’s Day 2028 (observed)','observed'],
 ]);
});

test('leap-day and Gregorian bounds work without normalizing invalid dates',()=>{
 assert.deepEqual(dateNames(lookup('AT','Graz','Europe/Vienna','2028-02-29','2028-04-16')),[
  ['2028-04-16','Easter Sunday','public'],
 ]);
 assert.deepEqual(lookup('AT','Graz','Europe/Vienna','2030-02-29','2030-04-22'),[]);
 assert.deepEqual(lookup('AT','Graz','Europe/Vienna','2030-04-22','2030-02-28').map(row=>row.day),[]);
 assert.deepEqual(lookup('AT','Graz','Europe/Vienna','2030-04-00','2030-04-22'),[]);
});

test('2030 approved dates are returned by the real Agenda gateway, kept on local civil dates',async()=>{
 const agenda=createEventsService({plan:()=>[{name:'local-fixture',run:async()=>[]}]});
 const payload=await agenda({country:'AT',city:'Graz',zone:'Europe/Vienna',lat:'47.07',lng:'15.44',from:'2030-03-31',to:'2030-04-22'});
 assert.deepEqual(dateNames(payload.holidays),[['2030-04-21','Easter Sunday','public'],['2030-04-22','Easter Monday','public']]);
 assert.deepEqual(dateNames(lookup('AT','Graz','Europe/Vienna','2030-03-31','2030-04-22')),dateNames(payload.holidays));
 assert.ok(payload.holidays.every(row=>row.source.startsWith('https://www.edm.gv.at/')));
});

test('2035 without jurisdiction-year evidence stays unknown, not 2027 statistics copied forward',()=>{
 for(const [country,name,zone] of [
  ['AT','Graz','Europe/Vienna'],['GB','London','Europe/London'],
  ['AU','Melbourne','Australia/Melbourne'],['ID','Jakarta','Asia/Jakarta'],
  ['BT','Thimphu','Asia/Thimphu'],['ES','Madrid','Europe/Madrid'],
  ['CN','Beijing','Asia/Shanghai'],['NZ','Auckland','Pacific/Auckland'],['TW','Taipei','Asia/Taipei'],
 ]){
  assert.deepEqual(lookup(country,name,zone,'2035-01-01','2035-12-31'),[],country);
 }
});
