import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkPreviewServices} from '../scripts/check-preview-services.mts';

const ref='fix/provider-environment-authorization';
const sandbox={REACT_APP_FIREBASE_PROJECT_ID:'default-production',REACT_APP_FIREBASE_AUTH_DOMAIN:'default.example',
 REACT_APP_PREVIEW_FIREBASE_PROJECT_ID:'fixture-sandbox',REACT_APP_PREVIEW_FIREBASE_AUTH_DOMAIN:'fixture.example',
 REACT_APP_PREVIEW_FIREBASE_API_KEY:'synthetic-public-client-key',REACT_APP_PREVIEW_FIREBASE_APP_ID:'synthetic-app-id',
 REACT_APP_TRIP_SYNC_ENABLED:'true',REACT_APP_TRIP_WORKSPACE_ENABLED:'true'};

test('Preview checklist contains booleans only and refuses production',()=>{
 const env={...sandbox,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:ref,AGENT_ENABLED:'true',
  OPENROUTER_API_KEY:'synthetic-openrouter-secret',OPENROUTER_MODEL:'openrouter/free',PIP_APPROVED_PREVIEW_REF:ref};
 assert.deepEqual(checkPreviewServices(env),{geoapify:false,regionalRoutes:false,pip:true,firebase:true,firebaseWorkspace:true,firebaseStay:false,ticketmasterKeyPresent:false});
 assert.equal(checkPreviewServices({...env,VERCEL_ENV:'production'}),null);
 assert.equal(checkPreviewServices({...env,PIP_APPROVED_PREVIEW_REF:undefined})?.pip,false);
 assert.equal(checkPreviewServices({...env,REACT_APP_PREVIEW_FIREBASE_PROJECT_ID:env.REACT_APP_FIREBASE_PROJECT_ID})?.firebase,false);
 assert.ok(Object.values(checkPreviewServices(env)??{}).every(x=>typeof x==='boolean'));
});
