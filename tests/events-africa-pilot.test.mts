import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizeComeAloneEvents,planEventSources,validateEvents} from '../server/events/providers.mts';

const now=Date.parse('2026-12-14T03:45:00Z');
const bounds={from:'2026-12-01',to:'2026-12-31'};
const cape=validateEvents({...bounds,city:'Kaapstad, South Africa',country:'ZA',zone:'Africa/Johannesburg',lat:-33.9249,lng:18.4241});
const cairo=validateEvents({...bounds,city:'القاهرة, Egypt',country:'EG',zone:'Africa/Cairo',lat:30.0444,lng:31.2357});
const lagos=validateEvents({...bounds,city:'Èkó, Nigeria',country:'NG',zone:'Africa/Lagos',lat:6.5244,lng:3.3792});
const nairobi=validateEvents({...bounds,city:'Nairobi City, Kenya',country:'KE',zone:'Africa/Nairobi',lat:-1.2921,lng:36.8219});
const enabled=(input:typeof cape)=>planEventSources(input,{}).map(s=>s.name);

test('keyless Africa pilot scopes routing to four city/country/zone/coordinate matches',()=>{
 for(const r of [cape,cairo,lagos,nairobi])assert.deepEqual(enabled(r),['Ticket Fairy','Come Alone / Meet & Mint']);
 for(const q of [{...cape,city:'Johannesburg',point:{lat:-26.2041,lng:28.0473}},
  {...cape,point:{lat:-26.2041,lng:28.0473}}, {...cairo,country:'KE'}, {...lagos,zone:'Africa/Nairobi'},
  {...nairobi,city:'Nairobi suburb elsewhere'},
  validateEvents({...bounds,city:'Lagos',country:'PT',zone:'Europe/Lisbon',lat:37.102,lng:-8.674}),
  validateEvents({...bounds,city:'Marrakech',country:'MA',zone:'Africa/Casablanca',lat:31.6295,lng:-7.9811})])
   assert.deepEqual(enabled(q),['Ticket Fairy']);
});

test('adopts only approved organiser dates without images, estimated ends or unsupported prices',()=>{
 const listing={id:'fixture',title:'Public fixture screening',venue:'Fixture venue',city_slug:'cape-town',country_code:'ZA',
  timezone:cape.zone,start:'2026-12-18T22:20:00Z',end:'2026-12-21T01:00:00Z',image:'not copied',description:'not copied',
  is_free:true,price:'ZAR 150',source_url:'https://thegalileo.co.za/movie/public-fixture/'};
 const data={meta:{slug:'cape-town',country_code:'ZA',timezone:cape.zone,generated_at:'2026-12-13T23:29:47+00:00'},events:[
  listing,{...listing,id:'wrong-city',city_slug:'johannesburg'},
  {...listing,id:'non-official',source_url:'https://example.com/movie/test/'},
  {...listing,id:'lookalike',source_url:'https://thegalileo.co.za.example.com/movie/test/'},
  {...listing,id:'wrong-page',source_url:'https://thegalileo.co.za/movie/'},
  {...listing,id:'port',source_url:'https://thegalileo.co.za:8443/movie/test/'},
  {...listing,id:'http',source_url:'http://thegalileo.co.za/movie/test/'},
  {...listing,id:'January',start:'2026-12-31T23:20:00Z'},
  {...listing,id:'past',start:'2026-12-13T20:00:00+02:00'},
 ]};
 const actual=normalizeComeAloneEvents(data,cape,now);
 assert.deepEqual(actual.map(e=>[e.id,e.start,e.end,e.cost,e.price,e.image]),[['comealone:fixture','2026-12-19','2026-12-19','unknown','',null]]);
 assert.equal(actual[0]?.source,'Come Alone / Meet & Mint');
 assert.equal(actual[0]?.url,listing.source_url);
 assert.doesNotMatch(JSON.stringify(actual),/not copied/);
 assert.deepEqual(normalizeComeAloneEvents(data,{...cape,from:'2026-12-18',to:'2026-12-18'},now),[]);
 assert.throws(()=>normalizeComeAloneEvents(data,cape,now+4*86400000),{status:503});
});
