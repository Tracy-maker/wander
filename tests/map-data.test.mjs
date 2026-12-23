import { test } from 'node:test';
import assert from 'node:assert/strict';
import {coordinate, areaFor, normalizePlaces, normalizeOsm, filterPlaces, osmQuery, localSearch, safeLink, providerError, DEFAULT_CENTER} from '../src/utils/mapData.mjs';
test('valid zero coordinates and numeric strings',()=>{assert.deepEqual(coordinate(0,0),{lat:0,lng:0});assert.deepEqual(coordinate('-37.8','144.9'),{lat:-37.8,lng:144.9});});
test('invalid, missing and out of range coordinates',()=>{for(const p of [[null,0],['',0],[false,0],[91,0],[0,181],[NaN,1],[1,Infinity]])assert.equal(coordinate(...p),null);});
test('local area bounds and edge clipping',()=>{const b=areaFor(DEFAULT_CENTER);assert.ok(b.sw.lat<DEFAULT_CENTER.lat&&b.ne.lat>DEFAULT_CENTER.lat);assert.equal(areaFor({lat:90,lng:180}).ne.lng,180);assert.throws(()=>areaFor({lat:99,lng:0}));});
test('normalize actual place coordinates, deduplicate and keep unrated records',()=>{const rows=normalizePlaces([null,{location_id:1,name:'Cafe',latitude:'-37.8',longitude:'144.9',rating:'4.5'},{location_id:1,name:'Duplicate',latitude:0,longitude:0},{id:2,name:'Unrated',latitude:0,longitude:0},{name:'Bad',latitude:'',longitude:0}]);assert.equal(rows.length,2);assert.equal(rows[0].rating,4.5);assert.equal(rows[1].rating,null);});
test('no matching rating remains empty',()=>{const rows=[{rating:3},{rating:null}];assert.deepEqual(filterPlaces(rows,'4'),[]);assert.equal(filterPlaces(rows,'').length,2);});
test('OSM node and way centers, source and no fabricated rating',()=>{const rows=normalizeOsm({elements:[{type:'node',id:1,lat:1,lon:2,tags:{name:'Cafe',cuisine:'coffee;cake'}},{type:'way',id:2,center:{lat:3,lon:4},tags:{name:'Hotel'}}]});assert.equal(rows.length,2);assert.equal(rows[0].rating,null);assert.equal(rows[1].longitude,4);assert.equal(rows[0].source,'OpenStreetMap');assert.equal(rows[0].cuisine.length,2);});
test('OSM queries bounded and allowlisted',()=>{assert.match(osmQuery('restaurants',areaFor(DEFAULT_CENTER)),/restaurant\|cafe/);assert.throws(()=>osmQuery('injected',areaFor(DEFAULT_CENTER)));assert.throws(()=>osmQuery('hotels',{sw:{lat:0,lng:0},ne:{lat:5,lng:5}}));});
test('city search and manual coordinates work without provider',()=>{assert.equal(localSearch('melbourne')[0].lat,DEFAULT_CENTER.lat);assert.deepEqual(localSearch('0, 0'),[{lat:0,lng:0,label:'0, 0'}]);assert.deepEqual(localSearch('999, 0'),[]);assert.deepEqual(localSearch('unknown location'),[]);});
test('unsafe URLs and provider error states',()=>{assert.equal(safeLink('javascript:alert(1)'),null);assert.equal(safeLink('https://example.com'),'https://example.com/');assert.match(providerError(429),/rate limited/);assert.match(providerError(403),/not authorised/);});

test('link validation rejects non-strings, credential disguises and executable or control URL input',()=>{
 for(const value of [
  ['https://example.test/'],{url:'https://example.test/'},
  'https://trusted.example@other.example/', 'https://user:password@example.test/',
  'java\nscript:alert(1)', 'data:text/html,unsafe', 'file:///etc/passwd',
  'blob:https://example.test/id','https://example.test/path\nnext',
 ]) assert.equal(safeLink(value),null);
 assert.equal(safeLink('https://example.test/listing?q=hello%20world'),'https://example.test/listing?q=hello%20world');
 assert.equal(safeLink('http://example.test/listing'),'http://example.test/listing');
});
