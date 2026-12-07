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
