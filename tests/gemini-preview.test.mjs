import test from 'node:test';
import assert from 'node:assert/strict';
import {BRANCH,MODEL,createGeminiPreviewHandler,runGeminiFixture} from '../server/gemini-preview.mjs';
const fixtureDraft={destination:'Tokyo',budget:30000,currency:'JPY',days:[1,2].map(()=>({items:[{title:'Visit a park',time:'09:00',category:'Visit',estimate:null}]}))};
const answer=parts=>({ok:true,json:async()=>({candidates:[{content:{parts}}]})});
async function request(handler,query={},method='GET'){
 const result={};const res={setHeader(){},status(x){result.status=x;return this;},json(data){result.data=data;return this;}};
 await handler({method,query},res);return result;
}
test('preview accepts fixed fixtures only and production cannot call Gemini',async()=>{
 let calls=0;
 const run=async f=>{calls++;return {fixture:f};};
 const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:BRANCH,GEMINI_API_KEY:'fixture-only'};
 for(const bad of [{...env,VERCEL_ENV:'production'},{...env,VERCEL_GIT_COMMIT_REF:'main'},{}]){
  assert.equal((await request(createGeminiPreviewHandler({env:bad,run}),{fixture:'weather'})).status,404);
 }
 const handle=createGeminiPreviewHandler({env,run});
 for(const q of [{fixture:'weather',arbitrary:'must never be passed'},{fixture:['weather']},{fixture:'unknown'}])assert.equal((await request(handle,q)).status,400);
 assert.equal((await request(handle,{fixture:'weather'},'POST')).status,405);
 assert.equal(calls,0);
 assert.deepEqual((await request(handle,{fixture:'weather'})).data,{fixture:'weather'});
 assert.equal(calls,1);
});
test('weather retains Gemini thought signatures and answers only after real tool data',async()=>{
 let sent=0;
 const x=await runGeminiFixture('weather',{key:'fixture-only',getForecast:async p=>{assert.equal(p.label,'Tokyo');return {current:{temperature:18.2,code:3}};},fetchImpl:async(url,request)=>{
  assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/'+MODEL+':generateContent');const body=JSON.parse(request.body);
  assert.equal(request.headers['x-goog-api-key'],'fixture-only');assert.equal(body.tools[0].functionDeclarations.length,1);
  if(sent++===0)return answer([{functionCall:{name:'get_forecast',args:{},id:'call1'},thoughtSignature:'opaque'}]);
  assert.equal(body.contents[1].parts[0].thoughtSignature,'opaque');
  assert.deepEqual(body.contents[2].parts[0].functionResponse,{name:'get_forecast',id:'call1',response:{temperatureC:18.2,weatherCode:3}});
  return answer([{text:'Tokyo is overcast and currently 18°C.'}]);
 }});
 assert.equal(x.weatherToolUsed,true);assert.equal(sent,2);
});
test('English and Mandarin validate and reopen drafts through the existing Pip storage code',async()=>{
 for(const f of ['plan-en','plan-zh']){
  const x=await runGeminiFixture(f,{key:'fixture-only',fetchImpl:async(_,opts)=>{
   const b=JSON.parse(opts.body);assert.equal(b.generationConfig.responseMimeType,'application/json');assert.equal(b.tools,undefined);
   return answer([{text:JSON.stringify(fixtureDraft)}]);
  }});
  assert.equal(x.canSaveAndReopen,true);assert.equal(x.draft.days.length,2);
 }
});
test('provider refusal yields a non-secret outcome without using paid tools',async()=>{
 const fail=async()=>({ok:false,status:429});
 await assert.rejects(runGeminiFixture('plan-en',{key:'fixture-only',fetchImpl:fail}),e=>e.status===429&&e.code==='google_429');
});

test('five fixed city fixtures keep each city, currency and budget with no public or free-form input',async()=>{
 const cases=[
  ['plan-au','Melbourne','AUD',300],['plan-nz','Auckland','NZD',320],['plan-sg','Singapore','SGD',240],
  ['plan-my','Kuala Lumpur','MYR',600],['plan-th','Bangkok','THB',4500]
 ];
 for(const [fixture,city,currency,budget] of cases){
  const fake={...fixtureDraft,destination:city,currency,budget};
  const result=await runGeminiFixture(fixture,{key:'fixture-only',fetchImpl:async(_, opts)=>{
   const body=JSON.parse(opts.body),input=body.contents[0].parts[0].text;
   assert.ok(input.includes(city)&&input.includes(currency+' '+budget));assert.equal(body.tools,undefined);
   return answer([{text:JSON.stringify(fake)}]);
  }});
  assert.equal(result.canSaveAndReopen,true);
  await assert.rejects(runGeminiFixture(fixture,{key:'fixture-only',fetchImpl:async()=>answer([{text:JSON.stringify({...fake,destination:'Wrong city'})}])}),e=>e.code==='fixture_rules_failed');
 }
 const run=async f=>({fixture:f});const base={GEMINI_API_KEY:'fixture-only',VERCEL_GIT_COMMIT_REF:BRANCH};
 assert.equal((await request(createGeminiPreviewHandler({env:{...base,VERCEL_ENV:'production'},run}),{fixture:'plan-au'})).status,404);
 assert.equal((await request(createGeminiPreviewHandler({env:{...base,VERCEL_ENV:'preview'},run}),{fixture:'plan-au',prompt:'never sent'})).status,400);
});
