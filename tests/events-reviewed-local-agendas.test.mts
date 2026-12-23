import test from 'node:test';
import assert from 'node:assert/strict';
import {EVENT_CITIES,normalizeEventCity} from '../src/utils/eventCities.mjs';
import {createEventsService} from '../server/events/index.mts';
import {planEventSources,validateEvents} from '../server/events/providers.mts';
import {localAgendaBatch,reviewedLocalAgendaName} from '../server/events/reviewed-local-agendas.mts';

const now=new Date('2026-12-16T12:00:00Z');
const target=(overrides={})=>({city:'Pacé, France',country:'FR',zone:'Europe/Paris',lat:48.148,lng:-1.774,from:'2026-12-17',to:'2026-12-20',...overrides});
test('official local snapshot supplies dated listings through the Agenda gateway without upstream requests',async t=>{
 t.mock.timers.enable({apis:['Date'],now});
 const discover=createEventsService({plan:range=>planEventSources(range,{}).filter(s=>s.name===reviewedLocalAgendaName)});
 for(const [q,expected,cost] of [
  [target(),'Un hiver à Pacé 2026','unknown'],
  [target({city:'Rennes',lat:48.1147,lng:-1.6794}),'Foire d’hiver – Fête foraine','paid'],
  [target({city:'Genève',country:'CH',zone:'Europe/Zurich',lat:46.2044,lng:6.1432,from:'2027-01-03',to:'2027-01-03'}),'Le verre, au-delà de la matière – visite commentée','free'],
  [target({city:'Lanester',lat:47.7649,lng:-3.3426,from:'2027-01-22',to:'2027-01-23'}),'Salon Info’Sup – Lanester','free'],
 ] as const){
  const result=await discover(q);
  assert.equal(result.sourceCounts[reviewedLocalAgendaName],1);
  assert.equal(result.limitedScope,true);
  assert.equal(result.events[0].title,expected);
  assert.equal(result.events[0].cost,cost);
  assert.match(result.events[0].caution,/Licence Ouverte 2\.0/);
 }
});
test('local agenda rows reject date gaps, mismatched geography and expired reviews',()=>{
 for(const q of [
  target({city:'Versailles'}),
  target({country:'IT'}),target({zone:'UTC'}),target({lat:48.86,lng:2.352}),
  target({from:'2026-12-28',to:'2026-12-29'}),
 ])assert.equal(localAgendaBatch(validateEvents(q),now).events.length,0);
 assert.equal(localAgendaBatch(validateEvents(target()),new Date('2027-01-24T12:00:00Z')).events.length,0);
});
test('local dates are gated in the actual source planner without removing general sources',t=>{
 t.mock.timers.enable({apis:['Date'],now});
 const names=planEventSources(validateEvents(target()),{}).map(x=>x.name);
 assert.ok(names.includes('Ticket Fairy'));
 assert.ok(names.includes(reviewedLocalAgendaName));
 for(const [name,country] of [['Pacé','FR'],['Rennes','FR'],['Lanester','FR'],['Geneva','CH']]){
  assert.equal(normalizeEventCity(EVENT_CITIES.find(city=>city.name===name))?.country,country);
 }
 assert.ok(!planEventSources(validateEvents(target({city:'Porto',country:'PT',zone:'Europe/Lisbon',lat:41.1579,lng:-8.6291})),{}).some(x=>x.name===reviewedLocalAgendaName));
 assert.deepEqual(planEventSources(validateEvents(target({from:'2027-02-01',to:'2027-02-05'})),{}).map(x=>x.name),['Ticket Fairy']);
});

test('six newly reviewed activity records reach the shared Agenda gateway in their actual city and local dates',async t=>{
 t.mock.timers.enable({apis:['Date'],now});
 const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('reviewed listings must never fetch at runtime');});
 const discover=createEventsService({plan:range=>planEventSources(range,{}).filter(s=>s.name===reviewedLocalAgendaName)});
 for(const [city,lat,lng,day,title,price] of [
  ['Bordeaux',44.8378,-0.5792,'2026-12-17','Bordeaux et la Nuit des Lumières',''],
  ['Roubaix',50.6927,3.1746,'2026-12-18','Exposition Hugo Laruelle - Anne Locmant',''],
  ['Orleans',47.9029,1.9093,'2027-01-12','Les donacies de la région Centre – Val de Loire',''],
  ['Paris',48.8566,2.3522,'2027-01-01','Récital d’orgue du Nouvel An',''],
  ['Chatellerault',46.817,0.546,'2027-01-05','Bülbül','5 EUR'],
  ['Genève',46.2044,6.1432,'2027-01-16','Suzane','52 CHF'],
 ] as const){
  const isGeneva=city==='Genève';
  const data=await discover(target({city,lat,lng,from:day,to:day,...(isGeneva?{country:'CH',zone:'Europe/Zurich'}:{})}));
  assert.equal(data.events.length,1);
  assert.equal(data.events[0].title,title);
  assert.equal(data.events[0].price,price);
  assert.equal(data.events[0].image,null);
  assert.equal(data.limitedScope,true);
 }
 assert.equal(fetch.mock.callCount(),0);
 for(const q of [
  target({city:'Roubaix',lat:50.6927,lng:3.1746,from:'2026-12-21',to:'2026-12-21'}),
  target({city:'Lille',lat:50.6927,lng:3.1746,from:'2026-12-18',to:'2026-12-18'}),
  target({city:'Roubaix',country:'BE',lat:50.6927,lng:3.1746,from:'2026-12-18',to:'2026-12-18'}),
  target({city:'Roubaix',lat:0,lng:0,from:'2026-12-18',to:'2026-12-18'}),
 ])assert.equal(localAgendaBatch(validateEvents(q),now).events.length,0);
 assert.equal(localAgendaBatch(validateEvents(target({city:'Roubaix',lat:50.6927,lng:3.1746,from:'2026-12-18',to:'2026-12-18'})),new Date('2026-12-19T12:00Z')).events.length,0);
});

test('Pip agenda can show the same reviewed activity using the shared gateway without an AI call',async t=>{
 t.mock.timers.enable({apis:['Date'],now});
 const {directAgenda}=await import('../src/utils/pipAgenda.ts');
 const discover=createEventsService({plan:range=>planEventSources(range,{}).filter(s=>s.name===reviewedLocalAgendaName)});
 const fetch=t.mock.method(globalThis,'fetch',async(input: string)=>{
  const parsed=new URL(input,'http://localhost');
  if(parsed.hostname==='geocoding-api.open-meteo.com'){
   assert.equal(parsed.searchParams.get('name'),'Roubaix');
   return Response.json({results:[{name:'Roubaix',country:'France',country_code:'FR',timezone:'Europe/Paris',latitude:50.6927,longitude:3.1746}]});
  }
  assert.equal(parsed.origin,'http://localhost','no other upstream requests');
  assert.equal(parsed.pathname,'/api/events');
  return Response.json(await discover(Object.fromEntries(parsed.searchParams)));
 });
 const response=await directAgenda('Events in Roubaix on 2026-12-18',{
  now,signal:new AbortController().signal,
 });
 assert.match(response?.text||'',/Roubaix, France · 2026-12-18[\s\S]*Exposition Hugo Laruelle - Anne Locmant/);
 assert.match(response?.text||'',/Coverage is limited/);
 assert.match(response?.to||'',/date=2026-12-18/);
 assert.equal(fetch.mock.callCount(),2);
});
