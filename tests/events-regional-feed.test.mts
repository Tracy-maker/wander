import assert from 'node:assert/strict';
import {test} from 'node:test';
import {collectEvents,eventProviderCapped,eventProviderUtcBounds,normalizeComeAloneEvents} from '../server/discovery.mjs';
import {countryForZone,EVENT_CITIES,normalizeEventCity,searchEventCities} from '../src/utils/eventCities.mjs';

const now=Date.parse('2026-12-14T01:00:00Z');
const sg={point:{lat:1.3521,lng:103.8198},city:'Singapore',country:'SG',zone:'Asia/Singapore',from:'2026-12-01',to:'2026-12-31'};
const kl={point:{lat:3.139,lng:101.6869},city:'Kuala Lumpur, Malaysia',country:'MY',zone:'Asia/Kuala_Lumpur',from:'2026-12-01',to:'2026-12-31'};
const listing={id:'example',title:'Public fixture event',venue:'Fixture Art Centre',city_slug:'singapore',country_code:'SG',
 timezone:sg.zone,category:'Culture',start:'2026-12-17T16:30:00Z',source_url:'https://example.com/official-event',
 is_free:false,price:'see official page',description:'not imported',cover_url:'https://example.com/not-used'};
const singapore=(events:unknown[])=>({meta:{slug:'singapore',country_code:'SG',timezone:sg.zone,generated_at:'2026-12-13T23:00:00Z'},events});

test('imports attributed Singapore facts on the venue date, not guessed dates, prices, or reused images',()=>{
 const result=normalizeComeAloneEvents(singapore([listing,{...listing,id:'free',is_free:true},{...listing,id:'paid',price:'from S$28'},
  {...listing,id:'not-current',start:'2026-12-12T12:00:00+08:00'},
  {...listing,id:'out-of-month',start:'2027-01-01T12:00:00+08:00'},
  {...listing,id:'missing-venue',venue:''},{...listing,id:'missing-offset',start:'2026-12-18T10:00:00'},
  {...listing,id:'wrong-country',country_code:'MY'},{...listing,id:'wrong-zone',timezone:'Europe/Rome'},
  {...listing,id:'unsafe-link',source_url:'javascript:alert(1)'}]),sg,now);
 assert.deepEqual(result.map(row=>[row.id,row.cost,row.price]),[
  ['comealone:example','unknown',''],['comealone:free','free',''],['comealone:paid','paid','from S$28'],
 ]);
 assert.ok(result.every(row=>row.start==='2026-12-18'&&row.start===row.end&&row.image===null&&
  row.source==='Come Alone / Meet & Mint'&&row.url==='https://example.com/official-event'));
 assert.doesNotMatch(JSON.stringify(result),/not imported|not-used/);
 assert.throws(()=>normalizeComeAloneEvents(singapore([listing]),sg,now+4*86400000),{status:503});
 assert.throws(()=>normalizeComeAloneEvents(singapore([listing]),kl,now),{status:503});
});

test('scopes the Kuala Lumpur feed to that city and calendar month without borrowing Singapore rows',()=>{
 const feed={meta:{slug:'kuala-lumpur',country_code:'MY',timezone:kl.zone,generated_at:'2026-12-13T23:00:00Z'},events:[
  {...listing,city_slug:'kuala-lumpur',country_code:'MY',timezone:kl.zone,start:'2027-02-13T20:00:00+08:00',price:'RM298'},listing,
 ]};
 assert.deepEqual(normalizeComeAloneEvents(feed,kl,now),[]);
 const feb={...kl,from:'2027-02-01',to:'2027-02-28'};
 assert.deepEqual(normalizeComeAloneEvents(feed,feb,now).map(row=>[row.start,row.price]),[['2027-02-13','RM298']]);
 assert.deepEqual(normalizeComeAloneEvents(feed,{...feb,city:'Kuching'},now),[]);
});

test('removes repeated city/admin labels but preserves distinct city, state and country names',async()=>{
 const klFields={name:'Kuala Lumpur',admin1:'kuala  lumpur',country:'Malaysia',country_code:'MY',timezone:kl.zone,latitude:kl.point.lat,longitude:kl.point.lng};
 assert.equal(normalizeEventCity({name:'Kuala Lumpur, Kuala Lumpur, Malaysia',lat:kl.point.lat,lng:kl.point.lng,zone:kl.zone})?.name,'Kuala Lumpur, Malaysia');
 const cities=await searchEventCities('Kuala Lumpur',undefined,async()=>Response.json({results:[klFields,{
  name:'Ipoh',admin1:'Perak',country:'Malaysia',country_code:'MY',timezone:kl.zone,latitude:4.594,longitude:101.09,
 }]}));
 assert.deepEqual(cities.map(city=>city.name),['Kuala Lumpur, Malaysia','Ipoh, Perak, Malaysia']);
});

test('deduplicates a matching local listing and Ticket Fairy by same title, venue and local date',()=>{
 const [local]=normalizeComeAloneEvents(singapore([listing]),sg,now);
 const ticket={...local,id:'tf:matched',source:'Ticket Fairy',url:'https://example.com/tickets'};
 assert.deepEqual(collectEvents([ticket,local]).events,[ticket]);
 assert.equal(collectEvents([ticket,{...local,start:'2026-12-19',end:'2026-12-19'}]).total,2);
});

test('providers that fill their page, or report more rows, are flagged as capped',()=>{
 assert.equal(eventProviderCapped(Array(30).fill({}),30),true);
 assert.equal(eventProviderCapped(Array(12).fill({}),50,24),true);
 assert.equal(eventProviderCapped(Array(12).fill({}),50,12),false);
 assert.equal(eventProviderCapped([],50,0),false);
});
test('UTC provider windows include both venue-local month edges without changing the selected dates',()=>{
 const range=eventProviderUtcBounds('2026-12-01','2026-12-31');
 assert.deepEqual(range,{startDateTime:'2026-11-30T00:00:00Z',endDateTime:'2027-01-01T23:59:59Z'});
 assert.ok(Date.parse(range.startDateTime)<=Date.parse('2026-12-01T00:00:00+13:45'));
 assert.ok(Date.parse(range.endDateTime)>=Date.parse('2026-12-31T23:59:59-10:00'));
});

test('built-in Delhi and Canadian cities keep their country, including time-zone aliases',async()=>{
 assert.equal(countryForZone('Asia/Calcutta'),'IN');
 assert.equal(countryForZone('America/Vancouver'),'CA');
 const delhi=await searchEventCities('Delhi',undefined,async()=>assert.fail('Delhi is in the starter catalogue'));
 const toronto=await searchEventCities('Toronto',undefined,async()=>assert.fail('Toronto is in the starter catalogue'));
 assert.equal(delhi[0]?.country,'IN');
 assert.equal(toronto[0]?.country,'CA');
 const india=await searchEventCities('India',undefined,async()=>assert.fail('India has built-in city choices'));
 assert.ok(india.length>=6&&india.every(x=>x.country==='IN'));
 assert.ok(EVENT_CITIES.every(city=>countryForZone(city.zone)));
});
