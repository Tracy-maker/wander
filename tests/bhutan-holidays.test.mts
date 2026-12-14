import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publicHolidays} from '../src/utils/publicHolidays.ts';

const rows=(name:string,from:string,to:string,country='BT',zone='Asia/Thimphu')=>publicHolidays({name,country,zone},from,to);
test('Bhutan official government dates are available nationally by country and year',()=>{
 for(const year of ['2026','2027']){
  const from=year+'-01-01',to=year+'-12-31';
  const national=rows('Paro, Bhutan',from,to);
  assert.equal(national.length,18);
  assert.deepEqual(rows('Punakha, Bhutan',from,to,'BT',''),national);
  assert.ok(national.every(h=>h.scope==='Bhutan'&&h.kind==='public'&&h.source.startsWith('https://www.moha.gov.bt/')));
  assert.ok(national.some(h=>h.day===year+'-12-17'&&h.name==='National Day'));
  assert.equal(rows('Thimphu',from,to,'IN').some(h=>h.scope==='Bhutan'),false);
 }
 assert.deepEqual(rows('Paro','2026-02-17','2026-02-20').map(h=>h.day),['2026-02-18','2026-02-19']);
 assert.deepEqual(rows('Paro','2027-02-06','2027-02-09').map(h=>h.day),['2027-02-07','2027-02-08']);
 assert.deepEqual(rows('Paro','2026-11-01','2026-11-01').map(h=>h.name),['Coronation of His Majesty the King','Descending Day of Lord Buddha']);
 assert.deepEqual(rows('Paro','2028-12-17','2028-12-17'),[]);
});
test('Thimphu-only dates do not spread to other Bhutanese places sharing the same timezone',()=>{
 const from='2026-09-16',to='2026-09-24';
 const thimphu=rows('Thimphu, Bhutan',from,to);
 assert.deepEqual(thimphu.filter(h=>h.kind==='limited').map(h=>h.day),['2026-09-17','2026-09-21','2026-09-22','2026-09-23']);
 assert.deepEqual(rows('An example locality, Thimphu Dzongkhag, Bhutan',from,to),thimphu);
 assert.deepEqual(rows('Paro, Paro District, Bhutan',from,to).map(h=>[h.day,h.name]),[['2026-09-23','Blessed Rainy Day']]);
 assert.deepEqual(rows('Paro','2027-10-05','2027-10-12').map(h=>[h.day,h.name]),[['2027-10-10','Dassain']]);
 assert.equal(rows('Thimphu','2027-10-10','2027-10-10').length,2);
 assert.equal(rows('Thimphu','2027-10-06','2027-10-06')[0]?.name,'Thimphu Lhamoi Drubchoe');
});
