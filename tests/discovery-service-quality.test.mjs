import test from 'node:test';
import assert from 'node:assert/strict';
import {discoveryProviderJson,normalizeJoino,rapidPlaces} from '../server/discovery.mjs';
test('a transient GET retries once, preserving bounded deadlines; 429, Retry-After and POST never retry',async()=>{
 for(const {status,method,headers,calls} of [{status:503,method:'GET',calls:2},{status:429,method:'GET',calls:1},{status:503,method:'GET',headers:{'Retry-After':'15'},calls:1},{status:503,method:'POST',calls:1}]){
  let count=0;
  const stub=async(_url,init)=>{assert.ok(init.signal instanceof AbortSignal);count++;return count===1?new Response(null,{status,headers}):Response.json({ok:true});};
  const request=discoveryProviderJson('https://example.invalid/feed',{method},stub);
  if(calls===2)assert.deepEqual(await request,{ok:true});else await assert.rejects(request,/Provider unavailable/);
  assert.equal(count,calls);
 }
});
test('explicit nonconsecutive Japanese listing dates are preserved and gaps do not become confirmed dates',()=>{
 const range={point:{lat:35.68,lng:139.77},city:'Tokyo',country:'JP',zone:'Asia/Tokyo',from:'2026-12-01',to:'2026-12-31'};
 const payload={events:[{id:'exam',title:'Exhibition',start_date:'2026-12-17',end_date:'2026-12-19',event_dates:['2026-12-17','2026-12-19','2026-12-19'],has_source_link:true,official_url:'https://example.com/event'}]};
 assert.deepEqual(normalizeJoino(payload,range)[0].listedDates,['2026-12-17','2026-12-19']);
 assert.deepEqual(normalizeJoino(payload,{...range,from:'2026-12-18',to:'2026-12-18'}),[]);
});

test('food around sparse areas uses local mapped places even when text search is empty',async()=>{
 const {findNearbyFood,nearbyFoodQuery}=await import('../server/discovery.mjs');
 const bali={lat:-8.327,lng:115.042};
 assert.match(nearbyFoodQuery(bali,''),/around:6000,-8\.327,115\.042/);
 assert.match(nearbyFoodQuery(bali,'coffee'),/amenity"="cafe/);
 assert.match(nearbyFoodQuery(bali,'japanese'),/cuisine"~"japanese\|sushi/);
 const place=(id,name,latitude,cuisine)=>({id,name,latitude,longitude:115.042,source:'OpenStreetMap',kind:'restaurant',cuisine});
 const result=await findNearbyFood(bali,'japanese',{
  rapid:async()=>null,photon:async()=>[],
  open:async()=>[place('a','Near Sushi',-8.299,[{name:'japanese'}]),place('b','Far Sushi',-8.190,[{name:'japanese'}]),place('c','Near Pizza',-8.30,[{name:'pizza'}])],
 });
 assert.deepEqual(result.places.map(x=>x.id),['a']);
});
test('food outage differs from a verified empty area and a quick result stops fallback work',async()=>{
 const {findNearbyFood}=await import('../server/discovery.mjs');
 const bali={lat:-8.327,lng:115.042},rapid=async()=>null;
 const fail=async()=>{throw Error('Provider timeout');};
 assert.deepEqual(await findNearbyFood(bali,'',{rapid,photon:fail,open:async()=>[]}),{places:[],source:'OpenStreetMap'});
 await assert.rejects(findNearbyFood(bali,'',{rapid,photon:async()=>[],open:fail,snapshot:()=>null}),e=>e.status===503);
 let slowSignal;
 const near={id:'local',name:'Cafe',latitude:-8.327,longitude:115.042,source:'OpenStreetMap',rating:null};
 const result=await findNearbyFood(bali,'',{rapid,photon:async()=>[near],open:signal=>{slowSignal=signal;return new Promise(()=>{});}});
 assert.equal(result.places[0].id,'local');
 assert.equal(slowSignal.aborted,true);
});
test('an OSM backup is strictly spatial, dated, and used only when live providers did not verify availability', async()=>{
 const {findNearbyFood}=await import('../server/discovery.mjs');
 const {openFoodSnapshot}=await import('../server/open-food-snapshot.mts');
 const origin={lat:-8.327,lng:115.042};
 const checkedAt='2026-12-15T00:00:00Z',now=Date.parse('2026-12-16T00:00:00Z');
 const sample=[{bounds:[-8.5,114.95,-8.23,115.28],checkedAt,sourceUrl:'https://example.net/source',
  places:[{id:'known',name:'Example cafe',latitude:origin.lat,longitude:origin.lng,kind:'cafe',rating:null}]}];
 const backup=()=>openFoodSnapshot(origin,'coffee',6,now,sample);
 assert.equal(backup().retrievedAt,checkedAt);
 assert.equal(openFoodSnapshot({lat:-8.62,lng:115.042},'coffee',6,now,sample),null);
 assert.equal(openFoodSnapshot(origin,'indian',6,now,sample),null);
 assert.equal(openFoodSnapshot(origin,'coffee',6,Date.parse('2026-12-30'),sample),null);
 const fail=async()=>{throw Error('Provider timeout');};
 const liveDown=await findNearbyFood(origin,'coffee',{rapid:async()=>null,photon:fail,open:fail,snapshot:backup});
 assert.equal(liveDown.stale,true);assert.equal(liveDown.places[0].id,'known');
 const empty=await findNearbyFood(origin,'coffee',{rapid:async()=>null,photon:fail,open:async()=>[],snapshot:backup});
 assert.deepEqual(empty.places,[]);
});

test('Travel Advisor returns before any request in every environment, even with a configured key', async()=>{
 const point={lat:-31.95,lng:115.86};
 for(const environment of ['production','preview','development',undefined]){
  const expiredSignal=AbortSignal.abort(Error('No outbound billing traffic allowed in this test'));
  assert.equal(await rapidPlaces(point,'restaurants','',expiredSignal,{VERCEL_ENV:environment,MAP_RAPIDAPI_KEY:'unused-sentinel'}),null);
  assert.equal(await rapidPlaces(point,'attractions','',expiredSignal,{VERCEL_ENV:environment,MAP_RAPIDAPI_KEY:'unused-sentinel'}),null);
 }
});

test('event leads never become eligible days in Agenda or Pip',async()=>{
 const {eventOccursOn}=await import('../src/utils/tripPlan.mjs');
 const range={point:{lat:35.68,lng:139.77},city:'Tokyo',country:'JP',zone:'Asia/Tokyo',from:'2026-12-20',to:'2026-12-31'};
 const listing={id:'x',title:'Festival',start_date:'2026-12-22',end_date:'2026-12-24',official_url:'https://example.com/fest',location_name:'Main hall'};
 const rows=normalizeJoino({events:[
  listing,
  {...listing,id:'sessions',event_dates:['2026-12-22','2026-12-24','2026-12-24']},
  {...listing,id:'missing-venue',location_name:'',event_dates:['2026-12-22']},
  {...listing,id:'out-of-city',latitude:36.56,longitude:136.66},
  {...listing,id:'bad-day',start_date:'2026-12-32'},
  {...listing,id:'offset',start_date:'2026-12-21T16:00:00Z',end_date:null},
  {...listing,id:'ambiguous',start_date:'2026-12-21T16:00:00',end_date:null},
  {...listing,id:'reversed',start_date:'2026-12-24',end_date:'2026-12-22'}
 ]},range);
 assert.deepEqual(rows.map(r=>r.id),['joino:x','joino:sessions','joino:missing-venue','joino:offset']);
 assert.deepEqual(rows.map(r=>eventOccursOn(r,'2026-12-22')),[false,true,false,true]);
 assert.equal(eventOccursOn(rows[1],'2026-12-23'),false);
 assert.equal(eventOccursOn(rows[1],'2026-12-24'),true);
 assert.equal(rows[3].start,'2026-12-22');
});

test('event overlap does not merge different explicitly listed sessions',async()=>{
 const {collectEvents}=await import('../server/discovery.mjs');
 const row={id:'a',title:'Lantern festival',venue:'Main hall',source:'Fixture',url:'https://example.com/event',start:'2026-12-22',end:'2026-12-24'};
 const rows=collectEvents([{...row,listedDates:['2026-12-22']},
  {...row,id:'b',listedDates:['2026-12-24']},
  {...row,id:'c',listedDates:['2026-12-24','2026-12-24']}]);
 assert.deepEqual(rows.events.map(r=>r.id),['a','b']);
});

test('Wikipedia discovery identifies a contactable application on geosearch and article requests',async t=>{
 const {discoverPlaces}=await import('../server/discovery.mjs');
 const wikiCalls=[];
 t.mock.method(globalThis,'fetch',async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input));
  if(url.hostname==='en.wikipedia.org'){
   const fields=url.searchParams;
   wikiCalls.push({generator:fields.get('generator'),titles:fields.get('titles'),agent:new Headers(init?.headers).get('User-Agent')});
   return Response.json({query:{pages:{}}});
  }
  // Every unrelated provider remains a synthetic empty response.
  return Response.json({elements:[],features:[],query:{pages:{}},entities:{}});
 });
 await discoverPlaces({lat:-37.81,lng:144.96,type:'attractions',city:'Melbourne',radius:15});
 const search=wikiCalls.filter(call=>call.generator==='geosearch');
 const articles=wikiCalls.filter(call=>call.titles);
 assert.ok(search.length>0);
 assert.ok(articles.length>0);
 for(const call of [...search,...articles])assert.match(call.agent||'',/WanderWhiz\/1\.0.*https:\/\/wander-liard\.vercel\.app/);
});
