import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rankPlaces,distanceKm,ratingOptions,matchesCuisine,placePhotoCandidates,prioritizePlacePhotos,photoReadyPlaces,dedupeNearbyPlaces} from '../src/utils/discovery.mjs';
import {EVENT_CITIES,nearbyCity,cityNearPoint,addDays,localDate} from '../src/utils/eventCities.mjs';
import {discoverEvents,collectEvents,liveMusicVenuePhoto,normalizeLiveMusic,normalizeJoino,normalizeTicketFairy,normalizeHeadliner,validateEvents,validatePlaces,foodQuery,normalizePhoton,attractionRadiusQuery,radiusCandidates,radiusSamplePoints,combineRadiusResults} from '../server/discovery.mjs';
import {areaFor,normalizePlaces} from '../src/utils/mapData.mjs';
const tokyo=EVENT_CITIES.find(c=>c.name==='Tokyo'),range={city:'Tokyo',country:'JP',point:tokyo,zone:tokyo.zone,from:'2026-12-20',to:'2027-01-05'};
test('default nearby city is geographically close, not a fixed Melbourne city',()=>{assert.equal(nearbyCity(tokyo).name,'Yokohama');assert.equal(cityNearPoint({lat:35.68,lng:139.65}).name,'Tokyo');assert.equal(nearbyCity(EVENT_CITIES.find(c=>c.name==='Berlin')).name,'Potsdam');assert.equal(nearbyCity(EVENT_CITIES.find(c=>c.name==='Rome')).name,'Tivoli');assert.equal(cityNearPoint({lat:0,lng:0}),null);assert.ok(distanceKm(tokyo,nearbyCity(tokyo))<30);assert.equal(addDays('2026-12-20',16),'2027-01-05');assert.equal(localDate('Asia/Tokyo',new Date('2026-12-05T16:00:00Z')),'2026-12-06');});
test('cuisine filtering and ranking use actual ratings, unrated remain last',()=>{const make=(name,rating,lat,review)=>({name,rating,latitude:lat,longitude:139.65,num_reviews:review,cuisine:[{name:name.includes('Pizza')?'Pizza':'Korean'}]});const rows=[make('Korean close',null,35.6762,0),make('Korean best',4.9,35.68,20),make('Korean reviewed',4.9,35.69,100),make('Pizza',5,35.68,10)];assert.deepEqual(rankPlaces(rows,tokyo,{cuisine:'korean'}).map(x=>x.name),['Korean reviewed','Korean best','Korean close']);assert.equal(rankPlaces(rows,tokyo,{cuisine:'korean',sort:'distance'})[0].name,'Korean close');assert.equal(rankPlaces(rows,tokyo,{rating:'4',cuisine:'korean'}).length,2);assert.match(foodQuery('restaurants',areaFor(tokyo),'korean'),/cuisine.*korean/);assert.throws(()=>validatePlaces({type:'restaurants',lat:35,lng:139,cuisine:'bad'}));});
test('Japan event adapter retains real date ranges and explicit admission state',()=>{const e={id:'1',title:'Japanese title',translations:{en:{title:'Festival',location_name:'Tokyo Park'}},start_date:'2026-12-01',end_date:'2026-12-31',official_url:'https://example.com/event',has_source_link:true,is_free:true};const a=normalizeJoino({events:[e,{...e,id:'2',is_free:false},{...e,id:'3',is_free:null},{...e,id:'4',end_date:'2026-12-19'},{...e,id:'5',event_dates:['2026-12-10']}]},range);assert.deepEqual(a.map(x=>x.cost),['free','paid','unknown']);assert.equal(a[0].title,'Festival');assert.equal(a[0].scheduleUnverified,true);assert.match(a[0].caution,/could not be verified/);});
test('event validation rejects bad range and wrong-city keyword hits are excluded',()=>{assert.throws(()=>validateEvents({...range,lat:35,lng:139,from:'2026-12-31',to:'2027-06-01'}));const e={url:'https://example.com/event',displayName:'New York theme',startDate:'2026-12-24T18:00:00+09:00',venue:{city:'Tokyo',country:'jp',latitude:35.68,longitude:139.65},startingPrice:{amount:'0',currency:'JPY'}};assert.equal(normalizeTicketFairy({data:{events:[e,{...e,venue:{city:'Rome',country:'it',latitude:41.9,longitude:12.5}}]}},range).length,1);assert.equal(normalizeTicketFairy({data:{events:[e]}},range)[0].cost,'free');});

test('global Photon fallback uses only real matching place records and does not invent ratings',()=>{const f=(name,lat,lng,key='amenity',value='restaurant')=>({properties:{name,osm_type:'N',osm_id:Math.round(lat*10000),osm_key:key,osm_value:value,street:'Fixture Street'},geometry:{type:'Point',coordinates:[lng,lat]}});const a=normalizePhoton({features:[f('Pizza Place',41.901,12.49),f('Pizza Park',41.902,12.49,'leisure','park'),f('Korean Place',41.903,12.49),f('Pizza Far',42.9,12.49)]},{lat:41.9028,lng:12.4964},'restaurants','pizza');assert.equal(a.length,1);assert.equal(a[0].name,'Pizza Place');assert.equal(a[0].rating,null);assert.match(a[0].source,/Photon/);});

test('unrated sources cannot expose impossible rating filters',()=>{assert.deepEqual(ratingOptions([{rating:null},{rating:0},{rating:undefined}]),{hasRatings:false,thresholds:[]});assert.deepEqual(ratingOptions([{rating:4.2},{rating:null}]),{hasRatings:true,thresholds:[3,4]});assert.equal(normalizePlaces([{name:'No score',latitude:1,longitude:2,rating:'0'}])[0].rating,null);});
test('cuisine matching supports actual food tags, multilingual names, and cafe category',()=>{assert.ok(matchesCuisine({name:'小四川火锅'},'chinese'));assert.ok(matchesCuisine({name:'Sakura',cuisine:[{name:'udon'}]},'japanese'));assert.ok(matchesCuisine({name:'Little Corner',kind:'cafe'},'coffee'));assert.match(foodQuery('restaurants',areaFor(tokyo),'coffee'),/amenity.*cafe/);assert.doesNotMatch(foodQuery('restaurants',areaFor(tokyo),'coffee'),/\["cuisine"/);});

test('Photon candidates can be enriched before applying a cuisine filter',()=>{const point={lat:41.9028,lng:12.4964},data={features:[{properties:{name:'Little Lantern',osm_type:'N',osm_id:42,osm_key:'amenity',osm_value:'restaurant'},geometry:{type:'Point',coordinates:[12.49,41.901]}}]};assert.equal(normalizePhoton(data,point,'restaurants','japanese').length,0);const candidates=normalizePhoton(data,point,'restaurants','japanese',true);assert.equal(candidates.length,1);assert.ok(matchesCuisine({...candidates[0],cuisine:[{name:'japanese'}]},'japanese'));});

test('photo priority only rearranges matching recommendations and respects explicit sort and admission',()=>{const a={id:'a',admission:'free',photo:{images:{large:{url:'https://example.com/a.jpg'},medium:{url:'https://example.com/a-small.jpg'}}}},b={id:'b',admission:'free',guidePhoto:{url:'https://example.com/b.jpg',source:'https://example.com/photographer',author:'Fixture photographer',license:'CC BY 4.0'}},c={id:'c',admission:'paid',guidePhoto:{url:'https://example.com/c.jpg',source:'https://example.com/photographer',author:'Fixture photographer',license:'CC BY 4.0'}},d={id:'d',admission:'free'};assert.equal(placePhotoCandidates(a).length,2);assert.deepEqual(prioritizePlacePhotos([a,b,c,d],{sort:'recommended',failed:{a:['https://example.com/a.jpg','https://example.com/a-small.jpg']}}).map(p=>p.id),['b','c','a','d']);assert.deepEqual(prioritizePlacePhotos([a,b,c,d],{sort:'free',failed:{a:['https://example.com/a.jpg','https://example.com/a-small.jpg']}}).map(p=>p.id),['b','a','d','c']);assert.deepEqual(prioritizePlacePhotos([a,b],{sort:'distance',failed:{a:['https://example.com/a.jpg']}}),[a,b]);});

test('photo-only display excludes absent and failed images without replacing place identity',()=>{const rows=[{id:'missing'},{id:'broken',guidePhoto:{url:'https://example.com/b.jpg',source:'https://example.com/photographer',author:'Fixture photographer',license:'CC BY 4.0'}},{id:'valid',photo:{images:{large:{url:'https://example.com/v.jpg'},medium:{url:'https://example.com/v-small.jpg'}}}}];assert.deepEqual(photoReadyPlaces(rows,{broken:['https://example.com/b.jpg'],valid:['https://example.com/v.jpg']}).map(p=>p.id),['valid']);assert.equal(photoReadyPlaces(rows,{broken:['https://example.com/b.jpg'],valid:['https://example.com/v.jpg','https://example.com/v-small.jpg']}).length,0);});

test('nearby duplicate records merge without losing unrated or photo-free listings',()=>{const rows=[{id:'a',name:'Same Park',latitude:-37.81,longitude:144.96,rating:null},{id:'b',name:'Same Park',latitude:-37.8101,longitude:144.96,rating:null,guidePhoto:{url:'https://example.com/park.jpg',source:'https://example.com/photographer',author:'Fixture photographer',license:'CC BY 4.0'}},{id:'c',name:'Same Park',latitude:-37.82,longitude:144.96,rating:null},{id:'d',name:'No photo cafe',latitude:-37.81,longitude:144.961,rating:null}];const result=dedupeNearbyPlaces(rows);assert.equal(result.length,3);assert.ok(result[0].guidePhoto);assert.ok(result.some(p=>p.id==='d'));});

test('attraction search uses actual radius up to 50 km and excludes farther places',()=>{const center={lat:0,lng:0};const params={type:'attractions',lat:0,lng:0};assert.equal(validatePlaces({...params,radius:'50'}).radius,50);assert.throws(()=>validatePlaces({...params,radius:'51'}));assert.throws(()=>validatePlaces({...params,radius:'0'}));assert.match(attractionRadiusQuery(center,50),/around:50000,0,0/);assert.match(attractionRadiusQuery(center,2),/around:2000,0,0/);const rows=[{id:'near',name:'Near',latitude:.01,longitude:0},{id:'far',name:'Far',latitude:.35,longitude:0},{id:'outside',name:'Outside',latitude:.5,longitude:0}];assert.deepEqual(radiusCandidates(rows,center,50).map(p=>p.id),['near','far']);assert.deepEqual(radiusCandidates(rows,center,2).map(p=>p.id),['near']);});

test('wide-radius fallback samples distant regions rather than only the selected city center',()=>{const center={lat:-37.8136,lng:144.9631},points=radiusSamplePoints(center,50);assert.equal(points.length,5);assert.deepEqual(points[0],center);for(const p of points.slice(1)){const distance=distanceKm(center,p);assert.ok(distance>35&&distance<37);assert.ok(Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180);}});

test('expanding radius preserves nearby places even when wide provider returns sparse data',()=>{const center={lat:0,lng:0},near=Array.from({length:24},(_,i)=>({id:'near'+i,name:'Near '+i,latitude:i*.001,longitude:0,rating:null})),far=[{id:'distant',name:'Distant museum',latitude:.34,longitude:0},{id:'outside',name:'Outside',latitude:.55,longitude:0}];assert.equal(combineRadiusResults(near,[],center,20).length,24);const result=combineRadiusResults(near,far,center,50);assert.equal(result.length,25);assert.ok(result.some(p=>p.id==='distant'));assert.ok(!result.some(p=>p.id==='outside'));});

test('restaurant photo mapping accepts actual provider URLs, not missing fields or insecure URLs',()=>{
 const a={photo:{images:{large:{url:'https://example.com/large.jpg'},medium:'https://example.com/medium.jpg'}},photoUrl:'https://example.com/direct.jpg',photos:[{url:'https://example.com/gallery.jpg'},{url:'http://example.com/insecure.jpg'},'https://example.com/large.jpg']};
 assert.deepEqual(placePhotoCandidates(a).map(x=>x.url),['https://example.com/large.jpg','https://example.com/medium.jpg','https://example.com/direct.jpg','https://example.com/gallery.jpg']);
 assert.deepEqual(placePhotoCandidates({name:'Photo-free real restaurant'}),[]);
 assert.deepEqual(placePhotoCandidates({photo:{url:'https://example.com/same-restaurant.jpg'}}).map(x=>x.url),['https://example.com/same-restaurant.jpg']);
});

test('Melbourne live music fallback preserves real listings and excludes cancelled, distant and out-of-range gigs',()=>{const range={city:'Melbourne',country:'AU',point:{lat:-37.8136,lng:144.9631},zone:'Australia/Melbourne',from:'2026-12-08',to:'2026-12-14'};const gig={id:'1',name:'Live jazz',date:'2026-12-10',status:'confirmed',short_url:'https://lml.live/g/test',venue:{name:'Local venue',latitude:-37.81,longitude:144.96},prices:[{amount:'$0.00'}]};const rows=normalizeLiveMusic([gig,{...gig,id:'2',prices:[{amount:'$15.00'}]},{...gig,id:'3',status:'cancelled'},{...gig,id:'4',date:'2026-12-20'},{...gig,id:'5',venue:{latitude:35.68,longitude:139.65}},{...gig,id:'6',prices:[]}],range);assert.deepEqual(rows.map(x=>x.cost),['free','paid','unknown']);assert.equal(rows[1].price,'AUD 15.00');assert.equal(rows[0].source,'Live Music Locator');});

test('verified venue photos require both matching names and nearby coordinates',()=>{const p=liveMusicVenuePhoto('Corner Hotel',{lat:-37.8249,lng:144.9924});assert.ok(p?.url&&p.source&&p.author&&p.license);assert.equal(liveMusicVenuePhoto('Corner Hotel',{lat:35.68,lng:139.65}),null);assert.equal(liveMusicVenuePhoto('Unrelated venue',{lat:-37.8249,lng:144.9924}),null);});

test('event aggregation retains later dates after a busy first day and removes duplicates',()=>{
 const rows=Array.from({length:45},(_,i)=>({id:'a'+i,title:'Gig '+i,url:'https://example.com/a'+i,start:'2026-12-09',source:'Live Music Locator'}));
 const later={id:'b',title:'Christmas market',url:'https://example.com/b',start:'2026-12-25',source:'Fixture'};
 const r=collectEvents([...rows,later,rows[0]]);
 assert.equal(r.total,46);assert.equal(r.events.length,46);assert.equal(r.events.at(-1).id,'b');assert.equal(r.truncated,false);
 const bounded=collectEvents([...rows,later],30);assert.equal(bounded.events.length,30);assert.equal(bounded.total,46);assert.equal(bounded.truncated,true);assert.ok(bounded.events.some(e=>e.id==='b'));
});

test('event dedup retains different listings that share a title or venue website',()=>{
 const event={id:'a',title:'Open Mic',start:'2026-12-12',venue:'North Hall',url:'https://example.com/calendar'};
 const differentVenue={...event,id:'b',venue:'South Hall'};
 const differentShow={...event,id:'c',title:'Jazz Night'};
 const duplicate={...event,id:'d',title:'  OPEN  MIC  ',venue:'north hall ',url:'https://example.org/show'};
 assert.deepEqual(collectEvents([event,differentVenue,differentShow,duplicate]).events.map(e=>e.id).sort(),['a','b','c']);
});

test('event quality collapses matching venue and tracking-link duplicates without hiding the next date',()=>{
 const event={id:'lml:1',title:'Evening Jazz',start:'2026-12-12',venue:'River Room · 12 River Street',url:'https://example.com/ticket?id=11&utm_source=lml'};
 const otherFeed={...event,id:'headliner:1',venue:'River Room',url:'https://other.example/calendar'};
 const sparseFeed={...event,id:'other:1',venue:'',url:'https://example.com/ticket?fbclid=test&id=11#map'};
 const differentTicket={...event,id:'other:2',venue:'',url:'https://example.com/ticket?id=12'};
 const nextDate={...event,id:'lml:2',start:'2026-12-13'};
 assert.deepEqual(collectEvents([event,otherFeed,sparseFeed,differentTicket,nextDate]).events.map(e=>e.id),['lml:1','other:2','lml:2']);
});

test('event venue pins are retained only when actually supplied and valid for this search',()=>{
 const start='2026-12-24', listing={url:'https://example.com/event',displayName:'Sample event',startDate:start};
 const result=normalizeTicketFairy({data:{events:[
  {...listing,venue:{city:'Tokyo',country:'JP',latitude:'35.682',longitude:'139.755',address:'Example street'}},
  {...listing,url:'https://example.com/no-pin',venue:{city:'Tokyo',country:'JP',latitude:null,longitude:'abc'}},
  {...listing,venue:{city:'Tokyo',country:'JP',latitude:41.9,longitude:12.5}},
  {...listing,venue:{city:'Tokyo',country:'IT',latitude:35.682,longitude:139.755}},
  {...listing,endDate:'2026-12-22',venue:{city:'Tokyo',country:'JP'}},
  null,
 ]}},range);
 assert.equal(result.length,2);
 assert.deepEqual([result[0].latitude,result[0].longitude,result[0].address],[35.682,139.755,'Example street']);
 assert.equal(result[1].latitude,undefined);
 assert.equal(result[1].longitude,undefined);
 const headliner=normalizeHeadliner({events:[{id:1,title:'Sample concert',starts_on:start,status:'scheduled',url:'https://example.com/another',venue:{name:'Example hall',lat:35.68,lng:139.65,address:'Venue street'}}]},range);
 assert.deepEqual([headliner[0].latitude,headliner[0].longitude,headliner[0].address],[35.68,139.65,'Venue street']);
});


test('Rome empty upstream response is successful but explicitly single-source',async t=>{
 const key=process.env.TICKETMASTER_API_KEY;
 delete process.env.TICKETMASTER_API_KEY;
 t.after(()=>{if(key!==undefined)process.env.TICKETMASTER_API_KEY=key;});
 const requests=[];
 t.mock.method(globalThis,'fetch',async input=>{
  const url=new URL(input);
  requests.push(url);
  return Response.json({data:{events:[],pagination:{}}});
 });
 const result=await discoverEvents({city:'Rome',country:'IT',zone:'Europe/Rome',lat:41.9028,lng:12.4964,from:'2026-12-13',to:'2026-12-15'});
 assert.equal(requests.length,1);
 assert.equal(requests[0].hostname,'www.ticketfairy.com');
 assert.equal(requests[0].searchParams.get('country'),'IT');
 assert.deepEqual(result.sources,['Ticket Fairy']);
 assert.deepEqual(result.events,[]);
 assert.equal(result.partial,false);
 assert.equal(result.coverage,'single-source');
});

test('a reusable guide photo is preferred and retains credit even when a provider repeats its URL',()=>{
 const url='https://example.com/commons-photo.jpg', provider='https://example.com/partner-photo.jpg';
 const guidePhoto={url,source:'https://example.com/photo-credits',author:'Fixture artist',license:'CC BY-SA 4.0'};
 const place={photo:provider,image:url,guidePhoto};
 assert.deepEqual(placePhotoCandidates(place),[{url,credit:guidePhoto},{url:provider,credit:null}]);
 const restricted={...place,guidePhoto:{...guidePhoto,license:'CC BY-NC 4.0'}};
 assert.equal(placePhotoCandidates(restricted)[0].url,provider,'restricted metadata does not confer priority');
 assert.deepEqual(placePhotoCandidates({guidePhoto:{...guidePhoto,license:'All rights reserved'}}),[]);
 assert.deepEqual(placePhotoCandidates({guidePhoto:{url}}),[]);
 assert.deepEqual(placePhotoCandidates({guidePhoto:{...guidePhoto,license:'CC BY-ND 4.0'}}),[]);

});

test('untrusted photo license link is removed even when photo attribution is otherwise valid',()=>{
 const guidePhoto={url:'https://example.test/photo.webp',source:'https://example.test/source',author:'Fixture',license:'CC BY 4.0'};
 for(const invalid of ['javascript:alert(1)','data:text/html,unsafe','https://trusted.example@other.example/']){
   const [candidate]=placePhotoCandidates({guidePhoto:{...guidePhoto,licenseUrl:invalid}});
   assert.equal(candidate.url,guidePhoto.url);
   assert.equal(candidate.credit.licenseUrl,undefined);
 }
 const [valid]=placePhotoCandidates({guidePhoto:{...guidePhoto,licenseUrl:'https://creativecommons.org/licenses/by/4.0/'}});
 assert.equal(valid.credit.licenseUrl,'https://creativecommons.org/licenses/by/4.0/');
});


test('dietary filters require explicit listing evidence rather than names or regional cuisine',async()=>{
 const {normalizeOsm}=await import('../src/utils/mapData.mjs');
 const {nearbyFoodQuery,findNearbyFood}=await import('../server/discovery.mjs');
 const point={lat:1,lng:2};
 const node=(id,name,tags)=>({id,type:'node',lat:1+id*.00001,lon:2,tags:{name,amenity:'restaurant',...tags}});
 const rows=normalizeOsm({elements:[node(1,'Ordinary Kitchen',{'diet:vegetarian':'yes'}),node(2,'Plant Kitchen',{'diet:vegan':'only'}),node(3,'Grill',{'diet:halal':'yes'}),node(4,'Not Vegetarian',{}),node(5,'Halal in the name only',{cuisine:'indian'}),node(6,'Contradiction',{cuisine:'vegan','diet:vegan':'no','diet:vegetarian':'no'}),node(7,'Vegan listed',{cuisine:'vegan'})]});
 const eligible=(diet)=>rows.filter(row=>matchesCuisine(row,diet)).map(row=>row.name);
 assert.deepEqual(eligible('vegetarian'),['Ordinary Kitchen','Plant Kitchen','Vegan listed']);
 assert.deepEqual(eligible('vegan'),['Plant Kitchen','Vegan listed']);
 assert.deepEqual(eligible('halal'),['Grill']);
 for(const diet of ['vegetarian','vegan','halal']){
  assert.equal(validatePlaces({...point,type:'restaurants',cuisine:diet}).cuisine,diet);
  const q=nearbyFoodQuery(point,diet);
  assert.match(q,new RegExp('diet:'+diet));
  assert.match(q,/out center 60;$/);
  const found=await findNearbyFood(point,diet,{rapid:async()=>null,photon:async()=>[],open:async()=>rows});
  assert.deepEqual(found.places.map(row=>row.name),eligible(diet));
 }
});
