import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productionReleaseConfig} from '../scripts/check-release-config.mts';
const sha='a'.repeat(40);
const env={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',VERCEL_GIT_COMMIT_SHA:sha,
 GEOAPIFY_PRODUCTION_RELEASE_SHA:sha,GEOAPIFY_PRODUCTION_ROUTING_ENABLED:'true',GEOAPIFY_PRODUCTION_LEDGER_VERIFIED:'true',GEOAPIFY_PRODUCTION_SHARED_LEDGER_ORIGIN:'https://ledger.upstash.io',
 GEOAPIFY_API_KEY:'test-only',GEOAPIFY_FREE_ACCOUNT_CONFIRMED:'true',GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'true',GEOAPIFY_QUOTA_ACCOUNT:'wanderwhiz-quota',GEOAPIFY_QUOTA_REDIS_URL:'https://ledger.upstash.io/',GEOAPIFY_QUOTA_REDIS_TOKEN:'synthetic-token-not-secret',
 ROUTE_ESTIMATE_TOKEN:'test-only',ROUTE_ESTIMATE_REGIONS:JSON.stringify(['tokyo','melbourne','perth'].map(id=>({id,bounds:[-10,10,-10,10],modes:['walk','car'],urlEnv:'ROUTE_ESTIMATE_TEST_URL'}))),ROUTE_ESTIMATE_TEST_URL:'https://router.example.invalid/',
 REACT_APP_FIREBASE_API_KEY:'demo',REACT_APP_FIREBASE_APP_ID:'demo',REACT_APP_FIREBASE_AUTH_DOMAIN:'demo.invalid',REACT_APP_FIREBASE_PROJECT_ID:'demo',REACT_APP_TRIP_SYNC_ENABLED:'true',REACT_APP_TRIP_WORKSPACE_ENABLED:'true',REACT_APP_TRIP_STAY_SYNC_ENABLED:'true',
 AGENT_ENABLED:'true',AGENT_PUBLIC_ENABLED:'true',OPENROUTER_MODEL:'openrouter/free',OPENROUTER_API_KEY:'demo',PIP_CLOUDFLARE_FREE_BACKUP:'true',CLOUDFLARE_ACCOUNT_ID:'b'.repeat(32),CLOUDFLARE_API_TOKEN:'demo'};
test('ordinary release requires exact main, original ledger, preserved region and service settings',()=>{
 const result=productionReleaseConfig(env);assert.equal(result.ordinaryEligible,true);assert.equal(result.stageEligible,true);
 assert.doesNotMatch(JSON.stringify(result),/test-only|synthetic-token|ledger\.upstash|demo\.invalid/);
 for(const patch of [{GEOAPIFY_PRODUCTION_RELEASE_SHA:'c'.repeat(40)},{GEOAPIFY_QUOTA_REDIS_TOKEN:undefined},{GEOAPIFY_QUOTA_REDIS_URL:'https://other.upstash.io/'},{ROUTE_ESTIMATE_REGIONS:'[]'},{REACT_APP_TRIP_SYNC_ENABLED:undefined},{REACT_APP_TRIP_WORKSPACE_ENABLED:undefined},{REACT_APP_TRIP_STAY_SYNC_ENABLED:undefined},{AGENT_PUBLIC_ENABLED:undefined},{OPENROUTER_MODEL:'paid'},{PIP_CLOUDFLARE_FREE_BACKUP:'false'},{VERCEL_GIT_COMMIT_REF:'quality/beta7-final-product-ui'},{VERCEL_ENV:'preview'}]){
  const denied=productionReleaseConfig({...env,...patch});assert.equal(denied.ordinaryEligible,false);assert.equal(denied.stageEligible,false);
 }
});
test('emergency explicit Pip off permits staging only, not regular acceptance, and cannot mask another drift',()=>{
 const off=productionReleaseConfig({...env,AGENT_PUBLIC_ENABLED:'false'});assert.equal(off.stageEligible,true);assert.equal(off.ordinaryEligible,false);
 assert.equal(productionReleaseConfig({...env,AGENT_PUBLIC_ENABLED:'false',GEOAPIFY_PRODUCTION_RELEASE_SHA:'c'.repeat(40)}).stageEligible,false);
});

test('configuration inventory never calls a supplier or Redis',()=>{
 const original=globalThis.fetch;
 globalThis.fetch=()=>{assert.fail('build configuration must not make network requests');};
 try{assert.equal(productionReleaseConfig(env).ordinaryEligible,true);}
 finally{globalThis.fetch=original;}
});
