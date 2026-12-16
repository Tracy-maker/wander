import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveRoute,routeCoverage} from '../server/route-estimate.mjs';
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
  return Response.json({status:'ok',routes:[{}]});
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
 const fetch=async()=>Response.json({status:'ok',routes:[{}]});
 for(const mode of ['walk','car','transit']){
  assert.equal((await resolveRoute({...trip,mode},'cold-preview',preview,fetch,async()=>'test-fixture-oidc')).status,'ok');
  assert.equal((await resolveRoute({...trip,mode},'ordinary-production',production,fetch,()=>assert.fail('no production OIDC'))).status,'ok');
 }
 assert.deepEqual(timeouts,[37000,25500,37000,25500,37000,25500]);
 assert.equal(routeCoverage(production).regions[0].coldStart,undefined);
});
