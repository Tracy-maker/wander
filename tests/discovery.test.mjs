import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rankPlaces,distanceKm} from '../src/utils/discovery.mjs';
import {EVENT_CITIES,nearbyCity,cityNearPoint,addDays,localDate} from '../src/utils/eventCities.mjs';
import {normalizeJoino,normalizeTicketFairy,validateEvents,validatePlaces,foodQuery,normalizePhoton} from '../server/discovery.mjs';
import {areaFor} from '../src/utils/mapData.mjs';
const tokyo=EVENT_CITIES.find(c=>c.name==='Tokyo'),range={city:'Tokyo',country:'JP',point:tokyo,zone:tokyo.zone,from:'2026-12-20',to:'2027-01-05'};
test('default nearby city is geographically close, not a fixed Melbourne city',()=>{assert.equal(nearbyCity(tokyo).name,'Yokohama');assert.equal(cityNearPoint({lat:35.68,lng:139.65}).name,'Tokyo');assert.equal(nearbyCity(EVENT_CITIES.find(c=>c.name==='Berlin')).name,'Potsdam');assert.equal(nearbyCity(EVENT_CITIES.find(c=>c.name==='Rome')).name,'Tivoli');assert.equal(cityNearPoint({lat:0,lng:0}),null);assert.ok(distanceKm(tokyo,nearbyCity(tokyo))<30);assert.equal(addDays('2026-12-20',16),'2027-01-05');assert.equal(localDate('Asia/Tokyo',new Date('2026-12-05T16:00:00Z')),'2026-12-06');});
test('cuisine filtering and ranking use actual ratings, unrated remain last',()=>{const make=(name,rating,lat,review)=>({name,rating,latitude:lat,longitude:139.65,num_reviews:review,cuisine:[{name:name.includes('Pizza')?'Pizza':'Korean'}]});const rows=[make('Korean close',null,35.6762,0),make('Korean best',4.9,35.68,20),make('Korean reviewed',4.9,35.69,100),make('Pizza',5,35.68,10)];assert.deepEqual(rankPlaces(rows,tokyo,{cuisine:'korean'}).map(x=>x.name),['Korean reviewed','Korean best','Korean close']);assert.equal(rankPlaces(rows,tokyo,{cuisine:'korean',sort:'distance'})[0].name,'Korean close');assert.equal(rankPlaces(rows,tokyo,{rating:'4',cuisine:'korean'}).length,2);assert.match(foodQuery('restaurants',areaFor(tokyo),'korean'),/cuisine.*korean/);assert.throws(()=>validatePlaces({type:'restaurants',lat:35,lng:139,cuisine:'bad'}));});
test('Japan event adapter retains real date ranges and explicit admission state',()=>{const e={id:'1',title:'Japanese title',translations:{en:{title:'Festival',location_name:'Tokyo Park'}},start_date:'2026-12-01',end_date:'2026-12-31',official_url:'https://example.com/event',has_source_link:true,is_free:true};const a=normalizeJoino({events:[e,{...e,id:'2',is_free:false},{...e,id:'3',is_free:null},{...e,id:'4',end_date:'2026-12-19'},{...e,id:'5',event_dates:['2026-12-10']}]},range);assert.deepEqual(a.map(x=>x.cost),['free','paid','unknown']);assert.equal(a[0].title,'Festival');assert.match(a[0].caution,/Check exact/);});
test('event validation rejects bad range and wrong-city keyword hits are excluded',()=>{assert.throws(()=>validateEvents({...range,lat:35,lng:139,from:'2026-12-31',to:'2027-06-01'}));const e={url:'https://example.com/event',displayName:'New York theme',startDate:'2026-12-24T18:00:00+09:00',venue:{city:'Tokyo',country:'jp',latitude:35.68,longitude:139.65},startingPrice:{amount:'0',currency:'JPY'}};assert.equal(normalizeTicketFairy({data:{events:[e,{...e,venue:{city:'Rome',country:'it',latitude:41.9,longitude:12.5}}]}},range).length,1);assert.equal(normalizeTicketFairy({data:{events:[e]}},range)[0].cost,'free');});

test('global Photon fallback uses only real matching place records and does not invent ratings',()=>{const f=(name,lat,lng,key='amenity',value='restaurant')=>({properties:{name,osm_type:'N',osm_id:Math.round(lat*10000),osm_key:key,osm_value:value,street:'Fixture Street'},geometry:{type:'Point',coordinates:[lng,lat]}});const a=normalizePhoton({features:[f('Pizza Place',41.901,12.49),f('Pizza Park',41.902,12.49,'leisure','park'),f('Korean Place',41.903,12.49),f('Pizza Far',42.9,12.49)]},{lat:41.9028,lng:12.4964},'restaurants','pizza');assert.equal(a.length,1);assert.equal(a[0].name,'Pizza Place');assert.equal(a[0].rating,null);assert.match(a[0].source,/Photon/);});

test('each city draws at most ten unique real events then sorts by date without mutating the pool',async()=>{
 const {recommendEvents}=await import('../src/utils/eventCities.mjs');
 const pool=Array.from({length:24},(_,i)=>({id:String(i),title:'Fixture '+i,start:'2026-12-'+String(i+1).padStart(2,'0'),cost:i%2?'free':'paid'}));
 const a=recommendEvents(pool,'all',()=>0),b=recommendEvents(pool,'all',()=>0.99999);
 assert.equal(a.length,10);assert.equal(new Set(a.map(e=>e.id)).size,10);assert.notDeepEqual(a,b);assert.deepEqual(a.map(e=>e.start),a.map(e=>e.start).sort());assert.equal(pool[0].id,'0');assert.equal(recommendEvents(pool.slice(0,3)).length,3);assert.ok(recommendEvents(pool,'free').every(e=>e.cost==='free'));
});
test('global event adapter accepts Dalian records and excludes other cities and unverified dates',async()=>{
 const {normalizeGoogleEvents}=await import('../server/discovery.mjs');
 const r={city:'Dalian, Liaoning, China',country:'CN',from:'2026-12-06',to:'2027-01-05'};
 const e={title:'Fixture concert',date:{start_date:'Dec 20',when:'Dec 20, 2026'},address:['Fixture Hall','Dalian, Liaoning, China'],link:'https://example.com/concert',description:'A chamber music concert. More details here.'};
 const rows=normalizeGoogleEvents({events_results:[e,{...e,address:['Tokyo, Japan']},{...e,date:{start_date:'Dec 1'}}]},r);
 assert.equal(rows.length,1);assert.equal(rows[0].start,'2026-12-20');assert.equal(rows[0].description,'A chamber music concert.');
});

test('free-text worldwide search accepts countries and event keywords without geocoding',async()=>{
 const {validateGlobalEvents,normalizeWebEvents}=await import('../server/discovery.mjs');
 const r=validateGlobalEvents({query:'Iran art exhibitions',from:'2026-12-06',to:'2026-12-15'});
 assert.equal(r.query,'Iran art exhibitions');
 const e={title:'Fixture exhibition',location:'Tehran, Iran',start:'2026-12-10',end:'2026-12-11',category:'Art',description:'A fixture exhibition.',cost:'unknown',url:'https://example.com/art'};
 const data={output:[{type:'web_search_call',status:'completed',action:{sources:[{url:e.url}]}},{type:'message',content:[{type:'output_text',text:JSON.stringify({events:[e,{...e,title:'Unverified',url:'https://example.com/not-searched'},{...e,title:'Past',start:'2025-12-10',end:'2025-12-11'},e]})}]}]};
 const results=normalizeWebEvents(data,r);
 assert.equal(results.length,1);assert.equal(results[0].location,'Tehran, Iran');assert.equal(results[0].url,e.url);
 assert.throws(()=>normalizeWebEvents({output:[data.output[1]]},r),/search did not complete/);
 assert.throws(()=>validateGlobalEvents({query:'Iran',from:'2026-12-06',to:'2027-12-15'}));
});

test('nearby towns are resolved by real coordinates and distance rather than a city list',async()=>{const {normalizeNearbyCities}=await import('../server/discovery.mjs');const point={lat:38.91,lng:121.61};const rows=normalizeNearbyCities({elements:[{lat:38.81,lon:121.26,tags:{place:'town',name:'Lushun'}},{lat:39.63,lon:121.98,tags:{place:'city',name:'Wafangdian'}},{lat:38.91,lon:121.61,tags:{place:'city',name:'Dalian'}},{lat:30,lon:110,tags:{place:'city',name:'Far away'}}]},point,'Dalian');assert.deepEqual(rows.map(x=>x.name),['Lushun','Wafangdian']);assert.ok(rows[0].distance<rows[1].distance);});
