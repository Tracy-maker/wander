import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publicHolidays} from '../src/utils/publicHolidays.ts';
import {linkedLocalCalendar} from '../src/utils/regionalEventCalendars.ts';
import {planEventSources,validateEvents} from '../server/events/providers.mts';

const hanbao={country:'TW',name:'Hanbao, Changhua, Taiwan',zone:'Asia/Taipei'};
const taipei={country:'TW',name:'Taipei, Taiwan',zone:'Asia/Taipei'};
const unnamed={country:'TW',name:'',zone:''};
const forYear=(city:typeof hanbao,year:2026|2027)=>publicHolidays(city,year+'-01-01',year+'-12-31');

test('DGPA named holidays and compensatory dates both years apply by country, not city or timezone',()=>{
 for(const [year,total,observed,pid] of [[2026,22,6,12574],[2027,24,8,12983]] as const){
  const days=forYear(hanbao,year);
  assert.equal(days.length,total);
  assert.equal(days.filter(day=>day.kind==='observed').length,observed);
  assert.equal(days.filter(day=>day.kind==='public').length,16);
  assert.ok(days.every(day=>day.source.includes('pid='+pid)&&day.scope==='Taiwan'&&day.detail.includes('government-office')));
  assert.deepEqual(forYear(taipei,year),days);
  assert.deepEqual(forYear(unnamed,year),days);
  assert.ok(forYear({...hanbao,country:'JP'},year).every(day=>!day.source.includes('dgpa.gov.tw')));
 }
});

test('Hanbao December distinguishes Constitution Day from observed days and ordinary weekends',()=>{
 const dec=(year:2026|2027)=>publicHolidays(hanbao,year+'-12-01',year+'-12-31').map(({day,kind,name})=>[day,kind,name]);
 assert.deepEqual(dec(2026),[['2026-12-25','public','Constitution Day']]);
 assert.deepEqual(dec(2027),[
  ['2027-12-24','observed','Constitution Day (observed)'],
  ['2027-12-25','public','Constitution Day'],
  ['2027-12-31','observed','New Year’s Day 2028 (observed)'],
 ]);
 assert.deepEqual(publicHolidays(hanbao,'2028-01-01','2028-01-31'),[]);
});

test('Fangyuan and Changhua sources are location-labelled links, not event providers',()=>{
 const local=linkedLocalCalendar(hanbao);
 assert.equal(local?.label,'Fangyuan Township notices');
 assert.equal(linkedLocalCalendar({...hanbao,name:'漢寶村, 彰化縣'})?.url,local?.url);
 assert.equal(linkedLocalCalendar({...hanbao,name:'Fangyuan, Changhua'})?.url,local?.url);
 assert.equal(linkedLocalCalendar({...hanbao,name:'Changhua City'})?.label,'Changhua County tourism calendar');
 assert.notEqual(linkedLocalCalendar({...hanbao,country:'JP'})?.url,local?.url,'a same-name location never inherits the Taiwan link');
 assert.equal(linkedLocalCalendar({name:'Ishigaki',country:'JP'})?.url,'https://www.japan.travel/en/see-and-do/festivals-and-events/');
 assert.equal(linkedLocalCalendar(taipei)?.label,'Taipei Travel events');
 const sourcePlan=planEventSources(validateEvents({city:hanbao.name,country:hanbao.country,zone:hanbao.zone,lat:24,lng:120,from:'2026-12-15',to:'2026-12-31'}),{});
 assert.deepEqual(sourcePlan.map(row=>row.name),['Ticket Fairy']);
});
