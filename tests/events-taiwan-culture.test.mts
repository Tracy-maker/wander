import test from 'node:test';
import assert from 'node:assert/strict';
import {createEventsService} from '../server/events/index.mts';
import {planEventSources,validateEvents} from '../server/events/providers.mts';
import {taiwanCultureBatch,taiwanCultureName} from '../server/events/taiwan-culture.mts';
import {EVENT_CITIES,normalizeEventCity} from '../src/utils/eventCities.mjs';
import data from '../server/events/data/taiwan-culture-events.json' with {type:'json'};

const now=new Date('2026-12-18T06:00:00Z');
const inputs=[
 ['Kaohsiung','2026-12-18','泡泡糖女孩'],
 ['Taichung','2026-12-26','鄭晟河x金永所'],
 ['Taipei','2027-01-13','傳愛在康橋'],
] as const;

test('official dated Taiwanese sessions appear through the real offline planner',async t=>{
 t.mock.timers.enable({apis:['Date'],now});
 const discover=createEventsService({plan:range=>planEventSources(range,{}).filter(job=>job.name===taiwanCultureName)});
 for(const [city,day,title] of inputs){
  const place=normalizeEventCity(EVENT_CITIES.find(row=>row.name===city));
  assert.ok(place);
  assert.equal(place.country,'TW');
  const result=await discover({...place,city,from:day,to:day});
  const event=result.events.find(row=>row.title.includes(title));
  assert.ok(event,city+' has a source-verified card on '+day);
  assert.equal(event.start,day);assert.equal(event.end,day);assert.equal(event.cost,'unknown');
  assert.match(event.caution,/Open Government Data License 1\.0/);
  assert.equal(result.limitedScope,true);
 }
});

test('city aliases do not carry events to a different city, country or timezone',()=>{
 const row=data.events.find(event=>event.city==='Taipei');
 assert.ok(row);
 const q={point:{lat:row.lat,lng:row.lng},city:'台北市',country:'TW',zone:'Asia/Taipei',from:row.date,to:row.date};
 assert.ok(taiwanCultureBatch(q,now).events.length);
 for(const mismatch of [{country:'JP'},{city:'Kaohsiung'},{point:{lat:22.62,lng:120.30}},{zone:'UTC'}]){
  assert.equal(taiwanCultureBatch({...q,...mismatch},now).events.length,0);
 }
 assert.equal(taiwanCultureBatch(q,new Date('2027-02-18T00:00:00Z')).events.length,0);
 const wrong=validateEvents({...q,city:'Tokyo',country:'JP',zone:'Asia/Tokyo',lat:35.67,lng:139.76});
 assert.ok(!planEventSources(wrong,{}).some(job=>job.name===taiwanCultureName));
});

test('a single national refresh provides explicit local sessions beyond the original three cities',()=>{
 const selected=new Set(data.events.map(row=>row.city));
 assert.equal(selected.size,15);
 for(const city of ['New Taipei','Hsinchu','Taoyuan','Tainan','Pingtung County','Taitung County']){
  const row=data.events.find(r=>r.city===city);
  assert.ok(row,city);
  const q={city,point:{lat:row.lat,lng:row.lng},country:'TW',zone:'Asia/Taipei',from:row.date,to:row.date};
  const event=taiwanCultureBatch(q,now).events.find(e=>e.id==='taiwan-culture:'+row.id);
  assert.equal(event?.start,row.date);
  assert.match(event?.url??'',/^https:\/\//);
 }
});
