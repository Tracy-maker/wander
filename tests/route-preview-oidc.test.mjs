import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveRoute,routeCoverage} from '../server/route-estimate.mjs';
import {fixtureRoad} from './fixtures/route-geometry.mjs';
const approved='https://route-qa.vercel.app';
const trip={origin:[-31.95,115.85],destination:[-31.96,115.86],mode:'walk',date:'2026-12-17',time:'09:00'};
const env={
 VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation',
 ROUTE_ESTIMATE_PREVIEW_TRUSTED_URL:approved,ROUTE_ESTIMATE_QA_URL:approved,
 ROUTE_ESTIMATE_TOKEN:'test-fixture-bearer',
 ROUTE_ESTIMATE_REGIONS:JSON.stringify([{id:'sample',bounds:[-32.43,-31.6,115.61,116.1],modes:['walk'],urlEnv:'ROUTE_ESTIMATE_QA_URL'}]),
};
test('QA forwards OIDC only to the exact protected preview and never follows redirects',async()=>{
 const result=await resolveRoute(trip,'qa-match',env,async(url,opts)=>{
  assert.equal(String(url),approved+'/v1/check');
  assert.equal(opts.headers['x-vercel-trusted-oidc-idp-token'],'test-fixture-oidc');
  assert.equal(opts.headers.Authorization,'Bearer test-fixture-bearer');
  assert.equal(opts.redirect,'error');
  return Response.json(fixtureRoad(JSON.parse(opts.body)));
 },async()=> 'test-fixture-oidc');
 assert.equal(result.status,'ok');
 assert.equal(routeCoverage(env).regions.length,1);
 assert.equal(routeCoverage(env).regions[0].coldStart,true);
});
test('protected QA fails closed when OIDC is missing or the deployment is outside its scope',async()=>{
 const never=()=>assert.fail('should not contact provider');
 assert.equal((await resolveRoute(trip,'qa-missing',env,never,async()=>undefined)).status,'unavailable');
 const prod={...env,VERCEL_ENV:'production'};
 const otherBranch={...env,VERCEL_GIT_COMMIT_REF:'some-other-branch'};
 for(const e of [prod,otherBranch]){
  assert.deepEqual(routeCoverage(e).regions,[]);
  assert.equal((await resolveRoute(trip,'qa-scope',e,never,never)).status,'not_covered');
 }
});
test('existing routing never receives the deployment identity',async()=>{
 for(const e of [{...env,ROUTE_ESTIMATE_QA_URL:'https://regular-router.vercel.app'}, {...env,ROUTE_ESTIMATE_PREVIEW_TRUSTED_URL:undefined}]){
  await resolveRoute(trip,'qa-ordinary',e,async(_url,opts)=>{
   assert.equal(opts.headers['x-vercel-trusted-oidc-idp-token'],undefined);
   return Response.json({status:'no_verified_route'});
  },()=>assert.fail('should not retrieve identity for another service'));
 }
});

test('trusted preview allows the shared graph to cold-start for all modes, not ordinary providers',async t=>{
 const timeouts=[];
 t.mock.method(AbortSignal,'timeout',ms=>{timeouts.push(ms);return new AbortController().signal;});
 const regions=JSON.stringify([{id:'sample',bounds:[-32.43,-31.6,115.61,116.1],modes:['walk','car','transit'],urlEnv:'ROUTE_ESTIMATE_QA_URL'}]);
 const preview={...env,ROUTE_ESTIMATE_REGIONS:regions};
 const production={...preview,VERCEL_ENV:'production',ROUTE_ESTIMATE_QA_URL:'https://regular-router.vercel.app'};
 const fetch=async(_url,opts)=>Response.json(fixtureRoad(JSON.parse(opts.body)));
 for(const mode of ['walk','car','transit']){
  assert.equal((await resolveRoute({...trip,mode},'cold-preview',preview,fetch,async()=>'test-fixture-oidc')).status,'ok');
  assert.equal((await resolveRoute({...trip,mode},'ordinary-production',production,fetch,()=>assert.fail('no production OIDC'))).status,'ok');
 }
 assert.deepEqual(timeouts,[37000,25500,37000,25500,37000,25500]);
 assert.equal(routeCoverage(production).regions[0].coldStart,undefined);
});

test('second protected router requires its own explicit origin and credential, without replacing Perth',async()=>{
 const other='https://island-qa.vercel.app';
 const island={...trip,origin:[37.74,-25.67],destination:[37.75,-25.68],mode:'car'};
 const row={id:'island-roads',bounds:[37.68,37.92,-25.88,-25.12],modes:['walk','car'],urlEnv:'ROUTE_ESTIMATE_ISLAND_URL',tokenEnv:'ROUTE_ESTIMATE_ISLAND_TOKEN',previewTrustEnv:'ROUTE_ESTIMATE_ISLAND_PREVIEW_TRUSTED_URL'};
 const rows=JSON.parse(env.ROUTE_ESTIMATE_REGIONS);
 const extra={...env,ROUTE_ESTIMATE_REGIONS:JSON.stringify([...rows,row]),ROUTE_ESTIMATE_ISLAND_URL:other,ROUTE_ESTIMATE_ISLAND_TOKEN:'own-island-bearer',ROUTE_ESTIMATE_ISLAND_PREVIEW_TRUSTED_URL:other};
 const fetch=(host,bearer)=>async (url,opts)=>{
  assert.equal(url.origin,host);
  assert.equal(opts.headers.Authorization,'Bearer '+bearer);
  assert.equal(opts.headers['x-vercel-trusted-oidc-idp-token'],'island-test-oidc');
  assert.equal(opts.redirect,'error');
  return Response.json(fixtureRoad(JSON.parse(opts.body)));
 };
 const identity=async()=> 'island-test-oidc';
 assert.equal((await resolveRoute(trip,'legacy-still-selected',extra,fetch(approved,'test-fixture-bearer'),identity)).region,'sample');
 assert.equal((await resolveRoute(island,'new-scoped-island',extra,fetch(other,'own-island-bearer'),identity)).region,'island-roads');
 const never=()=>assert.fail('must not fetch');
 for(const e of [
  {...extra,ROUTE_ESTIMATE_ISLAND_PREVIEW_TRUSTED_URL:undefined},
  {...extra,ROUTE_ESTIMATE_ISLAND_URL:'https://island-qa-other.vercel.app'},
  {...extra,ROUTE_ESTIMATE_ISLAND_PREVIEW_TRUSTED_URL:'https://island-qa.vercel.app.evil.example'},
  {...extra,ROUTE_ESTIMATE_ISLAND_TOKEN:undefined},
  {...extra,ROUTE_ESTIMATE_REGIONS:JSON.stringify([...rows,{...row,tokenEnv:'ROUTE_ESTIMATE_TOKEN'}])},
  {...extra,VERCEL_ENV:'production'},
  {...extra,VERCEL_GIT_COMMIT_REF:'other-branch'},
 ]){
  assert.equal((await resolveRoute(island,'new-scoped-negative',e,never,never)).status,'not_covered');
 }
 assert.equal((await resolveRoute({...island,mode:'transit'},'new-scoped-transit',extra,never,never)).status,'not_covered');
 assert.equal(routeCoverage(extra).regions.length,2);
 assert.doesNotMatch(JSON.stringify(routeCoverage(extra)),/island-qa\.vercel|own-island-bearer/);
});

test('an identical ordered batch containing a protected leg never shares caller deployment authority',async()=>{
 const body={...trip,waypoints:[[-31.953,115.854],[-31.956,115.857]]};
 const used=[];
 let release;
 const gate=new Promise(resolve=>{release=resolve;});
 const query=async(url,opts)=>{
  assert.equal(url.origin,approved);
  used.push(opts.headers['x-vercel-trusted-oidc-idp-token']);
  await gate;
  return Response.json(fixtureRoad(JSON.parse(opts.body)));
 };
 const a=resolveRoute(body,'protected-batch-caller-a',env,query,async()=>'caller-a');
 const b=resolveRoute(body,'protected-batch-caller-b',env,query,async()=>'caller-b');
 release();
 assert.ok((await Promise.all([a,b])).every(r=>r.status==='ok'));
 assert.equal(used.filter(id=>id==='caller-a').length,3);
 assert.equal(used.filter(id=>id==='caller-b').length,3);
});
