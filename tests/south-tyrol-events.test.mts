import assert from 'node:assert/strict';
import {test} from 'node:test';
import {southTyrolEvents} from '../server/events/south-tyrol.mts';
import {planEventSources} from '../server/events/providers.mts';

const now=new Date('2026-12-18T11:00:00Z');
const city=(name:string,lat:number,lng:number,from:string,to=from)=>
 ({point:{lat,lng},city:name,country:'IT',zone:'Europe/Rome',from,to});
test('same official CC0 regional provider serves three municipalities without city-specific adapters',async()=>{
 for(const [range,expected] of [
  [city('Bolzano, Italy',46.4983,11.3548,'2026-12-31'),['BOclassic Südtirol']],
  [city('Meran',46.6701,11.1594,'2026-12-19'),['Ina Pross Band – Live at Piazza Terme']],
  [city('Brixen',46.716,11.658,'2026-12-19','2026-12-20'),['Silent Disco – Christmas Special','Christmas waffles for charity']],
 ] as const){
  assert.deepEqual(southTyrolEvents(range,now).events.map(e=>e.title),expected);
  assert.ok(planEventSources(range,{},now).some(p=>p.name.includes('South Tyrol')));
 }
});
test('wrong place, country, date and expired snapshot fail closed',()=>{
 const range=city('Bolzano',46.4983,11.3548,'2026-12-31');
 for(const q of [{...range,point:{lat:45.46,lng:9.19}},{...range,country:'AT'},
  {...range,zone:'Europe/Vienna'},{...range,from:'2026-12-30',to:'2026-12-30'}])
  assert.equal(southTyrolEvents(q,now).events.length,0);
 assert.equal(southTyrolEvents(range,new Date('2026-12-28T01:00:00Z')).events.length,0);
});
