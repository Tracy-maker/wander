import assert from 'node:assert/strict';
import {test} from 'node:test';
import {searchNearbyAgendaEvents} from '../src/utils/agendaNearbyEvents.ts';
import type {EventCity,EventListing} from '../src/utils/eventCities.mjs';
const day='2026-12-27';
const polan={name:'Polán',country:'ES',zone:'Europe/Madrid',lat:39.788,lng:-4.168} satisfies EventCity;
const city=(name:string,lat:number,lng:number,country='ES'):EventCity=>({...polan,name,lat,lng,country});
const toledo=city('Toledo',39.863,-4.025), illescas=city('Illescas',40.124,-3.85);
const listing=(id:string,overrides:Partial<EventListing>={}):EventListing=>({id,title:'Fixture '+id,venue:'Named venue',start:day,source:'Test listings',
 latitude:39.861,longitude:-4.024,url:'https://example.test/'+id,...overrides});
test('nearby fallback checks at most two same-country towns in order, for a single day, and only displays dated venue-backed distinct events',async()=>{
 const calls:string[]=[];let active=0;
 const result=await searchNearbyAgendaEvents(polan,day,new AbortController().signal,{
  neighbors:async()=>[city('Outside Country',39.79,-4.031,'PT'),city('Far away',41,-4),city('Torrijos',39.981,-4.283),toledo,illescas],
  listings:async(c,from,to)=>{
   assert.equal(active++,0);
   calls.push(c.name);assert.equal(from,day);assert.equal(to,day);
   await new Promise(resolve=>setTimeout(resolve,5));active--;
   return {coverage:'single-source',events:[
    listing('good'),listing('bad-date',{start:'2026-12-26',end:'2026-12-29',listedDates:['2026-12-26','2026-12-29']}),
    listing('no-point',{latitude:undefined}),listing('no-source',{source:''}),listing('no-venue',{venue:''}),
    listing('too-far',{latitude:42}),listing('local',{latitude:polan.lat,longitude:polan.lng}),
    listing('duplicate-url',{url:'https://example.test/good'}),
   ]};
  }
 });
 assert.deepEqual(calls,['Toledo','Torrijos']);
 assert.deepEqual(result.checked,calls);
 assert.equal(result.limited,true);
 assert.deepEqual(result.rows.map(x=>[x.event.id,x.city.name]),[['good','Toledo']]);
 assert.ok(result.rows[0].km>8);
});
test('distinguishes complete-empty from unresolved towns, failed coverage and stale sources',async()=>{
 const neighbors=async()=>[toledo];
 const signal=new AbortController().signal;
 assert.deepEqual(await searchNearbyAgendaEvents(polan,day,signal,{neighbors,listings:async()=>({events:[]})}),{
  rows:[],checked:['Toledo'],limited:false,unavailable:false,noCandidates:false
 });
 assert.equal((await searchNearbyAgendaEvents(polan,day,signal,{neighbors,listings:async()=>({events:[listing('stale')],stale:true})})).unavailable,true);
 assert.equal((await searchNearbyAgendaEvents({...polan,lat:20.1,lng:-4},day,signal,{neighbors:async()=>[],listings:()=>assert.fail()})).noCandidates,true);
 const abort=new AbortController();
 await assert.rejects(searchNearbyAgendaEvents(polan,day,abort.signal,{neighbors,listings:async()=>{abort.abort();return {events:[]};}}),{name:'AbortError'});
});
