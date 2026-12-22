import {pathToFileURL} from 'node:url';
import {geoapifyConfig} from '../server/geoapify-fallback.mjs';
import {isAgentConfigured} from '../server/free-ai.mts';
import {isPipPreviewApproved} from '../server/preview-authorization.mjs';
import {routeCoverage} from '../server/route-estimate.mjs';
import {resolveBrowserEnv} from './client-scripts.mts';

type Env=Readonly<Record<string,string|undefined>>;

// This is presence and policy only: it cannot prove credentials, quotas,
// Firestore Rules, provider availability or route coverage in practice.
export function checkPreviewServices(env:Env){
 if(env.VERCEL_ENV!=='preview')return null;
 const browser=resolveBrowserEnv(env,env);
 return {
  geoapify: Boolean(geoapifyConfig(env)),
  regionalRoutes:routeCoverage(env).regions.length>0,
  pip:env.AGENT_ENABLED==='true'&&isAgentConfigured(env)&&isPipPreviewApproved(env),
  firebase:browser.REACT_APP_TRIP_SYNC_ENABLED==='true',
  firebaseWorkspace:browser.REACT_APP_TRIP_WORKSPACE_ENABLED==='true',
  firebaseStay:browser.REACT_APP_TRIP_STAY_SYNC_ENABLED==='true',
  ticketmasterKeyPresent:Boolean(env.TICKETMASTER_API_KEY?.trim()),
 };
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const status=checkPreviewServices(process.env);
 const arg=process.argv[2];
 const required=arg?.startsWith('--require=')?arg.slice('--require='.length).split(','):[];
 if(!status||process.argv.length>3||(arg!==undefined&&!required.length)||
    required.some(key=>!['geoapify','regionalRoutes','pip','firebase','firebaseWorkspace','firebaseStay'].includes(key))){
  console.error('Use Preview environment only. Optional: --require=geoapify,pip,firebase');
  process.exitCode=2;
 }else{
  console.log(JSON.stringify({kind:'configuration-only',...status},null,2));
  if(required.some(key=>!status[key as keyof typeof status]))process.exitCode=1;
 }
}
