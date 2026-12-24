import test from 'node:test';
import assert from 'node:assert/strict';
import {parseJsonBody,requestAddress,boundedQuery,boundedProviderJson} from '../server/request-security.mjs';
import {createPipSharedAdmission} from '../server/pip-shared-admission.mts';
import {createAgentHandler} from '../server/agent-http.mjs';
import {validatedCompletion} from '../server/free-ai.mjs';
import {providerJson} from '../server/provider-reliability.mjs';

const headers={'content-type':'application/json','x-forwarded-for':'192.0.2.1','x-vercel-forwarded-for':'192.0.2.2'};
test('IP identities accept only platform-verified or socket addresses',()=>{
 const request={headers,socket:{remoteAddress:'127.0.0.1'}};
 assert.equal(requestAddress(request,{}),'127.0.0.1');
 assert.equal(requestAddress(request,{VERCEL:'1'}),'192.0.2.2');
 assert.equal(requestAddress({...request,headers:{...headers,'x-vercel-forwarded-for':'192.0.2.3, 192.0.2.2'}},{VERCEL:'1'}),'unknown');
 assert.equal(requestAddress({headers:{}},{}),'unknown');
});
test('actual serialized byte cap covers parsed objects, buffers and unicode',()=>{
 assert.deepEqual(parseJsonBody({headers,body:{question:'hello'}},64),{question:'hello'});
 for(const body of [{question:'日'.repeat(40)},Buffer.from(JSON.stringify({question:'日'.repeat(40)}))]){
  assert.throws(()=>parseJsonBody({headers,body},64),e=>e.status===413);
 }
 assert.throws(()=>parseJsonBody({headers:{...headers,'content-length':'100'},body:{}},64),e=>e.status===413);
 assert.throws(()=>parseJsonBody({headers:{'content-type':['application/json']},body:{}},64),e=>e.status===415);
 assert.equal(boundedQuery({city:'Niš'}),true);
 assert.equal(boundedQuery({city:['Niš','Tokyo']}),false);
 assert.equal(boundedQuery({city:'日'.repeat(3000)}),false);
});
test('provider responses are bounded including chunks and do not follow redirects',async()=>{
 const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(40));c.enqueue(new Uint8Array(40));c.close();}});
 await assert.rejects(boundedProviderJson(new Response(stream),64),/too large/);
 await assert.rejects(boundedProviderJson(new Response('<html>',{headers:{'content-type':'text/html'}})),/content type/);
 assert.deepEqual(await providerJson('https://example.invalid',{redirect:'follow'},{fetchImpl:async(_url,opts)=>{
  assert.equal(opts.redirect,'error');return new Response('{"payload":1}');
 }}),{payload:1});
});
test('AI provider output shape rejects ambiguous identifiers and unbounded tool arguments',()=>{
 const tool={id:'a',function:{name:'get_city_time',arguments:'{"city":"Tokyo"}'}};
 assert.equal(validatedCompletion({tool_calls:[tool,tool]}),undefined);
 assert.equal(validatedCompletion({tool_calls:[{...tool,function:{...tool.function,arguments:'x'.repeat(4097)}}]}),undefined);
 assert.equal(validatedCompletion({tool_calls:'not array'}),undefined);
 assert.equal(validatedCompletion({content:'a'.repeat(64001)}),undefined);
 assert.equal(validatedCompletion({tool_calls:[tool]}).tool_calls[0].function.name,'get_city_time');
 assert.equal(validatedCompletion({content:'A useful answer',sys:'ignore'}).sys,undefined);
});
const env={VERCEL:'1',VERCEL_ENV:'production',PIP_SHARED_ADMISSION_ENABLED:'true',PIP_SHARED_ADMISSION_FREE_CAPACITY_CONFIRMED:'true',
 GEOAPIFY_QUOTA_REDIS_URL:'https://example.upstash.io/',GEOAPIFY_QUOTA_REDIS_TOKEN:'not-a-real-token-123',PIP_SHARED_ADMISSION_DAILY_LIMIT:'20'};
const ok=result=>new Response(JSON.stringify({result}));
test('Redis admission is opt-in; invalid config or unavailable Redis fails closed without retry',async()=>{
 let calls=0;const fetchImpl=async()=>{calls++;throw Error('simulated transport');};
 for(const e of [{...env,PIP_SHARED_ADMISSION_FREE_CAPACITY_CONFIRMED:'false'},{...env,GEOAPIFY_QUOTA_REDIS_URL:'https://localhost/'},{...env,PIP_SHARED_ADMISSION_DAILY_LIMIT:'301'}]){
  assert.equal((await createPipSharedAdmission({env:e,fetchImpl}).admit('192.0.2.1')).status,'unavailable');
 }
 assert.equal((await createPipSharedAdmission({env:{...env,PIP_SHARED_ADMISSION_ENABLED:'false'},fetchImpl}).admit('192.0.2.1')).status,'allow');
 assert.equal(calls,0);
 assert.equal((await createPipSharedAdmission({env,fetchImpl}).admit('192.0.2.1')).status,'unavailable');
 assert.equal(calls,1);
});
test('both deployments use a shared isolated namespace, pseudonymous IP and one idempotent release',async()=>{
 const commands=[];const fetchImpl=async(url,opts)=>{
  assert.equal(url,'https://example.upstash.io/');assert.equal(opts.redirect,'error');
  assert.doesNotMatch(opts.body,/192\.0\.2\.1|not-a-real-token|wanderwhiz:geoapify/);
  commands.push(JSON.parse(opts.body));return ok(1);
 };
 const a=createPipSharedAdmission({env,fetchImpl}),b=createPipSharedAdmission({env:{...env,VERCEL_ENV:'preview'},fetchImpl});
 const x=await a.admit('192.0.2.1'),y=await b.admit('192.0.2.1');
 assert.equal(x.status,'allow');assert.equal(y.status,'allow');
 assert.equal(commands[0][3],commands[1][3]);assert.equal(commands[0][4],commands[1][4]);
 assert.match(commands[0][4],/:[a-f0-9]{64}$/);
 assert.match(commands[0][1],/redis.call\('TIME'\)/);
 assert.match(commands[0][1],/ZREMRANGEBYSCORE/);
 await x.release();await x.release();await y.release();
 assert.equal(commands.length,4);
 assert.equal(commands[2][3],commands[0][5]);
 assert.equal(commands[2][4],commands[0][7]);
});
test('a shared admission denial blocks provider invocation across handlers',async()=>{
 let n=0;
 const admission=createPipSharedAdmission({env,fetchImpl:async()=>ok(0)});
 const h=createAgentHandler({env:{...env,AGENT_ENABLED:'true',AGENT_PUBLIC_ENABLED:'true',OPENROUTER_API_KEY:'mock-only',OPENROUTER_MODEL:'openrouter/free'},
  sharedAdmission:admission,run:async()=>{n++;return {answer:'not reached'};}});
 const res={setHeader(){},status(s){this.code=s;return this;},json(body){this.body=body;return this;}};
 await h({method:'POST',headers:{...headers,origin:'https://wander.example',host:'wander.example'},body:{question:'hello'}},res);
 assert.equal(res.code,429);assert.equal(n,0);
});
test('production provider requests refuse private, injected or credential-bearing endpoints before fetch',async()=>{
 for(const url of ['http://127.0.0.1/','https://169.254.169.254/','https://photon.komoot.io.example.invalid/','https://user:pass@photon.komoot.io/','https://photon.komoot.io:8443/']){
  await assert.rejects(providerJson(url),/Unapproved provider endpoint/);
 }
});

test('Pip shared admission rejects malformed, oversized and contradictory quota acknowledgements',async()=>{
 for(const value of [{result:1,error:'synthetic error'},{result:1,padding:'x'.repeat(8192)},{result:'1'}]){
  let calls=0;const limiter=createPipSharedAdmission({env,fetchImpl:async()=>{calls++;return Response.json(value);}});
  assert.equal((await limiter.admit('192.0.2.1')).status,'unavailable');assert.equal(calls,1);
 }
});

test('Pip Redis service denial returns before address/lease commands; corrupted counters fail closed',async()=>{
 let script='',calls=0;
 const limiter=createPipSharedAdmission({env,fetchImpl:async(_url,opts)=>{calls++;script=JSON.parse(opts.body)[1];return ok(-1);}});
 assert.equal((await limiter.admit('192.0.2.1')).status,'unavailable');
 assert.equal(calls,1);
 assert.match(script,/redis\.call\('HMGET',KEYS\[1\]/);
 assert.match(script,/redis\.call\('HMGET',KEYS\[2\]/);
 assert.doesNotMatch(script,/redis\.call\('HGET'/);
 assert.ok(script.indexOf('if daily>=')<script.indexOf("'HMGET',KEYS[2]"));
 assert.ok(script.indexOf('if perAddress>=')<script.indexOf('ZREMRANGEBYSCORE'));
 assert.match(script,/return -1/);
});
