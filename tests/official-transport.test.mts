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
  [{name:'Adelaide',country:'AU',point:[-34.93,138.60]},'www.adelaidemetro.com.au'],
  [{name:'Gungahlin',country:'AU',subdivision:'AU-ACT'},'www.transport.act.gov.au'],
  [{name:'Launceston',country:'AU',point:[-41.44,147.14]},'www.metrotas.com.au'],
  [{name:'Mparntwe',country:'AU',point:[-23.7,133.88]},'nt.gov.au'],
  [{name:'Ōtautahi',country:'NZ',point:[-43.53,172.63]},'go.metroinfo.co.nz'],
  [{name:'Te Whanganui-a-Tara',country:'NZ'},'www.metlink.org.nz'],
  [{name:'Wien',country:'AT',point:[48.20,16.37]},'www.wienerlinien.at'],
  [{name:'Ciudad de México',country:'MX'},'mexicocity.cdmx.gob.mx'],
  [{name:'Longyearbyen',country:'NO'},'entur.no'],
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
 assert.equal(officialTransport({name:'Vienna',country:'US',point:[38.9,-77.26]}),null);
 assert.equal(officialTransport({name:'Ushuaia',country:'AR'}),null);
 assert.equal(officialTransport({name:'Osaka',point:[43.06,141.35],country:'JP'})?.authority,'Japan National Tourism Organization');
});

test('Australia: all six priority metros resolve to operators and suburbs do not require matching city names',()=>{
 const samples:([TransportLocation,string])[]=[
  [{name:'Sydney',country:'AU',point:[-33.87,151.21]},'https://transportnsw.info/trip'],
  [{name:'Northbridge',country:'AU',point:[-31.95,115.86]},'https://www.transperth.wa.gov.au/Journey-Planner/JourneyPlanner'],
  [{name:'Palmerston',country:'AU',point:[-12.48,130.98]},'https://nt.gov.au/driving/public-transport-cycling/public-buses/online-journey-planner'],
  [{name:'Richmond',country:'AU',point:[-37.82,145.0]},'https://transport.vic.gov.au/journey'],
  [{name:'North Adelaide',country:'AU',point:[-34.90,138.60]},'https://www.adelaidemetro.com.au/plan-a-trip/plan-my-journey'],
  [{name:'South Brisbane',country:'AU',point:[-27.47,153.02]},'https://jp.translink.com.au/plan-your-journey/journey-planner'],
 ];
 for(const [location,href] of samples){const item=officialTransport(location);assert.ok(item);assert.equal(item.href,href);}
 assert.equal(officialTransport({name:'Remote NT',country:'AU',point:[-19.7,134.2]}),null);
 assert.equal(officialTransport({name:'Perth',country:'GB',point:[-31.95,115.86]}),null);
});
