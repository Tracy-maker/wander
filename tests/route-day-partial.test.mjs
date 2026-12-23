import test from 'node:test';
import assert from 'node:assert/strict';
import {fixturePolyline} from './fixtures/route-geometry.mjs';
import {mergePartialRoadDay,resolveRoute,validRouteRequest} from '../server/route-estimate.mjs';
const points=Array.from({length:7},(_,i)=>[1.29+i*.002,103.85+i*.002]);
const req={origin:points[0],destination:points[6],waypoints:points.slice(1,6),date:'2026-12-22',time:'09:00',mode:'car'};
const sg={
 ROUTE_ESTIMATE_REGIONS:JSON.stringify([{id:'singapore-fixture',bounds:[1.15,1.52,103.6,104.12],modes:['car'],urlEnv:'ROUTE_ESTIMATE_SG_URL'}]),
 ROUTE_ESTIMATE_SG_URL:'https://regional.invalid',ROUTE_ESTIMATE_TOKEN:'synthetic',
};
function provider(fail,log=[]){
 let pending=0;
 return async (target,init)=>{
  assert.equal(target.hostname,'regional.invalid');
  const current=JSON.parse(init.body);
  assert.equal(++pending,1,'Shared provider stays serial');
  try{
   await Promise.resolve();
   const index=log.push(current)-1;
   assert.equal(current.mode,'car');
   if(fail.includes(index))return Response.json({status:'no_verified_route',routes:[]});
    const shape=fixturePolyline([current.origin,current.destination]);
   return Response.json({status:'ok',routes:[{totalSeconds:45+index,legs:[{mode:'CAR',distance:310,geometrySource:'street_network',legGeometry:{points:shape}}]}]});
  }finally{pending--;}
 };
}
test('valid seven-stop drive checks each configured regional road leg even when Geoapify is disabled',async()=>{
 const log=[];
 assert.ok(validRouteRequest(req));
 const result=await resolveRoute(req,'singapore-seven-full-fixture',sg,provider([],log));
 assert.equal(result.status,'ok');
 assert.equal(result.coverage,'network');
 assert.deepEqual(log.map(row=>[row.origin,row.destination]),points.slice(1).map((to,i)=>[points[i],to]));
 assert.equal(result.routes[0].totalSeconds,285);
 assert.equal(result.routes[0].legs.length,6);
});
test('a failed middle connection cannot erase distinct confirmed paths or create a whole-day total',async()=>{
 const log=[];
 const result=await resolveRoute(req,'singapore-seven-partial-fixture',sg,provider([2],log));
 assert.equal(log.length,6,'later confirmed routes should still be checked');
 assert.equal(result.status,'partial');
 assert.equal(result.coverage,'partial');
 assert.deepEqual(result.routes,[]);
 assert.deepEqual(result.segments.map(row=>row.index),[0,1,2,3,4,5]);
 assert.deepEqual(result.segments[2],{index:2,status:'no_verified_route'});
 assert.equal(result.segments.filter(row=>row.status==='ok').length,5);
 assert.equal(result.segments[3].route.legs[0].geometrySource,'street_network');
 assert.ok(!('totalSeconds' in result));
});
test('street-only engines do not accept scheduled multi-stop transit',()=>{
 assert.equal(validRouteRequest({...req,mode:'transit'}),false);
});


test('settled native partial uses only already verified regional paths to fill the same missing index',()=>{
 const row=(index,region,mode='CAR')=>({index,status:'ok',region,
  route:{totalSeconds:60,legs:[{mode,distance:340,geometrySource:'street_network',legGeometry:{points:'o}zFoskxRkKfI'}}]}});
 const gap=index=>({index,status:'no_verified_route'});
 const regional=[row(0,'sg'),row(1,'sg'),gap(2)];
 const native={status:'partial',region:'geoapify',segments:[row(0,'geoapify'),gap(1),row(2,'geoapify')]};
 const complete=mergePartialRoadDay(regional,native,'car');
 assert.equal(complete.status,'ok');
 assert.equal(complete.region,'mixed-road');
 assert.equal(complete.routes[0].totalSeconds,180);
 assert.deepEqual(complete.segments.map(segment=>segment.region),['geoapify','sg','geoapify']);
 native.segments[2]=row(2,'geoapify','WALK');
 const partial=mergePartialRoadDay(regional,native,'car');
 assert.equal(partial.status,'partial');
 assert.deepEqual(partial.routes,[]);
 assert.equal(partial.segments[2].status,'no_verified_route');
 native.segments.reverse();
 const swapped=mergePartialRoadDay(regional,native,'car');
 assert.deepEqual(swapped.segments,regional,'reordered native slots cannot replace verified regional evidence');
});
