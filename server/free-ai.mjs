// Free models only. Never fall back to a billable model.
export const FREE_MODEL='nvidia/nemotron-3.5-lightning:free';
// Older deployments may still set this value; accept the configuration but never request the retired endpoint.
const LEGACY_FREE_MODEL='openai/gpt-oss-20b:free';
export const FREE_ROUTER='openrouter/free';
const PREVIEW_BRANCH='test/pip-free-model';
const PREVIEW_MODEL='meta/muse-ember-1.1:free';
const previewCandidate=env=>env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF===PREVIEW_BRANCH?PREVIEW_MODEL:null;
const preferredByRequest=new WeakMap();
const retryable=new Set([404,408,500,502,503,504]);
export function isAgentConfigured(env=process.env){
 return Boolean(env.OPENROUTER_API_KEY&&(previewCandidate(env)||[FREE_MODEL,FREE_ROUTER,LEGACY_FREE_MODEL].includes(env.OPENROUTER_MODEL)));
}
export async function openRouterCompletion(messages,tools=[],signal,{env=process.env,fetchImpl=fetch,attemptTimeoutMs=10000}={}){
 if(!isAgentConfigured(env))throw Object.assign(Error('Free AI service is not configured.'),{status:503});
 const simpleChat=tools.length===0&&!messages.some(m=>m.role==='tool');
 // Prefer a concrete current free chat model, avoiding the router's extra selection latency.
 const configured=env.OPENROUTER_MODEL===LEGACY_FREE_MODEL?FREE_MODEL:env.OPENROUTER_MODEL;
 const primary=(signal&&preferredByRequest.get(signal))||previewCandidate(env)||(simpleChat&&messages.length>=2?FREE_MODEL:configured);
 const candidates=[primary,primary===FREE_MODEL?FREE_ROUTER:FREE_MODEL];
 for(let i=0;i<candidates.length;i++){
  signal?.throwIfAborted();
  const model=candidates[i],deadline=AbortSignal.timeout(attemptTimeoutMs);
  const attempt=signal?AbortSignal.any([signal,deadline]):deadline;
  let response,message;
  try{
   response=await fetchImpl('https://openrouter.ai/api/v1/chat/completions',{
    method:'POST',headers:{Authorization:'Bearer '+env.OPENROUTER_API_KEY,'Content-Type':'application/json','HTTP-Referer':'https://wander-liard.vercel.app','X-OpenRouter-Title':'WanderWhiz'},
    body:JSON.stringify({model,messages,max_tokens:messages.some(m=>m.role==='user'&&/itinerary|plan.{0,30}trip|行程|旅行计划/i.test(m.content||''))?3000:simpleChat?600:900,provider:{sort:'latency',allow_fallbacks:true,require_parameters:true,...(model===PREVIEW_MODEL?{data_collection:'deny'}:{}),max_price:{prompt:0,completion:0,request:0}},...(tools.length?{tools,tool_choice:'auto'}:{})}),signal:attempt
   });
   if(response.ok){
    const payload=await response.json();
    message=payload.choices?.[0]?.message;
    if(!message||(!(typeof message.content==='string'&&message.content.trim())&&!message.tool_calls?.length))throw Error('Free AI returned no answer.');
   }
   attempt.throwIfAborted();
  }catch(e){
   signal?.throwIfAborted();
   console.warn('Pip free provider attempt failed',{model,timeout:deadline.aborted||e.name==='TimeoutError'||e.name==='AbortError'});
   if(i===0)continue;
   if(deadline.aborted)throw deadline.reason;
   throw Object.assign(Error('Free AI service unavailable.'),{status:502});
  }
  if(!response.ok){
   console.warn('Pip free provider status',{model,status:response.status});
   if(i===0&&retryable.has(response.status))continue;
   throw Object.assign(Error('Free AI service unavailable.'),{status:response.status===429?429:502,upstreamStatus:response.status});
  }
  if(signal)preferredByRequest.set(signal,model);
  return message;
 }
}
