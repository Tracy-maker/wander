import {test} from 'node:test';
import assert from 'node:assert/strict';
import {modelConfig,createModelCompletion} from '../server/model-provider.mjs';
import {runTravelAgent} from '../server/travel-agent.mjs';
test('provider selection is explicit and never falls back to OpenAI when a domestic key is missing',()=>{
 assert.equal(modelConfig({AGENT_PROVIDER:'deepseek',OPENAI_API_KEY:'fake',OPENAI_MODEL:'mock'}),null);
 assert.equal(modelConfig({AGENT_PROVIDER:'unknown',OPENAI_API_KEY:'fake',OPENAI_MODEL:'mock'}),null);
 assert.equal(modelConfig({AGENT_PROVIDER:'qwen',DASHSCOPE_API_KEY:'fake',DASHSCOPE_WORKSPACE_ID:'../evil'}),null);
 assert.equal(modelConfig({AGENT_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'fake'}).model,'deepseek-flash');
 assert.equal(modelConfig({AGENT_PROVIDER:'qwen',DASHSCOPE_API_KEY:'fake',DASHSCOPE_WORKSPACE_ID:'llm-abc'}).url,'https://llm-abc.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions');
});
test('domestic adapters call tools and return a real tool result in the next round',async()=>{
 for(const [provider,key,host] of [['deepseek','DEEPSEEK_API_KEY','api.deepseek.com'],['qwen','DASHSCOPE_API_KEY','dashscope.aliyuncs.com']]){
  let n=0;
  const complete=createModelCompletion({env:{AGENT_PROVIDER:provider,[key]:'test-only'},fetchImpl:async(url,options)=>{
   assert.equal(new URL(url).hostname,host);assert.equal(options.headers.Authorization,'Bearer test-only');assert.equal(options.redirect,'error');
   const body=JSON.parse(options.body);assert.equal(body.max_tokens,900);assert.equal(body.store,undefined);assert.equal(body.tools[0].type,'function');
   if(provider==='deepseek')assert.deepEqual(body.thinking,{type:'disabled'});else assert.equal(body.enable_thinking,false);
   if(++n===1)return Response.json({choices:[{message:{tool_calls:[{id:'t1',type:'function',function:{name:'get_city_time',arguments:'{"city":"Tokyo"}'}}]}}]});
   assert.equal(body.messages.at(-1).role,'tool');assert.match(body.messages.at(-1).content,/09:00/);
   return Response.json({choices:[{message:{content:'It is 09:00 in Tokyo.'}}]});
  }});
  assert.equal((await runTravelAgent({question:'Tokyo time?'},{complete,handlers:{get_city_time:async()=>({time:'09:00'})}})).answer,'It is 09:00 in Tokyo.');
 }
});
test('missing credentials and provider outage are safe',async()=>{
 const noKey=createModelCompletion({env:{AGENT_PROVIDER:'qwen'},fetchImpl:()=>{throw Error('must not call');}});await assert.rejects(noKey([],[]),e=>e.status===503);
 const down=createModelCompletion({env:{AGENT_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'fake'},fetchImpl:async()=>new Response('',{status:429})});await assert.rejects(down([],[]),e=>e.status===502);
});
