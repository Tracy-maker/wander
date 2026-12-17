import assert from 'node:assert/strict';
import test from 'node:test';
import snapshot from '../server/events/data/madrid-municipal-events.json' with {type:'json'};
import {municipalEventBatch,municipalEventSourceName} from '../server/events/municipal-snapshots.mts';
import {linkedLocalCalendar} from '../src/utils/regionalEventCalendars.ts';
import {createEventsService} from '../server/events/index.mts';
import {planEventSources} from '../server/events/providers.mts';

const now=new Date('2026-12-17T09:00:00Z');
const range={point:{lat:40.4168,lng:-3.7038},city:'Madrid, Spain',country:'ES',zone:'Europe/Madrid',from:'2026-12-17',to:'2027-02-25'};
test('keyless city export adds real, exact-day geocoded Agenda records without asserting price',()=>{
 const result=municipalEventBatch(range,now);
 assert.equal(result.events.length,snapshot.events.length);
 assert.ok(result.events.length>=60);
 assert.ok(new Set(result.events.map(e=>e.start)).size>=25);
 assert.equal(new Set(result.events.map(e=>e.id)).size,result.events.length);
 assert.equal(result.limitedScope,true);
 for(const e of result.events){
  assert.match(e.url,/^https:\/\/www\.madrid\.es\/sites\/v\/index\.jsp\?/);
  assert.equal(e.start,e.end);
  assert.equal(e.cost,'unknown');
  assert.ok(e.venue&&e.latitude&&e.longitude);
  assert.match(e.caution,/Ayuntamiento de Madrid/);
 }
 assert.ok(result.events.some(e=>e.title==='La memoria es un caracol'&&e.start==='2026-12-17'));
});
test('municipal matching never leaks to nearby cities, namesakes or stale snapshot dates',()=>{
 for(const partial of [{city:'Málaga'},{country:'CO'},{zone:'UTC'},{point:{lat:42.4,lng:-3.7}},{from:'2027-02-24'}])
  assert.deepEqual(municipalEventBatch({...range,...partial},now).events,[]);
 assert.deepEqual(municipalEventBatch(range,new Date('2026-12-31T09:00:00Z')).events,[]);
});
test('Madrid visitor calendar takes precedence; Andalusia and Spain link fallbacks are not records',()=>{
 assert.equal(linkedLocalCalendar({name:'Madrid, Spain',country:'ES'})?.url,'https://www.madridcitytourism.com/agenda-de-eventos');
 assert.equal(linkedLocalCalendar({name:'Málaga, Spain',country:'ES'})?.url,'https://www.andalucia.org/eventos/');
 assert.equal(linkedLocalCalendar({name:'Santander, Spain',country:'ES'})?.url,'https://www.spain.info/en/calendar/');
 assert.notEqual(linkedLocalCalendar({name:'Málaga',country:'CO'})?.url,'https://www.andalucia.org/eventos/');
});
test('the normal registry and gateway can return municipal data without an upstream request',async t=>{
 t.mock.timers.enable({apis:['Date'],now});
 t.mock.method(globalThis,'fetch',async()=>{throw Error('Provider deliberately offline');});
 const plan=planEventSources(range,{});
 assert.ok(plan.some(j=>j.name===municipalEventSourceName));
 const result=await createEventsService({plan:()=>plan})({...range,...range.point});
 assert.ok(result.events.some(e=>e.source==='Madrid City Council (open-data snapshot)'));
 assert.deepEqual(result.sources,[municipalEventSourceName]);
 assert.ok(result.limitedScope&&result.partial);
 assert.equal(result.holidays.some(h=>h.name==='La memoria es un caracol'),false);
});
