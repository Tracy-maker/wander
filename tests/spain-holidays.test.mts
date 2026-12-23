import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicHolidays} from '../src/utils/publicHolidays.ts';
import {linkedLocalCalendar} from '../src/utils/regionalEventCalendars.ts';
import {spainBoeRows} from '../src/utils/holidays/spainBoeRows.ts';

const city=(name:string,country='ES',zone='Europe/Madrid')=>({name,country,zone,lat:39.79,lng:-4.17});
const year=(name:string,y:string)=>publicHolidays(city(name),y+'-01-01',y+'-12-31');
test('Polán shows national and Castilla-La Mancha labor holidays without inferring Madrid days',()=>{
 const polan=year('Polán, Castille-La Mancha, Spain','2026');
 assert.equal(polan.length,12);
 assert.ok(polan.some(d=>d.day==='2026-12-08'&&d.scope==='Spain'));
 assert.ok(polan.some(d=>d.day==='2026-12-25'&&d.source.includes('BOE-A-2025-21667')));
 assert.ok(polan.some(d=>d.day==='2026-06-04'&&d.scope==='Castilla-La Mancha, Spain'));
 assert.ok(!polan.some(d=>d.day==='2026-12-07'||d.day==='2026-05-15'));
 assert.ok(year('Another town, Castilla-La Mancha, Spain','2027').some(d=>d.day==='2027-05-31'));
 const ambiguous=year('Polán, Spain','2026');
 assert.ok(ambiguous.every(d=>d.scope==='Spain'));
 assert.ok(!publicHolidays(city('Polán, Castille-La Mancha, Spain','PT'),'2026-12-01','2026-12-31').some(d=>d.scope.endsWith('Spain')));
});
test('19 columns use independently published fixed/observed days in both years',()=>{
 for(const rows of Object.values(spainBoeRows)){
   for(const region of 'AN AR AS IB CN CB CM CL CT EX GA MD MC NC PV RI VC CE ML'.split(' ')){
    assert.equal(rows.filter(row=>row[2]==='*'||row[2].split(' ').includes(region)).length,region==='CN'?11:12);
   }
 }
 const madrid=year('Madrid, Community of Madrid, Spain','2027');
 assert.equal(madrid.filter(d=>d.day==='2027-08-16').length,1);
 assert.equal(madrid.find(d=>d.day==='2027-08-16')?.kind,'observed');
 assert.ok(madrid.some(d=>d.day==='2027-11-09'&&d.scope.startsWith('City of Madrid')));
 const aran=year('Vielha, Val d’Aran, Catalonia, Spain','2027');
 assert.ok(!aran.some(d=>d.day==='2027-03-29'));
 assert.ok(aran.some(d=>d.day==='2027-06-17'&&d.kind==='limited'));
 const canary=publicHolidays(city('Santa Cruz de Tenerife, Tenerife, Canary Islands, Spain','ES','Atlantic/Canary'),'2027-01-01','2027-12-31');
 assert.ok(canary.some(d=>d.day==='2027-02-02'&&d.kind==='limited'));
});
test('local official directories are not substituted with other cities',()=>{
 assert.equal(linkedLocalCalendar(city('Polán, Castille-La Mancha, Spain'))?.url,'https://aytopolan.es/ayuntamiento/agenda-municipal');
 assert.equal(linkedLocalCalendar(city('Toledo, Castille-La Mancha, Spain'))?.url,'https://www.toledo.es/agenda/');
});


test('Spain regional ISO subdivision works without a city alias; municipality holidays stay local',()=>{
 const regionCity={...city('Polán'),holidaySubdivision:'ES-CM'};
 assert.ok(publicHolidays(regionCity,'2027-01-01','2027-12-31').some(row=>row.day==='2027-05-31'&&row.scope==='Castilla-La Mancha, Spain'));
 const conflicting={...city('Madrid'),holidaySubdivision:'ES-CT'};
 assert.deepEqual(publicHolidays(conflicting,'2027-11-09','2027-11-09'),[]);
});
