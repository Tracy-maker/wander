import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveRoute,validRouteRequest} from '../server/route-estimate.mjs';
const sample={origin:[35.66,139.68],destination:[35.65,139.71],date:'2026-12-16',time:'09:00',mode:'walk'};
const config={ROUTE_ESTIMATE_TOKYO_URL:'https://route-engine.example.org',ROUTE_ESTIMATE_TOKEN:'synthetic'};
test('route requests require valid coordinates, mode, date and clock',()=>{
 assert.ok(validRouteRequest(sample));
 for(const v of [null,{...sample,mode:'cycling'},{...sample,time:'25:11'},{...sample,date:'2026-02-30'},{...sample,origin:[35,181]},{...sample,origin:['35',139]}])assert.equal(validRouteRequest(v),false);
});
test('coverage and configuration cannot invent a route or call an arbitrary provider',async()=>{
 const unexpected=()=>assert.fail('must not fetch');
 assert.deepEqual(await resolveRoute(sample,'a',{},unexpected),{status:'unavailable',routes:[]});
 assert.deepEqual(await resolveRoute({...sample,origin:[-37.8,144.9]},'b',config,unexpected),{status:'not_covered',routes:[]});
});
test('router proxy sends only coordinates, local departure and mode',async()=>{
 const result=await resolveRoute({...sample,user:'private',city:'extra'},'c',config,async(url,init)=>{
  assert.equal(url.origin,'https://route-engine.example.org');
  assert.equal(url.pathname,'/v1/check');
  assert.deepEqual(JSON.parse(init.body),sample);
  assert.equal(init.redirect,'error');
  assert.equal(init.headers.Authorization,'Bearer synthetic');
  return Response.json({status:'no_verified_route',routes:[]});
 });
 assert.equal(result.status,'no_verified_route');
 assert.deepEqual(result.routes,[]);
});

test('Melbourne uses its own host and parks unknown regions on verification fallback',async()=>{
 const body={...sample,origin:[-37.80708,144.95681],destination:[-37.92632,144.98640],mode:'transit'};
 const local={...config,ROUTE_ESTIMATE_MELBOURNE_URL:'https://melbourne-router.example.org'};
 const result=await resolveRoute(body,'mel-test',local,async(url,init)=>{
  assert.equal(url.origin,'https://melbourne-router.example.org');
  assert.deepEqual(JSON.parse(init.body),body);
  return Response.json({status:'ok',routes:[]});
 });
 assert.equal(result.region,'melbourne');
});
