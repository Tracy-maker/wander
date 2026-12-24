import {PIP_SERVER_DEADLINE_MS} from '../src/utils/pipTiming.ts';
import {parseJsonBody,requestAddress} from './request-security.mjs';
import {createPipSharedAdmission} from './pip-shared-admission.mts';
import {isPipPreviewApproved} from './preview-authorization.mjs';
import {runTravelAgent,isAgentConfigured,validateRequest} from './travel-agent.mjs';
import {pipFreeCompletion} from './pip-free-failover.mjs';
import type {ProviderAttempt,TokenUsage} from './free-ai.mjs';
import type {AgentResult} from './travel-agent.mjs';
export interface ApiRequest {
 method?: string;
 headers: Record<string, string | string[] | undefined>;
 socket?: {remoteAddress?: string};
 body?: unknown;
 query?: Record<string, string | string[] | undefined>;
}
export interface ApiResponse {
 setHeader(name: string, value: string): unknown;
 status(code: number): {json(value: unknown): unknown};
}
type HttpError = {name?: string; status?: number; upstreamStatus?: number; retryAfterMs?: number; primaryRetryAfterMs?:number; code?: string; message?: string};
type HandlerOptions = {env?: NodeJS.ProcessEnv; run?: typeof runTravelAgent; complete?: typeof pipFreeCompletion; now?: () => number; requestTimeoutMs?: number; sharedAdmission?: ReturnType<typeof createPipSharedAdmission>};
// Public model access is deliberately opt-in. In-memory throttling is not a global quota.
export function createAgentHandler({env=process.env,run=runTravelAgent,complete=pipFreeCompletion,now=Date.now,requestTimeoutMs=PIP_SERVER_DEADLINE_MS,sharedAdmission=createPipSharedAdmission({env})}: HandlerOptions={}){
 const hits=new Map<string,{count:number;until:number}>();let active=0;
 return async function handler(req: ApiRequest,res: ApiResponse){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const send=(status: number,message: string,retrySeconds=60, code?:'free_quota_paused')=>{
   if(status===429)res.setHeader('Retry-After',String(Math.max(1,retrySeconds)));
   return res.status(status).json({message,...(code?{code}:{})});
  };
  if(req.method!=='POST'){res.setHeader('Allow','POST');return send(405,'POST required.');}
  if(env.AGENT_ENABLED!=='true'||!isAgentConfigured(env)||(env.VERCEL_ENV==='preview'?!isPipPreviewApproved(env):env.AGENT_PUBLIC_ENABLED!=='true'))return send(503,'Pip’s chat is not available yet. You can still use the travel tips.');
  // Same-origin browser check mitigates cross-site misuse; it is not authentication.
  try{const u=new URL(req.headers.origin as string);if(u.protocol!=='https:'||u.host!==req.headers.host)return send(403,'Please open WanderWhiz to ask Pip.');}catch{return send(403,'Please open WanderWhiz to ask Pip.');}
  let body;try{body=validateRequest(parseJsonBody(req,8192));}catch(e){const status=(e as HttpError).status||400;return send(status,status===415?'Send a JSON question.':status===413?'Your question is too long.':'Enter a travel question of up to 500 characters.');}
  const time=now(),metricsEnabled=env.AGENT_METRICS_ENABLED==='true';
  const record=(detail:Record<string,unknown>)=>{
   if(metricsEnabled)console.info('Pip request',{...detail,elapsedMs:Math.max(0,now()-time)});
  };
  for(const [key,h] of hits)if(h.until<=time)hits.delete(key);
  const ip=requestAddress(req,env);
  if(active>=3||(!hits.has(ip)&&hits.size>=1000)){
   record({outcome:'local_rate_limited',completedProviderAttempts:0});
   return send(429,'Pip is busy. Try again in a minute.');
  }
  const hit=hits.get(ip)||{count:0,until:time+60000};hits.set(ip,hit);
  if(++hit.count>3){
   record({outcome:'local_rate_limited',completedProviderAttempts:0});
   return send(429,'Pip is busy. Try again in a minute.',Math.ceil((hit.until-time)/1000));
  }
  active++;
  const admission=await sharedAdmission.admit(ip);
  if(admission.status!=='allow'){
   active--;record({outcome:admission.status==='limited'?'shared_rate_limited':'shared_admission_unavailable',completedProviderAttempts:0});
   return send(admission.status==='limited'?429:503,'Pip is busy. Try again in a minute.');
  }
  const controller=new AbortController(),providerAttempts={openrouter:0,cloudflare:0};
  const observedTokens:Partial<Record<keyof TokenUsage,{count:number;attemptsReporting:number}>>={};
  let done=false;
  const onAttempt=({provider,usage}:ProviderAttempt)=>{
   if(done||!(provider==='openrouter'||provider==='cloudflare'))return;
   providerAttempts[provider]++;
   for(const key of ['input','output','total'] as const){
    const count=usage[key];if(typeof count!=='number'||!Number.isSafeInteger(count)||count<0||count>10_000_000)continue;
    const previous=observedTokens[key]??{count:0,attemptsReporting:0};
    observedTokens[key]={count:previous.count+count,attemptsReporting:previous.attemptsReporting+1};
   }
  };
  let timer: ReturnType<typeof setTimeout>|undefined, outcome:'ok'|'draft_incomplete'|'timeout'|'rate_limited'|'unavailable'|'unverified'='unavailable';
  const deadline=new Promise<never>((_resolve,reject)=>{
   timer=setTimeout(()=>{
    const error=new DOMException('Pip request deadline','TimeoutError');
    reject(error);controller.abort(error);
   },requestTimeoutMs);
  });
  try{
   // The adapter still finishes on time if a provider never settles or ignores its signal.
   const result: AgentResult=await Promise.race([deadline,run(body,{complete:(messages,tools,signal,intent,acceptDraft)=>complete(messages,tools,signal,{env,intent,acceptDraft,...(metricsEnabled?{onAttempt}:{})}),signal:controller.signal})]);
   outcome=result.itineraryIncomplete?'draft_incomplete':result.unverified?'unverified':'ok';
   return res.status(200).json({answer:result.answer,...(result.itinerary?{itinerary:result.itinerary}:{}),...(result.replanOrder?{replanOrder:result.replanOrder}:{}),...(result.itineraryIncomplete?{itineraryIncomplete:true}:{})});
  }
  catch(error){
   const e=(error||{}) as HttpError,timeout=controller.signal.aborted||e.name==='TimeoutError'||e.name==='AbortError';
   outcome=timeout?'timeout':e.status===429?'rate_limited':'unavailable';
   console.warn('Pip chat failure',{timeout,status:e.status??null,upstreamStatus:e.upstreamStatus??null});
   const retrySeconds=e.status===429&&typeof e.retryAfterMs==='number'&&Number.isFinite(e.retryAfterMs)?Math.ceil(e.retryAfterMs/1000):60;
   if(!timeout&&e.status===429&&e.code==='free_quota_paused'){
    if(typeof e.primaryRetryAfterMs==='number'&&Number.isFinite(e.primaryRetryAfterMs)&&e.primaryRetryAfterMs<retrySeconds*1000)
     return send(429,'Pip’s backup is paused. Try again shortly; your trips are unchanged.',Math.min(retrySeconds,Math.max(1,Math.ceil(e.primaryRetryAfterMs/1000))));
    return send(429,'Pip’s free allowance is temporarily paused. Try again after it refreshes.',retrySeconds,'free_quota_paused');
   }
   return send(timeout?504:e.status===429?429:502,timeout?'Pip took too long to respond. Please try again.':'Pip is temporarily unavailable. Please try again.',retrySeconds);
  }
  finally{
   done=true;clearTimeout(timer);active--;await admission.release();
   record({outcome,completedProviderAttempts:providerAttempts.openrouter+providerAttempts.cloudflare,providerAttempts,
    ...(Object.keys(observedTokens).length?{observedTokens}:{})});
  }
 };
}
