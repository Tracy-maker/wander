import {pathToFileURL} from 'node:url';
import {routeCoverage} from '../server/route-estimate.mjs';
import {geoapifyConfig} from '../server/geoapify-fallback.mjs';
import {isAgentConfigured} from '../server/free-ai.mts';
import {resolveBrowserEnv} from './client-scripts.mts';

type Env=Readonly<Record<string,string|undefined>>;
const enabled=(env:Env,key:string)=>env[key]==='true';
const has=(env:Env,key:string)=>Boolean(env[key]?.trim());

// A build-time manifest is intentionally configuration-only. These checks call
// the existing authorization code but never invoke a supplier or reveal a value.
export function productionReleaseConfig(env:Env){
 const exactMain=env.VERCEL_ENV==='production'&&env.VERCEL_GIT_COMMIT_REF==='main'&&
  /^[0-9a-f]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA??'');
 const pin=exactMain&&env.GEOAPIFY_PRODUCTION_RELEASE_SHA===env.VERCEL_GIT_COMMIT_SHA;
 const routes=routeCoverage(env);
 const regional=['tokyo','melbourne','perth'].every(id=>routes.regions.some(r=>r.id===id&&r.modes.includes('walk')&&r.modes.includes('car')));
 const browser=resolveBrowserEnv(env,env);
 const firebase=['API_KEY','APP_ID','AUTH_DOMAIN','PROJECT_ID'].every(k=>has(browser,'REACT_APP_FIREBASE_'+k));
 const pip=enabled(env,'AGENT_ENABLED')&&isAgentConfigured(env);
 const checks={exactMain,pin,geoapify:Boolean(geoapifyConfig(env))&&pin,regional,
  firebase:firebase&&enabled(browser,'REACT_APP_TRIP_SYNC_ENABLED'),
  firebaseWorkspace:firebase&&enabled(browser,'REACT_APP_TRIP_WORKSPACE_ENABLED'),
  firebaseStay:firebase&&enabled(browser,'REACT_APP_TRIP_STAY_SYNC_ENABLED'),
  pip,pipPublic:pip&&enabled(env,'AGENT_PUBLIC_ENABLED'),
  pipBackup:enabled(env,'PIP_CLOUDFLARE_FREE_BACKUP')&&/^[a-f\d]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID??'')&&has(env,'CLOUDFLARE_API_TOKEN')};
 const ordinaryEligible=Object.values(checks).every(Boolean);
 // Preserve the already-authorized emergency Pip kill switch. It may create a
 // staged candidate, never count as an ordinary accepted release. Missing or
 // misspelled settings cannot take this path. No route/sync check is waived.
 const emergencyPipOff=env.AGENT_PUBLIC_ENABLED==='false'&&Object.entries(checks).every(([key,value])=>key==='pipPublic'||value);
 return {kind:'configuration-only',checks,ordinaryEligible,emergencyPipOff,stageEligible:ordinaryEligible||emergencyPipOff};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const arg=process.argv[2];
 if(arg==='--vercel-build'&&process.env.VERCEL_ENV!=='production'&&process.env.VERCEL_TARGET_ENV!=='production'){
  console.log('Production configuration gate not applicable to this non-production build. Not a live-service pass.');
 }else{
  const report=productionReleaseConfig(process.env);
  console.log(JSON.stringify(report,null,2));
  if(!(arg==='--vercel-build'?report.stageEligible:arg===undefined&&report.ordinaryEligible))process.exitCode=1;
 }
}
