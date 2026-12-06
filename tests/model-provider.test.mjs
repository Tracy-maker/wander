import {test} from 'node:test';
import assert from 'node:assert/strict';
import {modelConfig,createModelCompletion} from '../server/model-provider.mjs';
import {runTravelAgent} from '../server/travel-agent.mjs';
test('only the designated free GLM model is allowed',()=>{
 assert.equal(modelConfig({}),null);
 assert.equal(modelConfig({AGENT_PROVIDER:'openai',OPENAI_API_KEY:'fake',OPENAI_MODEL:'mock'}),null);
 assert.equal(modelConfig({AGENT_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'fake',ZHIPU_API_KEY:'fake'}),null);
 assert.equal(modelConfig({AGENT_PROVIDER:'qwen',DASHSCOPE_API_KEY:'fake'}),null);
 assert.equal(modelConfig({ZHIPU_API_KEY:'fake',GLM_MODEL:'glm-4.7-flashx'}),null);
 assert.equal(modelConfig({ZHIPU_API_KEY:'fake'}).model,'glm-4.7-flash');
});
test('free GLM adapter sends only local travel tools and receives verified tool result',async()=>{
 let n=0;
 const complete=createModelCompletion({env:{ZHIPU_API_KEY:'test-only'},fetchImpl:async(url,options)=>{
  assert.equal(url,'https://open.bigmodel.cn/api/paas/v4/chat/completions');
  assert.equal(options.headers.Authorization,'Bearer test-only');assert.equal(options.redirect,'error');
  const body=JSON.parse(options.body);assert.equal(body.model,'glm-4.7-flash');assert.equal(body.max_tokens,900);
  assert.deepEqual(body.thinking,{type:'disabled'});assert.equal(body.store,undefined);
  assert.ok(body.tools.every(tool=>tool.type==='function'));
  if(++n===1)return Response.json({choices:[{message:{tool_calls:[{id:'t1',type:'function',function:{name:'get_city_time',arguments:'{"city":"Tokyo"}'}}]}}]});
  assert.equal(body.messages.at(-1).role,'tool');assert.match(body.messages.at(-1).content,/09:00/);
  return Response.json({choices:[{message:{content:'It is 09:00 in Tokyo.'}}]});
 }});
 assert.equal((await runTravelAgent({question:'Tokyo time?'},{complete,handlers:{get_city_time:async()=>({time:'09:00'})}})).answer,'It is 09:00 in Tokyo.');
});
test('no key and rate limit do not trigger a fallback or paid request',async()=>{
 const noKey=createModelCompletion({env:{},fetchImpl:()=>{throw Error('must not call');}});await assert.rejects(noKey([],[]),e=>e.status===503);
 let calls=0;const down=createModelCompletion({env:{ZHIPU_API_KEY:'fake'},fetchImpl:async()=>{calls++;return new Response('',{status:429});}});await assert.rejects(down([],[]),e=>e.status===429&&e.code==='PROVIDER_LIMIT');assert.equal(calls,1);
});

test('international GLM uses only the international key and free endpoint',async()=>{assert.equal(modelConfig({AGENT_PROVIDER:'glm-global',ZHIPU_API_KEY:'domestic'}),null);assert.equal(modelConfig({AGENT_PROVIDER:'glm',ZAI_API_KEY:'international'}),null);assert.equal(modelConfig({AGENT_PROVIDER:'glm-global',ZAI_API_KEY:'international',GLM_MODEL:'glm-4.7-flashx'}),null);const complete=createModelCompletion({env:{AGENT_PROVIDER:'glm-global',ZAI_API_KEY:'international',ZHIPU_API_KEY:'domestic'},fetchImpl:async(url,opts)=>{assert.equal(url,'https://api.z.ai/api/paas/v4/chat/completions');assert.equal(opts.headers.Authorization,'Bearer international');assert.equal(JSON.parse(opts.body).model,'glm-4.7-flash');return Response.json({choices:[{message:{content:'Hello, traveler!'}}]});}});assert.equal((await complete([],[])).content,'Hello, traveler!');});
