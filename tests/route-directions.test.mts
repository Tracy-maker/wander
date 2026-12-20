import test from 'node:test';
import assert from 'node:assert/strict';
import {tripDirectionsFallback} from '../src/utils/routeDirections.ts';
const pins=[0,1,2,3].map(index=>({index,point:[35+index,139] as const}));
const parse=(link:NonNullable<ReturnType<typeof tripDirectionsFallback>>)=>new URL(link.href).searchParams;
test('transit shares confirmed endpoints and never pretends to include intermediate stops',()=>{
 const fallback=tripDirectionsFallback(pins,4,'transit');
 assert.ok(fallback);
 assert.equal(fallback.includesAll,false);
 assert.equal(parse(fallback).get('origin'),'35,139');
 assert.equal(parse(fallback).get('destination'),'38,139');
 assert.equal(parse(fallback).get('travelmode'),'transit');
 assert.equal(parse(fallback).has('waypoints'),false);
});
test('walk and drive can pass every confirmed waypoint without depending on transit',()=>{
 for(const [mode,mapsMode] of [['walk','walking'],['car','driving']] as const){
  const fallback=tripDirectionsFallback(pins,4,mode);
  assert.ok(fallback?.includesAll);
  assert.equal(parse(fallback).get('travelmode'),mapsMode);
  assert.equal(parse(fallback).get('waypoints'),'36,139|37,139');
 }
});
test('missing intermediate pins allow only endpoint lookup; missing endpoints never shift the trip',()=>{
 for(const mode of ['walk','car','transit'] as const){
  const sparse=tripDirectionsFallback([pins[0],pins[3]],4,mode);
  assert.ok(sparse&&!sparse.includesAll);
  assert.equal(parse(sparse).get('destination'),'38,139');
  assert.equal(parse(sparse).has('waypoints'),false);
  assert.equal(tripDirectionsFallback(pins.slice(1),4,mode),null);
  assert.equal(tripDirectionsFallback(pins.slice(0,-1),4,mode),null);
 }
});
test('a loop is not misrepresented as a start-to-finish transit journey',()=>{
 assert.equal(tripDirectionsFallback([pins[0],pins[1],{...pins[3],point:pins[0].point}],4,'transit'),null);
});
