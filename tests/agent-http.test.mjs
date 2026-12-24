import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAgentHandler} from '../server/agent-http.mjs';
const env={VERCEL:'1',AGENT_ENABLED:'true',OPENROUTER_API_KEY:'test-not-real',OPENROUTER_MODEL:'openai/gpt-oss-20b:free',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation'};
const req={method:'POST',headers:{origin:'https://wander.example','host':'wander.example','content-type':'application/json','x-vercel-forwarded-for':'192.0.2.5'},body:{question:'What time is Tokyo?',location:null}};
async function call(handler,r=req){const out={headers:{}};const res={setHeader:(k,v)=>out.headers[k]=v,status:s=>{out.status=s;return res;},json:b=>{out.body=b;return res;}};await handler(r,res);return out;}
test('missing key and public production disabled fail closed without model requests',async()=>{let n=0;const run=async()=>{n++;return {answer:'test'};};for(const v of [{...env,OPENROUTER_API_KEY:''},{...env,VERCEL_ENV:'production'},{...env,VERCEL_ENV:undefined},{...env,AGENT_ENABLED:'false'}])assert.equal((await call(createAgentHandler({env:v,run}))).status,503);assert.equal(n,0);});
test('agent endpoint validates method, origin, content type and question',async()=>{const h=createAgentHandler({env,run:async()=>{throw Error('must not run');}});assert.equal((await call(h,{...req,method:'GET'})).status,405);assert.equal((await call(h,{...req,headers:{...req.headers,origin:'https://other.example'}})).status,403);assert.equal((await call(h,{...req,headers:{...req.headers,'content-type':'text/plain'}})).status,415);assert.equal((await call(h,{...req,body:{question:'a'.repeat(501)}})).status,400);assert.equal((await call(h,{...req,body:'x'.repeat(8193)})).status,413);});
test('valid preview request returns answer only, local rate limit and outage are handled',async()=>{let n=0;const h=createAgentHandler({env,run:async(body)=>{n++;assert.equal(body.question,req.body.question);return {answer:'9 AM',trace:['private internal detail']};}});for(let i=0;i<3;i++)assert.deepEqual((await call(h)).body,{answer:'9 AM'});assert.equal((await call(h)).status,429);assert.equal(n,3);assert.equal((await call(createAgentHandler({env,run:async()=>{throw Error('internal secret');}}))).status,502);});

test('agent enforces a hard deadline even when the provider ignores cancellation',async()=>{
 let pending=0, abated=0;
 const h=createAgentHandler({env,requestTimeoutMs:15,run:async(_body,{signal})=>{
  pending++;
  signal.addEventListener('abort',()=>{abated++;},{once:true});
  return new Promise(()=>{});
 }});
 const batch=await Promise.all([call(h),call(h),call(h)]);
 assert.deepEqual(batch.map(r=>r.status),[504,504,504]);
 assert.equal(abated,3);
 const another=await call(h,{...req,headers:{...req.headers,'x-vercel-forwarded-for':'192.0.2.6'}});
 assert.equal(another.status,504);assert.equal(pending,4,'the request slot is released at the deadline');
});

test('agent sets Retry-After without leaking upstream or request data',async()=>{
 const h=createAgentHandler({env,run:async()=>{throw Object.assign(Error('Sensitive upstream detail'),{status:429});}});
 const result=await call(h);
 assert.equal(result.status,429);
 assert.equal(result.headers['Retry-After'],'60');
 assert.doesNotMatch(JSON.stringify(result.body),/Sensitive|upstream|192\.0\.2/);
});

test('agent HTTP replan mode returns only an order for the chosen public places',async()=>{
 const body={question:'Suggest a stop order',dayReplan:{destination:'Osaka',style:'relaxed',places:['Garden','Library']}};
 const h=createAgentHandler({env,complete:async (messages,tools)=>{
  assert.equal(messages.length,2);
  assert.deepEqual(tools,[]);
  return {content:'[2,1]'};
 }});
 const out=await call(h,{...req,body});
 assert.equal(out.status,200);
 assert.deepEqual(out.body,{answer:'Review this suggested stop order before applying it.',replanOrder:[1,0]});
});

test('verified free allowance pause exposes only a safe code and retry window',async()=>{
 const h=createAgentHandler({env,run:async()=>{throw Object.assign(Error('private provider detail'),{status:429,code:'free_quota_paused',retryAfterMs:120000});}});
 const reply=await call(h);
 assert.equal(reply.status,429);
 assert.equal(reply.headers['Retry-After'],'120');
 assert.deepEqual(reply.body,{message:'Pip’s free allowance is temporarily paused. Try again after it refreshes.',code:'free_quota_paused'});
});

test('an inherited free Pip key cannot activate an unapproved Preview branch',async()=>{
 const ref='fix/provider-environment-authorization';
 let n=0;
 const run=async()=>{n++;return {answer:'preview ok'};};
 for(const v of [
  {...env,VERCEL_GIT_COMMIT_REF:ref},
  {...env,VERCEL_GIT_COMMIT_REF:undefined},
  {...env,VERCEL_GIT_COMMIT_REF:ref,PIP_APPROVED_PREVIEW_REF:'*',AGENT_PUBLIC_ENABLED:'true'},
  {...env,PIP_APPROVED_PREVIEW_REF:'different-preview'},
 ])assert.equal((await call(createAgentHandler({env:v,run}))).status,503);
 assert.equal(n,0);
 assert.deepEqual((await call(createAgentHandler({env:{...env,VERCEL_GIT_COMMIT_REF:ref,PIP_APPROVED_PREVIEW_REF:ref},run}))).body,{answer:'preview ok'});
 assert.equal(n,1);
 assert.equal((await call(createAgentHandler({env:{...env,VERCEL_GIT_COMMIT_REF:'design/natural-travelers'},run}))).status,200);
});

test('backup daily quota alone does not pause the browser until midnight when primary can recover',async()=>{
 const h=createAgentHandler({env,run:async()=>{throw Object.assign(Error('private provider detail'),{status:429,code:'free_quota_paused',retryAfterMs:120000,primaryRetryAfterMs:8000});}});
 const result=await call(h);
 assert.equal(result.status,429);assert.equal(result.headers['Retry-After'],'8');
 assert.equal(result.body.code,undefined);assert.match(result.body.message,/Try again shortly/);
});
