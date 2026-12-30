import {test} from 'node:test';import assert from 'node:assert/strict';import {curatedAttractions,mergeRecommendations} from '../src/utils/curatedCityGuide.mjs';import {parseVoyageListings,voyageAttractions} from '../server/voyageAttractions.mjs';
import {cityGuide,rankCityAttractions,recentViews,normalizeWikiAttractions} from '../server/cityGuide.mjs';import {EVENT_CITIES} from '../src/utils/eventCities.mjs';import {dailyCategories,CATEGORY_ICONS} from '../src/utils/tripPlan.mjs';
test('five curated cities retain at least six genuine recommendations without live data',async()=>{for(const name of ['Tokyo','Geelong','Ballarat','Bendigo','Torquay']){const city=EVENT_CITIES.find(c=>c.name===name);const result=await cityGuide({mode:'attractions',lat:city.lat,lng:city.lng},{fetchImpl:async()=>{throw Error('provider down');}});assert.ok(result.places.length>=6,name);assert.ok(result.places.every(p=>p.guideUrl&&p.admission==='unknown'));assert.equal(new Set(result.places.map(p=>p.id)).size,result.places.length);}});
test('recommendation merge keeps stable ids and preserves non-Latin attraction names',()=>{const rows=curatedAttractions(EVENT_CITIES.find(c=>c.name==='Tokyo'));const first=rows[0];const merged=mergeRecommendations(rows,[{id:'live',name:first.name,guidePhoto:{url:'test'}},{id:'j',name:'浅草寺'},{id:'c',name:'星海广场'}]);assert.equal(merged[0].id,first.id);assert.ok(merged[0].guidePhoto);assert.ok(merged.some(r=>r.name==='浅草寺'));assert.ok(merged.some(r=>r.name==='星海广场'));});
test('calendar categories group same day and currency independently',()=>{const d='2026-12-06';const rows=dailyCategories({currency:'AUD',expenses:[{day:d,category:'Food',amount:1000,currency:'AUD'},{day:d,category:'Food',amount:200,currency:'AUD'},{day:d,category:'Tickets',amount:1500,currency:'JPY'},{day:d,category:'Food',amount:100,currency:'JPY'}]});assert.deepEqual(rows[d],[{category:'Food',currency:'AUD',amount:1200},{category:'Tickets',currency:'JPY',amount:1500},{category:'Food',currency:'JPY',amount:100}]);assert.equal(CATEGORY_ICONS.Food,'🍴');});

test('closed former attractions and duplicate aliases are excluded',()=>{const rows=curatedAttractions(EVENT_CITIES.find(c=>c.name==='Geelong'));const result=mergeRecommendations(rows,[{name:'Hi-Lite Park',summary:'amusement park in Geelong, Australia (1956–1985)'},{name:'Eastern Beach (Victoria)',guidePhoto:{url:'photo'}},{name:'Defunct Museum',summary:'permanently closed'}]);assert.equal(result.length,rows.length);assert.equal(result[0].guidePhoto.url,'photo');assert.ok(!result.some(p=>p.name==='Hi-Lite Park'));});

test('worldwide city search merges geographic and targeted attraction results with recent interest ranking',async()=>{const point={lat:39.9334,lng:32.8597};const names=['Ankara Castle','Museum of Anatolian Civilizations','Temple of Augustus and Rome','Kocatepe Mosque','Anitkabir Mausoleum','Ankara Clock Tower'];const calls=[];const result=await cityGuide({mode:'attractions',...point},{fetchImpl:async url=>{calls.push(url);const p=new URL(url).searchParams;if(p.get('generator')==='geosearch')return Response.json({query:{pages:{1:{ns:0,pageid:1,title:names[0],coordinates:[{lat:point.lat,lon:point.lng}],pageviews:{'2026-12-01':5}}}}});if(p.get('generator')==='search'){assert.match(p.get('gsrsearch'),/nearcoord:20km,39.9334,32.8597/);return Response.json({query:{pages:Object.fromEntries(names.slice(1).map((title,i)=>[i+2,{ns:0,pageid:i+2,title,coordinates:[{lat:point.lat+.001*i,lon:point.lng}],pageviews:{'2026-12-01':10+i*10}}]))}});}throw Error('Unexpected provider');},enrich:async rows=>rows});assert.equal(result.places.length,6);assert.equal(result.places[0].name,names[5]);assert.equal(result.ranking,'recent-article-interest');assert.equal(recentViews({pageviews:{a:10,b:null,c:20}}),450);assert.deepEqual(rankCityAttractions([{name:'A',recentViews:1},{name:'B',recentViews:10}],point).map(p=>p.name),['B','A']);});

test('travel guide listings add only nearby sights with valid coordinates',()=>{const point={lat:39.9334,lng:32.8597};const rows=parseVoyageListings('{{see|name=City Castle|lat=39.94|long=32.86|wikidata=Q123|url=https://example.com/castle}}{{eat|name=Restaurant|lat=39.94|long=32.86}}{{see|name=Far place|lat=0|long=0}}{{see|name=Closed museum|lat=39.94|long=32.86|content=permanently closed}}',point,'Ankara');assert.deepEqual(rows.map(p=>p.name),['City Castle']);assert.equal(rows[0].guideUrl,'https://en.wikivoyage.org/wiki/Ankara');const linked=parseVoyageListings('{{see|name=[[Paris/7th arrondissement#Q243|City Museum]]|lat=39.94|long=32.86}}{{see|name=[[Paris/7th arrondissement#Q243]]|lat=39.94|long=32.86}}',point,'Ankara');assert.deepEqual(linked.map(p=>p.name),['City Museum']);});
test('article category association alone does not turn a naval vessel into an attraction',()=>{const point={lat:38.4,lng:27.1};const rows=normalizeWikiAttractions({query:{pages:{1:{ns:0,pageid:1,title:'USS Ainsworth',coordinates:[{lat:38.4,lon:27.1}],categories:[{title:'Category:Museums in Turkey'}]},2:{ns:0,pageid:2,title:'Clock Tower',coordinates:[{lat:38.4,lon:27.1}]}}}},point);assert.deepEqual(rows.map(p=>p.name),['Clock Tower']);});


test('unknown city uses broad geographic fallback after duplicate entity records and filters closed/private places',async()=>{
 const point={lat:47.8095,lng:13.055};
 let fallbackCalls=0;
 const make=(id,title)=>({ns:0,pageid:id,title,coordinates:[{lat:point.lat,lon:point.lng}],pageprops:{wikibase_item:'Q12345'}});
 const names=['Fixture Castle','Fixture Museum','Fixture Monument','Fixture Aquarium','Fixture Viewpoint'];
 const result=await cityGuide({mode:'attractions',...point,city:'Unlisted fixture city'},{fetchImpl:async(url,options)=>{
  const u=new URL(url);
  if(u.hostname==='en.wikipedia.org')return Response.json({query:{pages:Object.fromEntries(Array.from({length:6},(_,i)=>[i+1,make(i+1,'Fixture Temple '+i)]))}});
  if(u.hostname==='en.wikivoyage.org')return Response.json({query:{pages:[]}});
  if(u.hostname==='overpass-api.de'){
   fallbackCalls++;assert.match(options.body.get('data'),/archaeological_site/);
   const row=(id,name,tags={})=>({type:'node',id,lat:point.lat+.001*id,lon:point.lng,tags:{name,tourism:'attraction',...tags}});
   return Response.json({elements:[...names.map((name,i)=>row(i+10,name)),row(20,'Private fixture',{access:'private'}),row(21,'Closed fixture',{disused:'yes'}),row(22,'Duplicate landmark',{wikidata:'Q12345'})]});
  }
  throw Error('Unexpected provider');
 },enrich:async rows=>rows});
 assert.equal(fallbackCalls,1);
 assert.equal(result.places.length,6);
 assert.ok(names.every(name=>result.places.some(p=>p.name===name)));
 assert.ok(!result.places.some(p=>/Private|Closed/.test(p.name)));
 assert.equal(result.places.filter(p=>p.wikidata==='Q12345').length,1);
});

test('global city guide searches district subpages when the main article is sparse',async()=>{const point={lat:38.914,lng:121.6147};const mk=(title,content)=>({ns:0,title,revisions:[{slots:{main:{content}}}]});const rows=await voyageAttractions('Example city',point,async url=>{const p=new URL(url).searchParams;if(p.get('generator')==='allpages'){assert.equal(p.get('gapprefix'),'Example city/');return Response.json({query:{pages:[mk('Example city/District','{{see|name=District Museum|lat=38.915|long=121.615}}'),mk('Other city','{{see|name=Wrong result|lat=38.915|long=121.615}}')]}});}return Response.json({query:{pages:[mk('Example city','')]}});});assert.deepEqual(rows.map(p=>p.name),['District Museum']);});
test('destroyed buildings do not appear as current attractions',()=>{const point={lat:38.4,lng:27.1};assert.equal(normalizeWikiAttractions({query:{pages:{1:{ns:0,pageid:1,title:'Historic Church',coordinates:[{lat:38.4,lon:27.1}],categories:[{title:'Category:Destroyed churches'},{title:'Category:Tourist attractions'}]}}}},point).length,0);});

test('guide labels reject nested and incomplete HTML rather than partially stripping tags',()=>{
 const point={lat:39.9334,lng:32.8597};
 const rows=parseVoyageListings('{{see|name=<scr<script>ipt>alert(1)|lat=39.94|long=32.86}}{{see|name=Bad <img|lat=39.94|long=32.86}}{{see|name=Safe Museum|address=Street<br>Somewhere|lat=39.94|long=32.86}}',point,'Ankara');
 assert.deepEqual(rows.map(p=>p.name),['Safe Museum']);
 assert.equal(rows[0].address,'');
});
