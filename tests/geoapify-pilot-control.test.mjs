import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {handlerFor} from '../api/geoapify-pilot-control.mjs';
const token='9'.repeat(64);
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation',
 VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),GEOAPIFY_CONTROL_COMMIT:'a'.repeat(40),GEOAPIFY_PREVIEW_PILOT_ENABLED:'true',
 GEOAPIFY_CONTROL_HASH_8:createHash('sha256').update(token).digest('hex')};
const host='wander-git-quality-unified-remediation-tracymakers-projects.vercel.app';
const baseline={step:8,total:8,routing:7,geocoding:1,token};
const next=()=>new Date('2026-12-20T08:00Z');
async function invoke({envPatch={},fields={},headers={},clock=next,method='POST'}={}){
 let calls=[];const runner=async (e,_,emit)=>{calls.push(e);emit('WANDER_GEO_PILOT '+JSON.stringify({step:8,route:'verified',settled:true}));};
 const res={headers:{},setHeader(k,v){this.headers[k]=v},status(code){this.code=code;return this},json(x){this.body=x;return this},send(x){this.body=x;return this}};
 await handlerFor({...env,...envPatch},runner,clock)({method,url:'/api/geoapify-pilot-control',headers:{host,origin:'https://'+host,'content-type':'application/json',...headers},body:{...baseline,...fields}},res);
 return {res,calls};
}
test('runtime only admits the approved pair and returns a sanitized receipt',async()=>{
 const {res,calls}=await invoke();assert.equal(res.code,200);assert.equal(calls.length,1);
 assert.equal(calls[0].GEOAPIFY_PILOT_STEP,'8');assert.equal(calls[0].GEOAPIFY_PILOT_OBSERVED_CREDITS,'8');
 assert.deepEqual(JSON.parse(calls[0].GEOAPIFY_PILOT_PUBLIC_PINS),[[51.5008255,-0.1160102],[51.4964677,-0.1114574]]);
 assert.deepEqual(res.body,{step:8,route:'verified',settled:true});
});
test('wrong token, stale count or extra fields never call the runner',async()=>{
 for(const fields of [{token:'8'.repeat(64)},{routing:6},{total:7},{geocoding:0},{step:7},{step:9},{points:[[0,0],[1,1]]}]){
  const {res,calls}=await invoke({fields});assert.equal(res.code,403);assert.equal(calls.length,0);
 }
});
test('different host, commit, branch, day and production never call the runner',async()=>{
 for(const input of [{headers:{host:'example.com'}},{clock:()=>new Date('2026-12-21T08:00Z')},
  ...[{VERCEL_ENV:'production'},{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{GEOAPIFY_PREVIEW_ROUTING_ENABLED:'true'}].map(envPatch=>({envPatch}))]){
  const {res,calls}=await invoke(input);assert.equal(res.code,404);assert.equal(calls.length,0);
 }
});
test('GET only renders controls; cross-origin POST is denied',async()=>{
 const a=await invoke({method:'GET'}),b=await invoke({headers:{origin:'https://elsewhere.example'}});
 assert.equal(a.res.code,200);assert.equal(a.calls.length,0);assert.ok(a.res.headers['Content-Security-Policy']);
 assert.ok(!a.res.body.includes(token));assert.equal(b.res.code,403);assert.equal(b.calls.length,0);
});
