import assert from 'node:assert/strict';
import {test} from 'node:test';
import {directAgenda,pipAgendaRequest} from '../src/utils/pipAgenda.ts';
import type {EventCity} from '../src/utils/eventCities.mjs';

const signal=()=>new AbortController().signal;
const cityLookup=async()=>[jakarta];
const now=new Date('2026-12-14T17:00:00.000Z'); // already Dec 15 in Jakarta
const jakarta={name:'Jakarta',country:'ID',zone:'Asia/Jakarta',lat:-6.175,lng:106.827} satisfies EventCity;
test('Pip lists public dated events without a model and links to that day',async()=>{
 const result=await directAgenda('Events in Jakarta tomorrow',{signal:signal(),now,lookup:cityLookup,listings:async(city,from,to)=>{
  assert.equal(city.country,'ID');assert.equal(from,'2026-12-16');assert.equal(from,to);
  return {events:[
   {id:'1',title:'Public City Festival',venue:'Town Hall',source:'City Tourism',url:'https://example.test/event',start:'2026-12-10',end:'2026-12-18'},
   {id:'2',title:'An event on another day',start:'2026-12-15',end:'2026-12-18',listedDates:['2026-12-15','2026-12-18']},
  ],coverage:'single-source',sources:['City Tourism']};
 }});
 assert.match(result!.text,/Jakarta, Indonesia · 2026-12-16[\s\S]*Public City Festival · Town Hall · City Tourism/);
 assert.match(result!.text,/Coverage is limited/);assert.doesNotMatch(result!.text,/another day/);
 const link=new URL(result!.to,'https://example.test');
 assert.equal(link.searchParams.get('date'),'2026-12-16');assert.equal(link.searchParams.get('destination'),'Jakarta, Indonesia');
});
test('strict date and active trip day are scoped without putting trip ID or raw question in the data request/link',async()=>{
 const result=await directAgenda('这一天有什么活动',{signal:signal(),trip:{city:jakarta,date:'2026-12-22'},listings:async(city,from)=>{
  assert.deepEqual(city,jakarta); assert.equal(from,'2026-12-22');return {events:[],partial:true};
 }});
 assert.match(result!.text,/没查到可核实的活动。 来源覆盖有限/);
 assert.match(result!.to,/date=2026-12-22/);
 assert.doesNotMatch(result!.to,/trip|question/i);
 const invalid=await directAgenda('Events in Jakarta on 2026-02-30',{signal:signal(),lookup:cityLookup,listings:()=>assert.fail('Never fetch with invalid date')});
 assert.match(invalid!.text,/isn’t valid/);
});
test('service failure, stale data and ambiguity remain different outcomes',async()=>{
 const outage=await directAgenda('Events in Jakarta today',{now,signal:signal(),lookup:cityLookup,listings:async()=>{throw Error('Network');}});
 assert.match(outage!.text,/couldn't check/);assert.doesNotMatch(outage!.text,/No verified listings/);
 const stale=await directAgenda('Events in Jakarta today',{now,signal:signal(),lookup:cityLookup,listings:async()=>({events:[],stale:true})});
 assert.match(stale!.text,/previously checked/);
 const ambiguous=await directAgenda('Events in Springfield',{signal:signal(),lookup:async()=>[
  {...jakarta,name:'Springfield, Region A',country:'US'},{...jakarta,name:'Springfield, Region B',country:'US'}],
  listings:()=>assert.fail('Never guess which Springfield')});
 assert.match(ambiguous!.text,/Which city and country/);
});
test('does not request device location, or intercept full plan creation',async()=>{
 assert.equal(pipAgendaRequest('Plan a trip to Jakarta'),null);
 assert.equal(pipAgendaRequest('What is on near me?'),null);
 let calls=0;
 const result=await directAgenda('Events today',{signal:signal(),selectedCity:'Current location',listings:async()=>{calls++;return {events:[]};}});
 assert.equal(calls,0);assert.match(result!.text,/Which city and date/);
 const aborted=new AbortController();aborted.abort();
 await assert.rejects(directAgenda('Events in Jakarta',{signal:aborted.signal,listings:()=>assert.fail('Aborted requests must not call Agenda')}),{name:'AbortError'});
});

test('Pip excludes unsourced, undated and unsafe listing leads and identifies timeout',async()=>{
 const result=await directAgenda('Events in Jakarta today',{now,signal:signal(),lookup:cityLookup,listings:async()=>({events:[
  {id:'lead',title:'Unverified festival',start:'2026-12-15',source:'Calendar',url:'https://example.test/lead',scheduleUnverified:true},
  {id:'no-url',title:'Invented event',start:'2026-12-15',source:'Calendar'},
  {id:'no-source',title:'Unattributed event',start:'2026-12-15',url:'https://example.test/lead'}
 ],sources:['Calendar'],partial:true,timedOut:true})});
 assert.match(result!.text,/No verified listings found/);assert.match(result!.text,/timed out/);
 assert.doesNotMatch(result!.text,/Unverified festival|Invented event|Unattributed event/);
 const failed=await directAgenda('Events in Jakarta today',{now,signal:signal(),lookup:cityLookup,listings:async()=>{throw Object.assign(Error('deadline'),{eventFailure:'timeout'});}});
 assert.match(failed!.text,/timed out/);assert.doesNotMatch(failed!.text,/No verified listings/);
});
