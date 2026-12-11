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
test('Explore distinguishes a successful empty response from provider failure',async()=>{
 const calls=[];
 assert.deepEqual(await searchExploreCategory(point,3,'fuel',async url=>{
  calls.push(url);assert.match(new URL(url).searchParams.get('data'),/fuel/);
  return calls.length===1?{ok:false}:{ok:true,json:async()=>({elements:[]})};
 }),[]);
 assert.equal(calls.length,2);
 await assert.rejects(searchExploreCategory(point,3,'fuel',async()=>({ok:false})),{status:503});
});
