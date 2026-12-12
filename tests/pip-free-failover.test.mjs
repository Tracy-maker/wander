import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pipFreeCompletion} from '../server/pip-free-failover.mjs';
const env={OPENROUTER_API_KEY:'synthetic-primary',OPENROUTER_MODEL:'openrouter/free',PIP_CLOUDFLARE_FREE_BACKUP:'true',CLOUDFLARE_ACCOUNT_ID:'0'.repeat(32),CLOUDFLARE_API_TOKEN:'synthetic-backup'};
const messages=[{role:'system',content:'Travel assistant'},{role:'user',content:JSON.stringify({question:'Plan a trip to Osaka',destination:'Osaka',latitude:1,longitude:2})}];
const primaryAnswer=()=>Response.json({choices:[{message:{content:'Primary response'}}]});
const answer=()=>Response.json({success:true,result:{response:'Backup response'}});
test('healthy primary receives the request without contacting backup',async()=>{
 const calls=[];
 const result=await pipFreeCompletion(messages,[],undefined,{env,fetchImpl:async(url,opts)=>{calls.push(url);assert.deepEqual(JSON.parse(opts.body).provider.max_price,{prompt:0,completion:0,request:0});return primaryAnswer();}});
 assert.equal(result.content,'Primary response');assert.equal(calls.length,1);assert.match(calls[0],/^https:\/\/openrouter/);
});
test('provider capacity failure triggers one independent free backup without coordinates',async()=>{
 for(const status of [429,503]){
  const calls=[];
  const result=await pipFreeCompletion(messages,[],undefined,{env,fetchImpl:async(url,opts)=>{
   calls.push(url);
   if(url.includes('openrouter.ai'))return new Response(null,{status});
   assert.match(url,/\/ai\/run\/@cf\/openai\/gpt-oss-20b$/);
   const last=JSON.parse(opts.body).messages.at(-1).content;
   assert.match(last,/Selected destination: Osaka/);assert.doesNotMatch(last,/latitude|longitude/);
   assert.equal(opts.headers.Authorization,'Bearer synthetic-backup');
   return answer();
  }});
  assert.equal(result.content,'Backup response');assert.equal(calls.length,2);
 }
});
test('provider timeout triggers backup but client cancellation never does',async()=>{
 const keepAlive=setInterval(()=>{},1000);
 try{
  const controller=new AbortController();let calls=0;
  const res=await pipFreeCompletion(messages,[],controller.signal,{env,primaryMs:15,fetchImpl:async(url,opts)=>{
   calls++;
   if(url.includes('openrouter.ai'))return new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(opts.signal.reason),{once:true}));
   return answer();
  }});
  assert.equal(res.content,'Backup response');assert.equal(calls,2);
  calls=0;
  await assert.rejects(pipFreeCompletion(messages,[],controller.signal,{env,fetchImpl:async()=>{calls++;controller.abort();return new Response(null,{status:503});}}),{name:'AbortError'});
  assert.equal(calls,1);
 }finally{clearInterval(keepAlive);}
});
test('no cloud backup for disabled route, sensitive text, tool data, or provider configuration errors',async()=>{
 for(const [e,m,t,status] of [[{...env,PIP_CLOUDFLARE_FREE_BACKUP:'false'},messages,[],429],[env,[{role:'user',content:'My email is user@example.com'}],[],429],[env,messages,[{}],429],[env,messages,[],401]]){
  let calls=0;
  await assert.rejects(pipFreeCompletion(m,t,undefined,{env:e,fetchImpl:async(url)=>{calls++;assert.match(url,/^https:\/\/openrouter/);return new Response(null,{status});}}));
  assert.equal(calls,1);
 }
});
test('backup exhaustion fails cleanly rather than using another paid route',async()=>{
 let calls=0;
 await assert.rejects(pipFreeCompletion(messages,[],undefined,{env,fetchImpl:async()=>{calls++;return new Response(null,{status:429});}}),e=>e.status===429);
 assert.equal(calls,2);
});
