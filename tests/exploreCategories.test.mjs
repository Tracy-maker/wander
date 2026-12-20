import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exploreQuery,normalizeExplore,searchExploreCategory} from '../server/exploreCategories.mjs';
import {discoverPlaces,validatePlaces} from '../server/discovery.mjs';
import {EXPLORE_CATEGORIES} from '../src/utils/exploreCategories.mjs';

const point={lat:-37.81,lng:144.96};
const osm=(id,tags,lat=point.lat)=>({type:'node',id,lat,lon:point.lng,tags});
test('Explore sends each approved category with its own map tags and preserves the legacy API',async()=>{
 for(const [category] of Object.values(EXPLORE_CATEGORIES).flat().filter(([key])=>key)){
  assert.match(exploreQuery(point,3,category),/around:3000/);
 }
 assert.match(exploreQuery(point,3,'groceries'),/supermarket\|convenience/);
 assert.match(exploreQuery(point,3,'police'),/amenity.*police/);
 assert.doesNotMatch(exploreQuery(point,3,'toilets'),/\["name"\]/);
 assert.throws(()=>exploreQuery(point,3,'constructor'));
 await assert.rejects(discoverPlaces({...point,type:'attractions',category:['fuel']}),{status:400});
 await assert.rejects(discoverPlaces({...point,type:'restaurants',category:'fuel'}),{status:400});
 assert.deepEqual(validatePlaces({...point,type:'attractions',radius:'20'}),{point,type:'attractions',cuisine:'',radius:20});
});
test('Explore sorts nearest, retains unnamed public facilities and rejects out-of-category, distant or restricted locations',()=>{
 const rows={elements:[
  osm(1,{amenity:'toilets'},-37.815),osm(2,{amenity:'toilets',name:'River toilets',opening_hours:'24/7'}),
  osm(3,{amenity:'toilets',access:'customers'}),osm(4,{amenity:'toilets',access:'private'}),
  osm(5,{amenity:'fuel',name:'Fixture Fuel'}),osm(6,{amenity:'toilets'},-38)
 ]};
 const result=normalizeExplore(rows,point,3,'toilets');
 assert.deepEqual(result.map(p=>p.name),['River toilets','Public toilet']);
 assert.equal(result[0].hours,'24/7');assert.equal(result[1].hours,undefined);
 assert.ok(result.every(p=>p.rating===null));
 assert.deepEqual(normalizeExplore(rows,point,3,'culture'),[]);
 assert.throws(()=>normalizeExplore({...rows,remark:'partial'},point,3,'toilets'));
});
test('Accommodation returns lodging, not dining',()=>{
 const data={elements:[osm(1,{tourism:'hotel',name:'Example Hotel'}),osm(2,{tourism:'guest_house',name:'Example Guesthouse'}),osm(3,{amenity:'restaurant',name:'Example Restaurant'})]};
 assert.deepEqual(normalizeExplore(data,point,3,'lodging').map(p=>p.name),['Example Guesthouse','Example Hotel']);
});
test('Explore distinguishes a successful empty response from provider failure',async()=>{
 assert.deepEqual(await searchExploreCategory(point,3,'fuel',async url=>{
  assert.match(new URL(url).searchParams.get('data'),/fuel/);
  return {ok:true,json:async()=>({elements:[]})};
 }),[]);
});
test('Explore fallback asks Photon for only the selected OSM type',async()=>{
 const calls=[];
 const places=await searchExploreCategory(point,3,'fuel',async url=>{
  const request=new URL(url);calls.push(request.hostname);
  if(request.hostname==='overpass.private.coffee')return {ok:false};
  assert.equal(request.searchParams.get('osm_tag'),'amenity:fuel');
  return {ok:true,json:async()=>({features:[
   {geometry:{type:'Point',coordinates:[point.lng,point.lat]},properties:{osm_id:123,osm_type:'N',osm_key:'amenity',osm_value:'fuel',name:'Example fuel'}},
   {geometry:{type:'Point',coordinates:[point.lng,point.lat]},properties:{osm_id:999,osm_type:'N',osm_key:'amenity',osm_value:'restaurant',name:'Wrong type'}}
  ]})};
 });
 assert.deepEqual(calls,['overpass.private.coffee','photon.komoot.io']);
 assert.deepEqual(places.map(place=>[place.name,place.source]),[['Example fuel','OpenStreetMap · Photon search']]);
 await assert.rejects(searchExploreCategory(point,3,'toilets',async()=>({ok:false})),{status:503});
});

test('Shopping centres and public transport do not return supermarkets or station entrances',()=>{
 const rows={elements:[
  osm(1,{shop:'mall',name:'Example Centre'}),
  osm(2,{shop:'supermarket',name:'Example Grocer'}),
  osm(3,{railway:'station',name:'Example Railway'}),
  osm(4,{railway:'station',station:'subway',name:'Example Metro'}),
  osm(5,{highway:'bus_stop',name:'Example Bus Stop'}),
  osm(6,{railway:'tram_stop',name:'Example Tram Stop'}),
  osm(7,{railway:'subway_entrance',name:'Example Entrance'}),
  osm(8,{amenity:'bus_station',name:'Closed Terminal',disused:'yes'}),
  osm(9,{public_transport:'station',name:'Example Interchange'})
 ]};
 assert.deepEqual(normalizeExplore(rows,point,3,'malls').map(p=>p.name),['Example Centre']);
 assert.deepEqual(normalizeExplore(rows,point,3,'transit').map(p=>p.name),[
  'Example Bus Stop','Example Interchange','Example Metro','Example Railway','Example Tram Stop'
 ]);
 assert.match(exploreQuery(point,3,'transit'),/station\|halt/);
 assert.deepEqual(normalizeExplore(rows,point,3,'rail').map(p=>p.name),['Example Metro','Example Railway']);
 assert.deepEqual(normalizeExplore(rows,point,3,'bus').map(p=>p.name),['Example Bus Stop']);
 assert.deepEqual(normalizeExplore(rows,point,3,'tram').map(p=>p.name),['Example Tram Stop']);
});

test('Explore returns more than 60 category results and retains distinct brand-only supermarkets',()=>{
 const shops=Array.from({length:125},(_,i)=>osm(i+1,{shop:'convenience',name:'Corner Shop '+i},point.lat+(i+1)*.00002));
 const data={elements:[...shops,osm(126,{shop:'supermarket',brand:'Woolworths',opening_hours:'Mo-Su 07:00-22:00'},point.lat+.008),osm(127,{shop:'supermarket',brand:'Woolworths'},point.lat+.013),osm(128,{shop:'supermarket',brand:'Closed',disused:'yes'},point.lat+.016)]};
 assert.doesNotMatch(exploreQuery(point,3,'groceries'),/\["name"\]/);
 const results=normalizeExplore(data,point,3,'groceries');
 assert.equal(results.length,120);
 assert.deepEqual(results.filter(p=>p.name==='Woolworths').map(p=>p.id),['node/126','node/127']);
 assert.ok(results.every((p,i)=>!i||p.distance>=results[i-1].distance));
 assert.ok(!results.some(p=>p.name==='Closed'));
});

test('Accommodation extends the same bounded search with mapped camps and holiday villages only',()=>{
 const query=exploreQuery(point,3,'lodging');
 assert.match(query,/camp_site\|caravan_site\|holiday_village/);
 assert.match(query,/timeout:6/);
 assert.doesNotMatch(query,/"leisure"/);
 const rows={elements:[
  osm(21,{tourism:'camp_site',name:'A Camp',website:'javascript:alert(1)',fee:'yes'}),
  osm(22,{tourism:'caravan_site',name:'B Caravan'}),
  osm(23,{tourism:'holiday_village',name:'C Holiday village','contact:website':'https://example.org/stay','addr:street':'Station Street'}),
  osm(24,{tourism:'hotel',leisure:'resort',name:'D Resort hotel'}),
  osm(25,{leisure:'resort',name:'E Day resort'}),
  osm(26,{tourism:'camp_site',name:'F Private camp',access:'private'}),
  osm(27,{tourism:'holiday_village',name:'G Abandoned',abandoned:'yes'}),
 ]};
 const results=normalizeExplore(rows,point,3,'lodging');
 assert.deepEqual(results.map(p=>p.kind),['camp_site','caravan_site','resort','resort']);
 assert.equal(results[0].website,undefined);
 assert.equal(results[0].admission,'unknown');
 assert.equal(results[2].website,'https://example.org/stay');
 assert.equal(results[2].address,'Station Street');
 assert.ok(results.every(p=>p.rating===null&&p.source==='OpenStreetMap'));
});
