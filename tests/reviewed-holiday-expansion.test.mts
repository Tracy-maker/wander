import assert from 'node:assert/strict';
import test from 'node:test';
import {publicHolidays} from '../src/utils/publicHolidays.ts';

const checks=[
 ['BM','Hamilton','2027-07-30','Mary Prince Day','www.gov.bm'],
 ['CK','Avarua','2026-07-03','Ra o te Ui Ariki Day','www.transport.gov.ck'],
 ['IM','Ramsey','2027-06-11','TT Bank Holiday','www.gov.im'],
 ['JE','Saint Helier','2027-05-09','Liberation Day','www.gov.je'],
 ['KY','George Town','2026-07-06','Constitution Day','gov.ky'],
 ['LU','Esch-sur-Alzette','2027-06-23','National Day','itm.public.lu'],
 ['MO','Taipa','2027-02-08','Lunar New Year, Day 3','www.gov.mo'],
 ['MT','Mellieħa','2026-06-07','Sette Giugno','www.gov.mt'],
 ['MU','Curepipe','2027-09-06','Ganesh Chaturthi','dha.govmu.org'],
] as const;
for(const [country,name,day,holiday,host] of checks)test(country+' '+day+' resolves reviewed national facts without region guessing',()=>{
 const city={name,country,zone:''};
 const match=publicHolidays(city,day,day).filter(row=>row.name===holiday);
 assert.equal(match.length,1);
 assert.equal(match[0].kind,country==='MU'?'observed':'public');
 assert.equal(new URL(match[0].source).hostname,host);
 assert.equal(publicHolidays({...city,country:'AQ'},day,day).some(row=>row.name===holiday),false);
});
test('country-year boundaries and local-only closures are not inferred',()=>{
 for(const [country,day] of [['JE','2027-05-10'],['IM','2027-06-05'],['KY','2026-12-06'],['MO','2027-02-09'],['MU','2027-03-10'],['CK','2027-07-02'],['MT','2027-06-07']]){
  assert.deepEqual(publicHolidays({name:'',country,zone:''},day,day),[],country+' '+day);
 }
 const mauritius={name:'Port Louis',country:'MU',zone:'Indian/Mauritius'};
 assert.equal(publicHolidays(mauritius,'2026-09-15','2026-09-15')[0]?.name,'Ganesh Chaturthi');
 assert.deepEqual(publicHolidays(mauritius,'2026-09-16','2026-09-16'),[]);
 const bermuda=publicHolidays({name:'Hamilton',country:'BM',zone:'Atlantic/Bermuda'},'2027-12-25','2027-12-28');
 assert.deepEqual(bermuda.map(row=>[row.day,row.kind]),[['2027-12-27','observed'],['2027-12-28','observed']]);
});
