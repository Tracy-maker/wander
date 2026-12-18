import assert from 'node:assert/strict';
import test from 'node:test';
import {createEventsService} from '../server/events/index.mts';
import {publicHolidays} from '../src/utils/publicHolidays.ts';

const checks=[
 ['AT','Graz','Europe/Vienna',47.07,15.44,'2027-10-26','Austrian National Day','public','www.edm.gv.at'],
 ['CZ','Brno','Europe/Prague',49.20,16.60,'2026-09-28','Czech Statehood Day','public','www.cnb.cz'],
 ['FJ','Nadi','Pacific/Fiji',-17.80,177.42,'2027-10-11','Fiji Day (observed)','observed','www.fiji.gov.fj'],
 ['GI','Gibraltar','Europe/Gibraltar',36.14,-5.35,'2027-06-14','King’s Birthday','public','gibraltarlaws.gov.gi'],
 ['IS','Akureyri','Atlantic/Reykjavik',65.68,-18.10,'2026-08-03','Commerce Day','public','cb.is'],
 ['SK','Košice','Europe/Bratislava',48.72,21.26,'2027-09-15','Our Lady of Sorrows Day','public','nbs.sk'],
 ['TO','Nukuʻalofa','Pacific/Tongatapu',-21.14,-175.20,'2026-06-08','Emancipation Day (observed)','observed','pmo.gov.to'],
 ['VU','Port Vila','Pacific/Efate',-17.74,168.32,'2026-12-25','Christmas Day','public','pmo.gov.vu'],
 ['VU','Port Vila','Pacific/Efate',-17.74,168.32,'2026-12-26','Family Day','public','pmo.gov.vu'],
 ['VU','Port Vila','Pacific/Efate',-17.74,168.32,'2027-03-26','Good Friday','public','pmo.gov.vu'],
 ['VU','Port Vila','Pacific/Efate',-17.74,168.32,'2027-12-26','Family Day','public','pmo.gov.vu'],
 ['ZW','Bulawayo','Africa/Harare',-20.15,28.59,'2026-08-11','Defence Forces Day','public','zimlii.org'],
] as const;

const agenda=createEventsService({plan:()=>[{name:'local-fixture',run:async()=>[]}]});
for(const [country,city,zone,lat,lng,day,name,kind,host] of checks){
 test(country+' reviewed national record reaches the shared Agenda service',async()=>{
  const response=await agenda({country,city,zone,lat:String(lat),lng:String(lng),from:day,to:day});
  const holidays=response.holidays.filter(h=>h.name===name);
  assert.equal(holidays.length,1);
  const verified=holidays[0];
  assert.equal(verified.day,day);
  assert.equal(verified.kind,kind);
  assert.equal(verified.scope,new Intl.DisplayNames(['en'],{type:'region'}).of(country));
  assert.equal(new URL(verified.source).hostname,host);
  assert.deepEqual(response.events,[]);
  assert.equal(publicHolidays({name:city,country:'AQ',zone},day,day).some(h=>h.name===name),false);
 });
}

test('provisional, disputed and national working days do not become public holidays',()=>{
 for(const [country,day] of [
  ['GI','2026-06-15'],['IS','2026-12-24'],['IS','2027-08-02'],
  ['SK','2026-05-08'],['SK','2026-09-15'],['SK','2027-11-17'],
  ['TO','2027-03-21'],['TO','2027-12-26'],['TO','2027-12-27'],['ZW','2027-08-10'],
 ]){
  assert.deepEqual(publicHolidays({name:'',country,zone:''},day,day),[],country+' '+day);
 }
 assert.deepEqual(publicHolidays({name:'',country:'TO',zone:''},'2027-03-26','2027-03-26').map(h=>h.name),['Good Friday']);
});

test('Vanuatu uses the complete 2026 national table without duplicating prior dates or inventing substitute days',()=>{
 const location={country:'VU',name:'Port Vila',zone:'Pacific/Efate'};
 const annual=publicHolidays(location,'2026-01-01','2026-12-31');
 assert.equal(annual.length,14);
 assert.equal(annual.filter(row=>row.name==='Independence Day').length,1);
 assert.equal(annual.some(row=>row.day==='2026-12-28'),false);
 assert.ok(annual.every(row=>row.source.includes('Public%20Holidays%202026.pdf')));
 assert.deepEqual(publicHolidays(location,'2027-07-30','2027-07-30').map(row=>row.name),['Independence Day']);
});

test('Vanuatu 2027 does not inherit 2026 Easter or infer a substitute December holiday',()=>{
 const city={country:'VU',name:'Port Vila',zone:'Pacific/Efate'};
 const source='https://pmo.gov.vu/images/Public_Holidays/2027%20Public%20Holidays.pdf';
 const annual=publicHolidays(city,'2027-01-01','2027-12-31');
 assert.equal(annual.length,14);
 assert.ok(annual.every(row=>row.source===source));
 assert.deepEqual(publicHolidays(city,'2027-04-03','2027-04-06'),[]);
 assert.deepEqual(publicHolidays(city,'2027-12-25','2027-12-28').map(row=>row.day),['2027-12-25','2027-12-26']);
});
