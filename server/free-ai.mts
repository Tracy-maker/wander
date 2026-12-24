import {PIP_PLAN_MAX_TOKENS,PIP_CHAT_MAX_TOKENS} from '../src/utils/pipTiming.ts';
import {boundedProviderJson} from './request-security.mjs';
import {isPipItineraryPreviewApproved} from './preview-authorization.mjs';
// Free models only. Never fall back to a billable model.
export const FREE_MODEL='nvidia/nemotron-3.5-lightning:free';
// Older deployments may still set this value; accept the configuration but never request the retired endpoint.
const LEGACY_FREE_MODEL='openai/gpt-oss-20b:free';
export const FREE_ROUTER='openrouter/free';
const PREVIEW_ITINERARY_MODEL='google/gemma-4-26b-a4b-it:free';
export type AgentMessage = {role: string; content?: string | null; [key: string]: unknown};
export type CompletionIntent = 'itinerary' | 'itinerary-draft';
export const isItineraryIntent=(intent?:CompletionIntent)=>intent==='itinerary'||intent==='itinerary-draft';
export type ToolCall = {id: string; function: {name: string; arguments?: string}};
export type CompletionMessage = {content?: string | null; tool_calls?: ToolCall[]; reasoning_details?: unknown};
export type TokenUsage = {input?: number; output?: number; total?: number};
export type ProviderAttempt = {provider:'openrouter'|'cloudflare'; usage:TokenUsage};
type CompletionOptions = {env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; attemptTimeoutMs?: number; intent?: CompletionIntent; maxAttempts?: number; onAttempt?: (attempt:ProviderAttempt)=>void};
const reportedCount=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=10_000_000?value:undefined;
export function reportedUsage(value:unknown):TokenUsage{
 const u=(value&&typeof value==='object'?value:{}) as Record<string,unknown>;
 const input=reportedCount(u.prompt_tokens)??reportedCount(u.input_tokens);
 const output=reportedCount(u.completion_tokens)??reportedCount(u.output_tokens);
 const total=reportedCount(u.total_tokens);
 return {...(input===undefined?{}:{input}),...(output===undefined?{}:{output}),...(total===undefined?{}:{total})};
}
export function recordProviderAttempt(onAttempt:CompletionOptions['onAttempt'],attempt:ProviderAttempt){
 try{onAttempt?.(attempt);}catch{/* Optional telemetry never changes the response. */}
}
// A provider response is untrusted. Permit only documented bounded fields and
// a small structurally valid read-only tool-call list; actual authorization and
// semantic arguments are still checked by runTravelAgent's tool allowlist.
export function validatedCompletion(value:unknown):CompletionMessage|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))return undefined;
 const input=value as CompletionMessage;
 if(input.content!==undefined&&input.content!==null&&(typeof input.content!=='string'||input.content.length>64000))return undefined;
 const calls=input.tool_calls;
 if(calls!==undefined&&(!Array.isArray(calls)||calls.length>3||calls.some(call=>!call||typeof call.id!=='string'||!call.id||call.id.length>128||
  !call.function||typeof call.function.name!=='string'||!/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(call.function.name)||
  call.function.arguments!==undefined&&(typeof call.function.arguments!=='string'||call.function.arguments.length>4096))))return undefined;
 if(calls&&new Set(calls.map(call=>call.id)).size!==calls.length)return undefined;
 if(!(typeof input.content==='string'&&input.content.trim())&&!calls?.length)return undefined;
 return {content:input.content,...(calls?.length?{tool_calls:calls.map(call=>({id:call.id,type:'function',function:{name:call.function.name,arguments:call.function.arguments}}))}:{}),
  ...(input.reasoning_details!==undefined&&JSON.stringify(input.reasoning_details).length<=16000?{reasoning_details:input.reasoning_details}:{})};
}
const preferredByRequest=new WeakMap<AbortSignal, string>();
export function retryAfterMs(value:string|null|undefined,now=Date.now()){
 if(!value?.trim())return undefined;
 const v=value.trim(), ms=/^\d+$/.test(v)?Number(v)*1000:Date.parse(v)-now;
 return Number.isFinite(ms)?Math.max(0,ms):undefined;
}
const retryable=new Set([404,408,500,502,503,504]);
export function isAgentConfigured(env=process.env){
 return Boolean(env.OPENROUTER_API_KEY&&[FREE_MODEL,FREE_ROUTER,LEGACY_FREE_MODEL].includes(env.OPENROUTER_MODEL!));
}
export async function openRouterCompletion(messages: AgentMessage[],tools: unknown[]=[],signal?: AbortSignal,{env=process.env,fetchImpl=fetch,attemptTimeoutMs,intent,maxAttempts=2,onAttempt}: CompletionOptions={}){
 if(!isAgentConfigured(env))throw Object.assign(Error('Free AI service is not configured.'),{status:503});
 const simpleChat=tools.length===0&&!messages.some(m=>m.role==='tool');
 // Prefer a concrete current free chat model, avoiding the router's extra selection latency.
 const configured=env.OPENROUTER_MODEL===LEGACY_FREE_MODEL?FREE_MODEL:env.OPENROUTER_MODEL!;
 const previewItinerary=isItineraryIntent(intent)&&simpleChat&&isPipItineraryPreviewApproved(env)&&env.PIP_PREVIEW_FREE_ITINERARY_MODEL===PREVIEW_ITINERARY_MODEL;
 const preferred=signal&&preferredByRequest.get(signal);
 const primary=(previewItinerary?PREVIEW_ITINERARY_MODEL:preferred!==PREVIEW_ITINERARY_MODEL&&preferred)||
  (simpleChat&&messages.length>=2?FREE_MODEL:configured);
 const candidates=[primary,previewItinerary?FREE_MODEL:primary===FREE_MODEL?FREE_ROUTER:FREE_MODEL];
 for(let i=0;i<Math.min(maxAttempts,candidates.length);i++){
  signal?.throwIfAborted();
  const model=candidates[i],deadline=AbortSignal.timeout(attemptTimeoutMs??10_000);
  const attempt=signal?(AbortSignal as typeof AbortSignal & {any(signals: AbortSignal[]): AbortSignal}).any([signal,deadline]):deadline;
  let response: Response, upstreamStatus: number, message: CompletionMessage | undefined, usage:TokenUsage={};
  try{
   response=await fetchImpl('https://openrouter.ai/api/v1/chat/completions',{
    method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+env.OPENROUTER_API_KEY,'Content-Type':'application/json','HTTP-Referer':'https://wander-liard.vercel.app','X-OpenRouter-Title':'WanderWhiz'},
    body:JSON.stringify({model,messages,max_tokens:isItineraryIntent(intent)||messages.some(m=>m.role==='user'&&/itinerary|plan.{0,30}trip|行程|旅行计划/i.test(m.content||''))?PIP_PLAN_MAX_TOKENS:simpleChat?PIP_CHAT_MAX_TOKENS:900,provider:{sort:'latency',allow_fallbacks:true,require_parameters:true,max_price:{prompt:0,completion:0,request:0},...(model===PREVIEW_ITINERARY_MODEL?{only:['google-ai-studio'],data_collection:'deny'}:{})},...(tools.length?{tools,tool_choice:'auto'}:{})}),signal:attempt
   });
   upstreamStatus=response.status;
   if(response.ok){
    const payload=await boundedProviderJson(response,256*1024) as {choices?: {message?: CompletionMessage;error?:{code?:unknown}|null}[];error?:{code?:unknown}|null;usage?:unknown};
    usage=reportedUsage(payload.usage);
    const choice=payload.choices?.[0], providerError=payload.error??choice?.error;
    if(providerError!=null){
     const rawCode=providerError.code;
     const status=typeof rawCode==='string'&&/^[45]\d{2}$/.test(rawCode)?Number(rawCode):rawCode;
     // OpenRouter can return an error and partial content under HTTP 200.
     // Do not expose the fragment or fail over on unknown authorization/policy errors.
     upstreamStatus=typeof status==='number'&&Number.isInteger(status)&&status>=400&&status<=599?status:422;
    }else{
     message=validatedCompletion(choice?.message);
     if(!message)throw Error('Free AI returned no usable answer.');
    }
   }
   attempt.throwIfAborted();
  }catch(e){
   signal?.throwIfAborted();
   console.warn('Pip free provider attempt failed',{model,timeout:deadline.aborted||(e as Error).name==='TimeoutError'||(e as Error).name==='AbortError'});
   if(i+1<Math.min(maxAttempts,candidates.length))continue;
   if(deadline.aborted)throw deadline.reason;
   throw Object.assign(Error('Free AI service unavailable.'),{status:502});
  }finally{recordProviderAttempt(onAttempt,{provider:'openrouter',usage});}
  if(!response.ok||upstreamStatus>=400){
   if(!response.bodyUsed)void response.body?.cancel().catch(()=>{});
   console.warn('Pip free provider status',{model,status:upstreamStatus});
   if(i+1<Math.min(maxAttempts,candidates.length)&&retryable.has(upstreamStatus))continue;
   throw Object.assign(Error('Free AI service unavailable.'),{status:upstreamStatus===429?429:502,upstreamStatus,retryAfterMs:retryAfterMs(response.headers?.get('Retry-After'))});
  }
  if(signal)preferredByRequest.set(signal,model);
  return message;
 }
}
