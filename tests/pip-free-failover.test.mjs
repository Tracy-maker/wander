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
 await assert.rejects(pipFreeCompletion(messages,[],undefined,{env,fetchImpl:async()=>{calls++;return new Response(null,{status:429});}}),e=>e.status===429&&e.code===undefined);
 assert.equal(calls,2);
});

test('warm primary honors a rate limit without retrying; eligible chat uses only its existing free backup',async()=>{
 let time=1000, limited=true;
 const calls=[];
 const fetchImpl=async(url)=>{const primary=url.includes('openrouter.ai');calls.push(primary?'primary':'backup');
  if(primary&&limited)return new Response(null,{status:429,headers:{'Retry-After':'120'}});
  return primary?primaryAnswer():answer();
 };
 const opts={env,fetchImpl,now:()=>time};
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Backup response');
 time+=119_999;
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Backup response');
 await assert.rejects(pipFreeCompletion([{role:'user',content:'My email is user@example.com'}],[],undefined,opts),e=>e.status===429);
 limited=false;
 time++;
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Primary response');
 assert.deepEqual(calls,['primary','backup','backup','primary']);
});

test('both cooled providers skip the network and recover without losing privacy gates',async()=>{
 let time=1000, failures=true;
 const calls=[];
 const fetchImpl=async(url)=>{const primary=url.includes('openrouter.ai');calls.push(primary?'primary':'backup');
  return failures?new Response(null,{status:429,headers:{'Retry-After':'10'}}):primaryAnswer();
 };
 const opts={env,fetchImpl,now:()=>time};
 await assert.rejects(pipFreeCompletion(messages,[],undefined,opts),e=>e.status===429);
 await assert.rejects(pipFreeCompletion(messages,[],undefined,opts),e=>e.status===429);
 assert.deepEqual(calls,['primary','backup']);
 failures=false; time+=10_000;
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Primary response');
 assert.deepEqual(calls,['primary','backup','primary']);
});

test('a provider timeout pauses only that provider; no timeout pause for caller abort',async()=>{
 const keepAlive=setInterval(()=>{},1000);
 try{
  let time=1000,count=0;
  const fetchImpl=async(url,opts)=>{if(!url.includes('openrouter.ai'))return answer();
   if(++count===1)return new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(opts.signal.reason),{once:true}));
   return primaryAnswer();
  };
  const opts={env,fetchImpl,primaryMs:10,now:()=>time};
  assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Backup response');
  assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Backup response');
  assert.equal(count,1);
  time+=8000;
  assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Primary response');
  const controller=new AbortController();let calls=0;
  const canceledFetch=async()=>{if(++calls===1)controller.abort();return primaryAnswer();};
  await assert.rejects(pipFreeCompletion(messages,[],controller.signal,{...opts,fetchImpl:canceledFetch}),{name:'AbortError'});
  assert.equal((await pipFreeCompletion(messages,[],undefined,{...opts,fetchImpl:canceledFetch})).content,'Primary response');
  assert.equal(calls,2);
 }finally{clearInterval(keepAlive);}
});

test('Workers AI quota exhaustion suppresses calls until UTC midnight and preserves retry evidence',async()=>{
 let time=Date.UTC(2026,11,16,23,58), cloudCalls=0;
 const fetchImpl=async(url)=>{
  if(url.includes('openrouter.ai'))return new Response(null,{status:429});
  if(++cloudCalls===1)return Response.json({success:false,errors:[{code:3036}]},{status:429});
  return answer();
 };
 const options={env,fetchImpl,now:()=>time};
 await assert.rejects(pipFreeCompletion(messages,[],undefined,options),e=>e.status===429&&e.retryAfterMs===120000&&e.code==='free_quota_paused');
 time+=60_000;
 await assert.rejects(pipFreeCompletion(messages,[],undefined,options),e=>e.status===429&&e.retryAfterMs===60000&&e.code==='free_quota_paused');
 assert.equal(cloudCalls,1);
 time+=60_000;
 assert.equal((await pipFreeCompletion(messages,[],undefined,options)).content,'Backup response');
 assert.equal(cloudCalls,2);
});

test('credentialed AI requests never follow redirects or resend the body to a different URL',async()=>{
 const calls=[];
 const fetchImpl=async(url,options)=>{
  calls.push(url);
  assert.equal(options.redirect,'manual');
  return new Response(null,{status:307,headers:{Location:'https://unapproved.example/inference'}});
 };
 await assert.rejects(pipFreeCompletion(messages,[],undefined,{env,fetchImpl}),e=>e.upstreamStatus===307);
 assert.deepEqual(calls,['https://openrouter.ai/api/v1/chat/completions']);
 calls.length=0;
 await assert.rejects(pipFreeCompletion(messages,[],undefined,{env,fetchImpl:async(url,options)=>{
  if(url.startsWith('https://openrouter.ai/'))return new Response(null,{status:503});
  return fetchImpl(url,options);
 }}),e=>e.status===502);
 assert.deepEqual(calls,['https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/ai/run/@cf/openai/gpt-oss-20b']);
});

test('daily quota error envelope suppresses further backup requests even when wrapped in HTTP 200',async()=>{
 let now=Date.parse('2026-12-17T23:59:30Z'),cloudCalls=0;
 const fetchImpl=async(url)=>{
  if(url.startsWith('https://openrouter.ai/'))return new Response(null,{status:503});
  if(++cloudCalls===1)return Response.json({success:false,errors:[{code:3036}],result:{response:'not a valid answer'}});
  return Response.json({success:true,result:{response:'Backup response'}});
 };
 const opts={env,fetchImpl,now:()=>now};
 await assert.rejects(pipFreeCompletion(messages,[],undefined,opts),e=>e.status===429&&e.retryAfterMs===30000&&e.code==='free_quota_paused');
 now+=20000;
 await assert.rejects(pipFreeCompletion(messages,[],undefined,opts),e=>e.status===429&&e.retryAfterMs===10000&&e.code==='free_quota_paused');
 assert.equal(cloudCalls,1);
 now+=10000;
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Backup response');
 assert.equal(cloudCalls,2);
});

test('OpenRouter HTTP 200 quota envelope discards partial drafts and cools primary before the existing backup',async()=>{
 const calls=[];
 const fetchImpl=async(url)=>{
  const primary=url.startsWith('https://openrouter.ai/');
  calls.push(primary?'primary':'backup');
  return primary?Response.json({choices:[{message:{content:'Not a usable partial draft'},error:{code:429}}]},{headers:{'Retry-After':'45'}}):answer();
 };
 const opts={env,fetchImpl,now:()=>0};
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Backup response');
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Backup response');
 assert.deepEqual(calls,['primary','backup','backup']);
});

test('OpenRouter error envelopes never forward partial output or fail credit/auth errors over',async()=>{
 for(const code of [401,'402',403,'unexpected']){
  const calls=[];
  const fetchImpl=async(url)=>{
   calls.push(url);
   return Response.json({error:{code},choices:[{message:{content:'Discard this partial answer'}}]});
  };
  await assert.rejects(pipFreeCompletion(messages,[],undefined,{env,fetchImpl}),e=>e.upstreamStatus===(code==='unexpected'?422:Number(code)));
  assert.deepEqual(calls,['https://openrouter.ai/api/v1/chat/completions']);
 }
});

test('planning leaves separate sequential deadlines and identical free plan token room',async(t)=>{
 const timers=[],calls=[];
 t.mock.method(AbortSignal,'timeout',ms=>{const controller=new AbortController();timers.push({ms,controller});return controller.signal;});
 const result=await pipFreeCompletion(messages,[],undefined,{env,intent:'itinerary',fetchImpl:async(url,options)=>{
  const body=JSON.parse(options.body);
  calls.push(body.max_tokens);
  if(url.includes('openrouter.ai')){
   assert.deepEqual(body.provider.max_price,{prompt:0,completion:0,request:0});
   timers.at(-1).controller.abort(new DOMException('fixture delay','TimeoutError'));
   throw options.signal.reason;
  }
  assert.equal(calls.length,2,'Cloudflare starts only after primary failure');
  return answer();
 }});
 assert.equal(result.content,'Backup response');assert.deepEqual(timers.map(t=>t.ms),[14000,18000]);assert.deepEqual(calls,[3000,3000]);
});

test('backup daily allowance cannot hide the independent primary recovery window',async()=>{
 let time=1000,calls=[];
 const fetchImpl=async(url)=>{
  if(url.includes('openrouter.ai')){calls.push('primary');return time===1000?new Response(null,{status:429,headers:{'Retry-After':'5'}}):primaryAnswer();}
  calls.push('backup');return Response.json({success:false,errors:[{code:3036}]},{status:429});
 };
 const opts={env,fetchImpl,now:()=>time};
 await assert.rejects(pipFreeCompletion(messages,[],undefined,opts),e=>e.code==='free_quota_paused'&&e.primaryRetryAfterMs===5000&&e.retryAfterMs>5000);
 time+=5000;
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'Primary response');
 assert.deepEqual(calls,['primary','backup','primary']);
});

test('a protected exact branch backup witness uses a real adapter route, never sends primary, and cannot affect Production',async()=>{
 const ref='quality/pip-production-recovery',calls=[];
 const preview={...env,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:ref,PIP_APPROVED_PREVIEW_REF:ref,PIP_PREVIEW_BACKUP_WITNESS:'true'};
 const fetchImpl=async(url)=>{calls.push(url.includes('openrouter.ai')?'primary':'backup');return url.includes('openrouter.ai')?primaryAnswer():answer();};
 assert.equal((await pipFreeCompletion(messages,[],undefined,{env:preview,fetchImpl,intent:'itinerary'})).content,'Backup response');
 assert.deepEqual(calls,['backup']);
 calls.length=0;
 assert.equal((await pipFreeCompletion(messages,[],undefined,{env:{...preview,VERCEL_ENV:'production'},fetchImpl,intent:'itinerary'})).content,'Primary response');
 assert.deepEqual(calls,['primary']);
 calls.length=0;
 assert.equal((await pipFreeCompletion(messages,[],undefined,{env:{...preview,VERCEL_GIT_COMMIT_REF:'other'},fetchImpl,intent:'itinerary'})).content,'Primary response');
 assert.deepEqual(calls,['primary']);
});

test('complete draft requests enable Workers AI JSON mode and normalize structured response objects',async()=>{
 const payload={destination:'Osaka, Japan',budget:300,currency:'AUD',days:[{items:[{title:'Museum',time:'10:00',category:'Sightseeing',estimate:null}]}]};
 const calls=[];
 const result=await pipFreeCompletion(messages,[],undefined,{env,intent:'itinerary-draft',fetchImpl:async(url,opts)=>{
  calls.push(url);
  if(url.includes('openrouter.ai'))return new Response(null,{status:503});
  assert.deepEqual(JSON.parse(opts.body).response_format,{type:'json_object'});
  return Response.json({success:true,result:{response:payload}});
 }});
 assert.deepEqual(JSON.parse(result.content),payload);assert.equal(calls.length,2);
});

test('draft-only adaptive routing uses identical application validation, temporarily skips repeated bad primary and recovers',async()=>{
 const {runTravelAgent}=await import('../server/travel-agent.mjs');
 const question='Draft a 2-day trip to Melbourne, Australia, starting 2027-03-20 for 1 adult, total budget AUD 300, Balanced, museums and parks.';
 const valid={destination:'Melbourne, Australia',budget:300,currency:'AUD',startDate:'2027-03-20',days:[{items:[{title:'Museum visit',time:'10:00',category:'Sightseeing',estimate:null}]},{items:[{title:'Park walk',time:'10:00',category:'Sightseeing',estimate:null}]}]};
 let time=1000,primaryValid=false,backupValid=true;
 const calls=[];
 const fetchImpl=async(url,opts)=>{
  const primary=url.includes('openrouter.ai');calls.push(primary?'primary':'backup');
  const body=JSON.parse(opts.body);
  if(primary){
   assert.deepEqual(body.provider.max_price,{prompt:0,completion:0,request:0});
   return Response.json({choices:[{message:{content:primaryValid?JSON.stringify(valid):JSON.stringify({...valid,days:[valid.days[0]]})}}]});
  }
  assert.match(url,/@cf\/openai\/gpt-oss-20b$/);
  assert.equal(body.response_format.type,'json_object');
  return Response.json({success:true,result:{response:backupValid?valid:'I cannot produce a complete draft.'}});
 };
 const run=()=>runTravelAgent({question},{complete:(m,t,s,intent,acceptDraft)=>pipFreeCompletion(m,t,s,{env,intent,acceptDraft,fetchImpl,now:()=>time})});
 for(let i=0;i<2;i++){const r=await run();assert.equal(r.itinerary?.days.length,2);time+=1000;}
 assert.deepEqual(calls,['primary','backup','primary','backup']);
 calls.length=0;
 assert.equal((await run()).itinerary?.days.length,2);assert.deepEqual(calls,['backup'],'skip unhealthy primary only after validated fallback evidence');
 calls.length=0;
 await pipFreeCompletion(messages,[],undefined,{env,fetchImpl,now:()=>time});assert.deepEqual(calls,['primary'],'ordinary chat keeps original provider order');
 calls.length=0;backupValid=false;primaryValid=true;
 assert.equal((await run()).itinerary?.days.length,2);assert.deepEqual(calls,['backup','primary'],'backup underperformance gives primary one bounded chance');
 calls.length=0;
 assert.equal((await run()).itinerary?.days.length,2);assert.deepEqual(calls,['primary'],'valid primary restores default immediately');
});

test('draft routing preference requires validated backup and expires; no preference for unsupported/private requests',async()=>{
 let time=1000,backupValid=false,primaryValid=false;
 const calls=[];
 const fetchImpl=async(url)=>{const primary=url.includes('openrouter.ai');calls.push(primary?'primary':'backup');return primary?Response.json({choices:[{message:{content:primaryValid?'valid':'invalid'}}]}):Response.json({success:true,result:{response:backupValid?'valid':'invalid'}});};
 const opts={env,intent:'itinerary-draft',acceptDraft:r=>r?.content==='valid',fetchImpl,now:()=>time};
 for(let i=0;i<2;i++){assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'invalid');time+=1000;}
 assert.deepEqual(calls,['primary','backup','primary','backup']);
 backupValid=true;calls.length=0;
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'valid');assert.deepEqual(calls,['primary','backup']);
 calls.length=0;assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'valid');assert.deepEqual(calls,['backup']);
 calls.length=0;await pipFreeCompletion([{role:'user',content:'user@example.com'}],[],undefined,opts);assert.deepEqual(calls,['primary'],'privacy gate overrides adaptive preference');
 calls.length=0;time+=120_001;primaryValid=true;assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'valid');assert.deepEqual(calls,['primary'],'temporary preference expires');
});

test('preferred backup quota failure never retries Cloudflare or blocks available free primary',async()=>{
 let time=1000,failBackup=false,primaryValid=false;
 const calls=[];
 const fetchImpl=async(url)=>{const p=url.includes('openrouter.ai');calls.push(p?'primary':'backup');return p?Response.json({choices:[{message:{content:primaryValid?'valid':'invalid'}}]}):failBackup?Response.json({success:false,errors:[{code:3036}]},{status:429}):Response.json({success:true,result:{response:'valid'}});};
 const opts={env,intent:'itinerary-draft',acceptDraft:r=>r?.content==='valid',fetchImpl,now:()=>time};
 for(let i=0;i<2;i++){await pipFreeCompletion(messages,[],undefined,opts);time+=1000;}
 calls.length=0;failBackup=true;primaryValid=true;
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'valid');assert.deepEqual(calls,['backup','primary']);
 calls.length=0;assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'valid');assert.deepEqual(calls,['primary']);
});

test('two actual timeout-shaped fixture failures learn a bounded draft preference without poisoning ordinary chat',async(t)=>{
 const timers=[],calls=[];
 let now=1000;
 t.mock.method(AbortSignal,'timeout',ms=>{const controller=new AbortController();timers.push({ms,controller});return controller.signal;});
 const fetchImpl=async(url)=>{
  const p=url.includes('openrouter.ai');calls.push(p?'primary':'backup');
  if(p&&calls.length<=3){timers.at(-1).controller.abort(new DOMException('fixture timeout','TimeoutError'));throw timers.at(-1).controller.signal.reason;}
  return p?Response.json({choices:[{message:{content:'valid'}}]}):Response.json({success:true,result:{response:'valid'}});
 };
 const opts={env,intent:'itinerary-draft',acceptDraft:r=>r?.content==='valid',now:()=>now,fetchImpl};
 for(let i=0;i<2;i++){assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'valid');now+=8001;}
 assert.deepEqual(calls,['primary','backup','primary','backup']);
 assert.equal((await pipFreeCompletion(messages,[],undefined,opts)).content,'valid');
 assert.deepEqual(calls,['primary','backup','primary','backup','backup']);
 assert.deepEqual(timers.map(t=>t.ms),[14000,18000,14000,18000,18000]);
 await pipFreeCompletion(messages,[],undefined,{env,now:()=>now,fetchImpl});
 assert.equal(calls.at(-1),'primary');
});
