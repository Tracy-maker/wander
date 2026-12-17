import { test } from 'node:test';
import assert from 'node:assert/strict';
import { officialTransport, type TransportLocation } from '../src/utils/officialTransport.ts';

test('a traveller page matches exact geography with city, region and national precedence',()=>{
 const cases:[TransportLocation,string][]=[
  [{name:'東京',point:[35.68,139.76],country:'JP',subdivision:'JP-13'},'www.gotokyo.org'],
  [{name:'大阪市',point:[34.69,135.50],country:'JP'},'kensaku.osakametro.co.jp'],
  [{name:'Wagga Wagga',country:'AU',subdivision:'AU-NSW'},'transportnsw.info'],
  [{name:'Horsham',country:'AU',subdivision:'AU-VIC'},'transport.vic.gov.au'],
  [{name:'Ishigaki',country:'JP'},'www.japan.travel'],
  [{name:'Perth',point:[-31.95,115.86]},'www.transperth.wa.gov.au'],
  [{name:'Tāmaki Makaurau, New Zealand',country:'NZ'},'at.govt.nz'],
  [{name:'Cape Town, South Africa',country:'ZA'},'www.myciti.org.za'],
  [{name:'Buenos Aires, Argentina',country:'AR'},'turismo.buenosaires.gob.ar'],
  [{name:'New York, United States',country:'US'},'www.mta.info'],
  [{name:'Helsingfors',country:'FI'},'www.hel.fi'],
 ];
 for(const [input,host] of cases){
  const page=officialTransport(input);
  assert.ok(page,input.name);
  const url=new URL(page.href);
  assert.equal(url.protocol,'https:');
  assert.equal(url.hostname,host);
  assert.doesNotMatch(url.href,/github|developer|gtfs|ckan|signup/i);
 }
});

test('a similar name, shared time zone or unknown geography cannot invent a local source',()=>{
 assert.equal(officialTransport({name:'Perth, Scotland',point:[56.39,-3.43],country:'GB'}),null);
 assert.equal(officialTransport({name:'Perth',point:[56.39,-3.43]}),null);
 assert.equal(officialTransport({name:'London, Canada',country:'CA'}),null);
 assert.equal(officialTransport({name:'New London',country:'US'}),null);
 assert.equal(officialTransport({name:'Ushuaia',country:'AR'}),null);
 assert.equal(officialTransport({name:'Osaka',point:[43.06,141.35],country:'JP'})?.authority,'Japan National Tourism Organization');
});
