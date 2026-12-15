import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publicHolidays} from '../src/utils/publicHolidays.ts';

test('one approved national table covers both Tallinn and Tartu without a city feed',()=>{
 const inDecember=(name:string)=>publicHolidays({name,country:'EE',zone:'Europe/Tallinn'},'2026-12-01','2026-12-31');
 const tallinn=inDecember('Tallinn');
 assert.deepEqual(tallinn.map(r=>r.day),['2026-12-24','2026-12-25','2026-12-26']);
 assert.deepEqual(inDecember('Tartu'),tallinn);
 assert.ok(tallinn.every(r=>r.source.startsWith('https://www.eesti.ee/')&&r.scope==='Estonia'));
});

test('Ghana source retains actual observed dates; no country or year guess',()=>{
 const lookup=(name:string,country:string,start:string,end:string)=>publicHolidays({name,country,zone:'Africa/Accra'},start,end);
 const dec=(name:string)=>lookup(name,'GH','2026-12-01','2026-12-31');
 const gh=dec('Accra');
 assert.deepEqual(dec('Tamale'),gh);
 assert.deepEqual(gh.map(r=>[r.day,r.kind]),[['2026-12-04','public'],['2026-12-25','public'],['2026-12-28','observed']]);
 assert.deepEqual(lookup('Accra','GH','2027-12-01','2027-12-31'),[]);
 assert.deepEqual(lookup('Accra','','2026-12-01','2026-12-31'),[]);
});
