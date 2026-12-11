import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCloudflarePlan,tryPlanWithFallback,CF_MODEL} from '../server/cloudflare-plan.mjs';
import {BRANCH,createCloudflarePreviewHandler} from '../api/pip-cloudflare-preview.mjs';
const env={CLOUDFLARE_ACCOUNT_ID:'0'.repeat(32),CLOUDFLARE_API_TOKEN:'synthetic-token',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:BRANCH};
const draft={destination:'Tokyo',budget:30000,currency:'JPY',days:[1,2].map(()=>({items:[{title:'Visit a park',time:'09:00',category:'Visit',estimate:null}]}))};
const response=result=>({ok:true,json:async()=>({success:true,result})});
test('Cloudflare uses fixed model, no tools and a schema; validates both supported output formats',async()=>{
 const payloads=[{response:JSON.stringify(draft)},{output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(draft)}]}]}];
 for(const p of payloads){
  const x=await createCloudflarePlan('Synthetic fixture',{env,fetchImpl:async(url,req)=>{
   assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/ai/run/'+CF_MODEL);
   const body=JSON.parse(req.body);assert.equal(body.tools,undefined);assert.equal(body.response_format.type,'json_schema');
   return response(p);
  }});
  assert.equal(x.days.length,2);assert.equal(x.days[0].items[0].estimate,null);
 }
});
test('rejects invalid JSON and propagates Cloudflare rate limit',async()=>{
 for(const [fetchImpl,status] of [[async()=>response({response:'not JSON'}),422],[async()=>({ok:false,status:429}),429]])await assert.rejects(createCloudflarePlan('Synthetic fixture',{env,fetchImpl}),e=>e.status===status);
});
test('a valid primary never calls backup; an invalid draft tries backup once',async()=>{
 let fallback=0;
 const backup=async()=>{fallback++;return draft;};
 assert.equal((await tryPlanWithFallback({primary:async()=>draft,backup})).provider,'cloudflare');
 assert.equal(fallback,0);
 assert.equal((await tryPlanWithFallback({primary:async()=>null,backup})).provider,'openrouter');
 assert.equal(fallback,1);
});
test('private fixture route rejects arbitrary text and fails closed on production',async()=>{
 let calls=0;const run=async()=>{calls++;return draft;};
 const req=(handler,query)=>{let code;return handler({method:'GET',query},{setHeader(){},status(x){code=x;return this;},json(data){return {code,data};}});};
 assert.equal((await req(createCloudflarePreviewHandler({env:{...env,VERCEL_ENV:'production'},run}),{fixture:'plan-en'})).code,404);
 const h=createCloudflarePreviewHandler({env,run});
 assert.equal((await req(h,{fixture:'plan-en',text:'never transmit'})).code,400);
 assert.equal(calls,0);
 assert.equal((await req(h,{fixture:'plan-zh'})).data.canSaveAndReopen,true);
});
