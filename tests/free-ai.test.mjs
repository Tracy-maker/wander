import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FREE_MODEL,FREE_ROUTER,isAgentConfigured,openRouterCompletion} from '../server/free-ai.mjs';
const env={OPENROUTER_API_KEY:'mock-only',OPENROUTER_MODEL:FREE_MODEL};
test('only approved free model is accepted',async()=>{
 for(const invalid of [{},{...env,OPENROUTER_MODEL:'openai/gpt-oss-20b'},{...env,OPENROUTER_MODEL:'openrouter/auto'}]){
  assert.equal(isAgentConfigured(invalid),false);
  await assert.rejects(openRouterCompletion([],[],undefined,{env:invalid,fetchImpl:()=>assert.fail('No network allowed')}),e=>e.status===503);
 }
});
test('request is pinned to the free model with zero price ceiling and tools',async()=>{
 const tools=[{type:'function',function:{name:'get_forecast',parameters:{type:'object'}}}];
 const out=await openRouterCompletion([],tools,undefined,{env,fetchImpl:async(url,options)=>{
  assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
  const body=JSON.parse(options.body);
  assert.equal(body.model,FREE_MODEL);assert.deepEqual(body.provider.max_price,{prompt:0,completion:0,request:0});
  assert.equal(body.provider.allow_fallbacks,true);assert.equal(body.provider.require_parameters,true);
  assert.deepEqual(body.tools,tools);assert.equal(options.headers.Authorization,'Bearer mock-only');
  return {ok:true,json:async()=>({choices:[{message:{content:'Pack a coat.'}}]})};
 }});
 assert.equal(out.content,'Pack a coat.');
});
test('rate limit and outage do not retry against other models',async()=>{
 for(const status of [429,401,403]){let calls=0;await assert.rejects(openRouterCompletion([],[],undefined,{env,fetchImpl:async()=>{calls++;return {ok:false,status};}}),e=>e.status===(status===429?429:502));assert.equal(calls,1);}
});

test('404 falls back only to the free router and remembers it for the request',async()=>{const signal=new AbortController().signal,models=[];const fetchImpl=async(url,options)=>{const model=JSON.parse(options.body).model;models.push(model);return model===FREE_MODEL?{ok:false,status:404}:{ok:true,json:async()=>({choices:[{message:{content:'Tokyo time available.'}}]})};};await openRouterCompletion([],[],signal,{env,fetchImpl});await openRouterCompletion([],[],signal,{env,fetchImpl});assert.deepEqual(models,[FREE_MODEL,FREE_ROUTER,FREE_ROUTER]);});

test('transient provider failure gets one free-only fallback',async()=>{let calls=0;await assert.rejects(openRouterCompletion([],[],undefined,{env,fetchImpl:async()=>{calls++;return {ok:false,status:503};}}),e=>e.status===502);assert.equal(calls,2);});

test('ordinary travel chat selects the current pinned free model immediately',async()=>{const messages=[{role:'system',content:'Travel assistant'},{role:'user',content:'Plan a trip'}];let count=0;await openRouterCompletion(messages,[],undefined,{env,fetchImpl:async(url,options)=>{count++;const b=JSON.parse(options.body);assert.equal(b.model,FREE_MODEL);assert.equal(b.provider.sort,'latency');assert.deepEqual(b.provider.max_price,{prompt:0,completion:0,request:0});return {ok:true,json:async()=>({choices:[{message:{content:'Model advice'}}]})};}});assert.equal(count,1);});
test('primary model network error can fall back once to the free router',async()=>{const models=[];await openRouterCompletion([],[],new AbortController().signal,{env,fetchImpl:async(url,options)=>{const model=JSON.parse(options.body).model;models.push(model);if(model===FREE_MODEL)throw Error('Network error');return {ok:true,json:async()=>({choices:[{message:{content:'Model advice'}}]})};}});assert.deepEqual(models,[FREE_MODEL,FREE_ROUTER]);});

test('ordinary chat falls back from the pinned free model to the free router',async()=>{
 const messages=[{role:'system',content:'Travel assistant'},{role:'user',content:"what's your favourite food"}],models=[];
 const result=await openRouterCompletion(messages,[],undefined,{env,fetchImpl:async(url,options)=>{
  const b=JSON.parse(options.body);models.push(b.model);assert.deepEqual(b.provider.max_price,{prompt:0,completion:0,request:0});
  if(b.model===FREE_MODEL)return {ok:false,status:504};
  return {ok:true,json:async()=>({choices:[{message:{content:'I would pick dumplings!'}}]})};
 }});
 assert.deepEqual(models,[FREE_MODEL,FREE_ROUTER]);assert.match(result.content,/dumplings/);
});
test('router timeout falls back within a per-attempt deadline',async()=>{
 const keepAlive=setInterval(()=>{},1000);const models=[];
 try{
  const result=await openRouterCompletion([{role:'system',content:'Pip'},{role:'user',content:'Hello there'}],[],undefined,{env,attemptTimeoutMs:20,fetchImpl:async(url,options)=>{
   const model=JSON.parse(options.body).model;models.push(model);
   if(model===FREE_MODEL)return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true}));
   return {ok:true,json:async()=>({choices:[{message:{content:'Hello!'}}]})};
  }});
  assert.equal(result.content,'Hello!');assert.deepEqual(models,[FREE_MODEL,FREE_ROUTER]);
 }finally{clearInterval(keepAlive);}
});
test('parent cancellation never starts a second provider',async()=>{
 const controller=new AbortController();let calls=0;
 await assert.rejects(openRouterCompletion([],[],controller.signal,{env,fetchImpl:async()=>{calls++;controller.abort();throw controller.signal.reason;}}),e=>e.name==='AbortError');
 assert.equal(calls,1);
});
test('empty provider answer gets one free-only fallback',async()=>{
 let calls=0;const result=await openRouterCompletion([],[],undefined,{env,fetchImpl:async()=>({ok:true,json:async()=>({choices:[{message:{content:++calls===1?'':'Hello!'}}]})})});
 assert.equal(calls,2);assert.equal(result.content,'Hello!');
});

test('legacy deployment configuration does not call the retired model',async()=>{
 const models=[];const legacy={...env,OPENROUTER_MODEL:'openai/gpt-oss-20b:free'};
 assert.equal(isAgentConfigured(legacy),true);
 await openRouterCompletion([{role:'system',content:'Pip'},{role:'user',content:'but i am blue'}],[],undefined,{env:legacy,fetchImpl:async(url,options)=>{const body=JSON.parse(options.body);models.push(body.model);assert.deepEqual(body.provider.max_price,{prompt:0,completion:0,request:0});return {ok:true,json:async()=>({choices:[{message:{content:"Sorry you're feeling down. Want to talk about it?"}}]})};}});
 assert.deepEqual(models,[FREE_MODEL]);
});

test('only an explicit unified Preview itinerary chooses the zero-price non-collecting alternative',async t=>{
 const alternative='google/gemma-4-26b-a4b-it:free';
 const preview={...env,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation',PIP_PREVIEW_FREE_ITINERARY_MODEL:alternative};
 const cases=[
  {input:preview,intent:'itinerary',expected:[alternative,FREE_MODEL]},
  {input:{...preview,VERCEL_ENV:'production'},intent:'itinerary',expected:[FREE_MODEL,FREE_ROUTER]},
  {input:{...preview,VERCEL_GIT_COMMIT_REF:'other'},intent:'itinerary',expected:[FREE_MODEL,FREE_ROUTER]},
  {input:{...preview,PIP_PREVIEW_FREE_ITINERARY_MODEL:'openrouter/auto'},intent:'itinerary',expected:[FREE_MODEL,FREE_ROUTER]},
  {input:preview,intent:undefined,expected:[FREE_MODEL,FREE_ROUTER]},
 ];
 const deadlines=[];
 t.mock.method(AbortSignal,'timeout',ms=>{const controller=new AbortController();deadlines.push({ms,controller});return controller.signal;});
 for(const {input,intent,expected} of cases){
  const models=[],offset=deadlines.length;
  const result=await openRouterCompletion([],[],undefined,{env:input,intent,fetchImpl:async(_url,options)=>{
   const body=JSON.parse(options.body);
   assert.deepEqual(body.provider.max_price,{prompt:0,completion:0,request:0});
   models.push(body.model);
   if(body.model===alternative){
    assert.deepEqual(body.provider.only,['google-ai-studio']);
    assert.equal(body.provider.data_collection,'deny');
   }
   if(models.length===1){deadlines.at(-1).controller.abort(new DOMException('fixture timeout','TimeoutError'));throw options.signal.reason;}
   return {ok:true,json:async()=>({choices:[{message:{content:'Verified test reply.'}}]})};
  }});
  assert.equal(result.content,'Verified test reply.');
  assert.deepEqual(models,expected);
  assert.deepEqual(deadlines.slice(offset).map(d=>d.ms),[10_000,10_000]);
 }
});
