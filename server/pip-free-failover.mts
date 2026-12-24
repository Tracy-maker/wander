import {isPipPreviewApproved} from './preview-authorization.mjs';
import {PIP_PLAN_PRIMARY_MS,PIP_PLAN_BACKUP_MS,PIP_CHAT_PRIMARY_MS,PIP_CHAT_BACKUP_MS,PIP_PLAN_MAX_TOKENS,PIP_CHAT_MAX_TOKENS} from '../src/utils/pipTiming.ts';
import {boundedProviderJson} from './request-security.mjs';
import {openRouterCompletion,isItineraryIntent,reportedUsage,recordProviderAttempt,retryAfterMs,validatedCompletion} from './free-ai.mjs';
import type {AgentMessage,CompletionIntent,CompletionMessage,ProviderAttempt,TokenUsage} from './free-ai.mjs';

const MODEL='@cf/openai/gpt-oss-20b';
type Options={env?:NodeJS.ProcessEnv; fetchImpl?:typeof fetch; primaryMs?:number; backupMs?:number; intent?:CompletionIntent; onAttempt?:(attempt:ProviderAttempt)=>void; now?:()=>number};
const transient=new Set([404,408,429,500,502,503,504]);
type Provider='openrouter'|'cloudflare';
type Pause={until:number;rateLimited:boolean;quotaPaused?:true};
const cooldowns=new WeakMap<typeof fetch,Partial<Record<Provider,Pause>>>();
function coolingDown(fetchImpl:typeof fetch,provider:Provider,now:number){
 const pause=cooldowns.get(fetchImpl)?.[provider];
 if(pause&&pause.until>now)throw Object.assign(Error('Free provider is cooling down.'),{
  status:pause.rateLimited?429:502,upstreamStatus:pause.rateLimited?429:undefined,name:pause.rateLimited?'Error':'TimeoutError',
  ...(pause.rateLimited?{retryAfterMs:pause.until-now}:{}),
  ...(pause.quotaPaused?{code:'free_quota_paused'}:{}),
 });
}
function pauseProvider(fetchImpl:typeof fetch,provider:Provider,now:number,error:unknown){
 const e=error as {name?:string;status?:number;upstreamStatus?:number;retryAfterMs?:number;code?:string};
 if(e?.status!==429&&e?.name!=='TimeoutError'&&!(e?.status===502&&(e.upstreamStatus===undefined||transient.has(e.upstreamStatus))))return;
 const rateLimited=e.status===429;
 // A stated retry window may cover a daily quota. Only guessed waits are short.
 const wait=rateLimited?Math.max(2_000,e.retryAfterMs??15_000):8_000;
 const state=cooldowns.get(fetchImpl)??{};
 const previous=state[provider];
 if(!previous||previous.until<=now||previous.until<now+wait||e.code==='free_quota_paused'){
  state[provider]={until:Math.max(previous?.until??0,now+wait),rateLimited,...(e.code==='free_quota_paused'||(previous?.quotaPaused&&previous.until>now)?{quotaPaused:true}:{})};
 }
 cooldowns.set(fetchImpl,state);
}
const unavailable=()=>Object.assign(Error('Free backup unavailable.'),{status:502});
const backupConfigured=(env:NodeJS.ProcessEnv)=>env.PIP_CLOUDFLARE_FREE_BACKUP==='true'
 && /^[a-f\d]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID||'') && Boolean(env.CLOUDFLARE_API_TOKEN);
// The flag is only for a verified Workers Free account. Never use AI Gateway or paid models.
const privateDetail=/(?:[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:\d[ -]?){10,}|passport|booking reference|reservation code|credit card|护照|银行卡|预订确认码)/iu;
function backupInput(messages:AgentMessage[]){
 const normalized=messages.map(m=>{
  let content=m.content||'';
  if(m.role==='user'){
   try{const data=JSON.parse(content);if(typeof data?.question==='string'){
    // Never send raw device coordinates or a device-location label to the backup.
    const city=typeof data.destination==='string'&&!/^(?:current location|selected location|[-+]?\d)/i.test(data.destination)?data.destination:null;
    content=city?data.question+'\nSelected destination: '+city:data.question;
   }}catch{/* plain user text */}
  }
  return {role:m.role,content};
 });
 if(normalized.some(m=>m.role!=='system'&&privateDetail.test(m.content)))return null;
 return normalized;
}
export async function pipFreeCompletion(messages:AgentMessage[],tools:unknown[]=[],signal?:AbortSignal,
 {env=process.env,fetchImpl=fetch,primaryMs,backupMs,intent,onAttempt,now=Date.now}:Options={}):Promise<CompletionMessage|undefined>{
 const configured=backupConfigured(env);
 const compatible=!tools.length&&messages.every(m=>['system','user','assistant'].includes(m.role)&&!m.tool_calls);
 const input=configured&&compatible?backupInput(messages):null;
 const plan=isItineraryIntent(intent);
 // The two free providers have independent clocks and cooldowns. A complete
 // plan needs a longer window than ordinary chat; a disabled backup never
 // enables Cloudflare or a paid provider. No speculative parallel requests.
 const primaryDeadline=primaryMs??(plan?PIP_PLAN_PRIMARY_MS:PIP_CHAT_PRIMARY_MS);
 const backupDeadline=backupMs??(plan?PIP_PLAN_BACKUP_MS:PIP_CHAT_BACKUP_MS);
 try{
  signal?.throwIfAborted();
  // Controlled, protected preview-only proof of the existing backup. This
  // does not contact OpenRouter, cannot run on Production, and never bypasses
  // the normal preview authorization, account flag, privacy or tool gates.
  if(input&&plan&&env.PIP_PREVIEW_BACKUP_WITNESS==='true'&&env.PIP_APPROVED_PREVIEW_REF===env.VERCEL_GIT_COMMIT_REF&&isPipPreviewApproved(env)){
   console.warn('Pip backup witness',{primary:'not_called',reason:'approved_preview_only'});
   throw new DOMException('Protected preview backup witness','TimeoutError');
  }
  coolingDown(fetchImpl,'openrouter',now());
  try{return await openRouterCompletion(messages,tools,signal,{env,fetchImpl,intent,onAttempt,...(input?{maxAttempts:1,attemptTimeoutMs:primaryDeadline}:plan?{attemptTimeoutMs:primaryDeadline}:{})});}
  catch(error){signal?.throwIfAborted();pauseProvider(fetchImpl,'openrouter',now(),error);throw error;}
 }catch(error){
  signal?.throwIfAborted();
  if(!input){
   console.warn('Pip backup decision',{outcome:'skipped',reason:!configured?(env.PIP_CLOUDFLARE_FREE_BACKUP!=='true'?'disabled':'configuration') : !compatible?'tool_context':'privacy'});
   throw error;
  }
  const e=error as {name?:string;status?:number;upstreamStatus?:number};
  if(e.upstreamStatus!==undefined?!transient.has(e.upstreamStatus):e.name!=='TimeoutError'&&e.status!==502){
   console.warn('Pip backup decision',{outcome:'skipped',reason:'non_transient'});
   throw error;
  }
  console.warn('Pip backup decision',{outcome:'eligible',reason:e.status===429?'rate_limit':e.name==='TimeoutError'?'timeout':'provider_unavailable',intent:plan?'itinerary':'chat'});
  // A backup daily pause is not proof that the independent primary is
  // exhausted. Carry the primary recovery window to the HTTP adapter so the
  // browser never blocks a recovered OpenRouter model until Cloudflare midnight.
  const nextPrimary=()=>Math.max(0,(cooldowns.get(fetchImpl)?.openrouter?.until??now())-now());
  const withPrimaryRecovery=(err:unknown)=>Object.assign(err as object,{primaryRetryAfterMs:nextPrimary()});
  try{coolingDown(fetchImpl,'cloudflare',now());}catch(err){throw withPrimaryRecovery(err);}
  const backupStarted=now();
  const timeout=AbortSignal.timeout(backupDeadline);
  const deadline=signal?(AbortSignal as typeof AbortSignal & {any(signals:AbortSignal[]):AbortSignal}).any([signal,timeout]):timeout;
  let usage:TokenUsage={};
  try{
   const response=await fetchImpl('https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/ai/run/'+MODEL,{
    method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},
    body:JSON.stringify({messages:input,max_tokens:plan||input.some(m=>m.role==='user'&&/itinerary|plan.{0,30}trip|行程/i.test(m.content))?PIP_PLAN_MAX_TOKENS:PIP_CHAT_MAX_TOKENS,reasoning_effort:'low',...(intent==='itinerary-draft'?{response_format:{type:'json_object'}}:{})}),signal:deadline
   });
   if(!response.ok&&response.status!==429){
    void response.body?.cancel().catch(()=>{});
    throw unavailable();
   }
   const data=await boundedProviderJson(response,256*1024).catch(()=>null);
   deadline.throwIfAborted();
   // Workers AI distinguishes temporary capacity from exhausted daily allocation.
   // Treat a 3036 error envelope as authoritative even if a successful HTTP
   // wrapper is returned; an error must not expose a partial inference result.
   const daily=Array.isArray(data?.errors)&&data.errors.some((entry:{code?:number}|null)=>entry?.code===3036);
   if(daily||response.status===429){
    const timestamp=now();
    const nextUtcDay=(Math.floor(timestamp/86_400_000)+1)*86_400_000;
    const requestedWait=retryAfterMs(response.headers.get('Retry-After'),timestamp);
    throw Object.assign(unavailable(),{status:429,retryAfterMs:daily?Math.max(nextUtcDay-timestamp,requestedWait??0):requestedWait,
     ...(daily?{code:'free_quota_paused'}:{})});
   }
   if(!data||data.success===false)throw unavailable();
   const result=data?.result??data;
   usage={...reportedUsage(data?.usage),...reportedUsage(result?.usage)};
   const content=result?.choices?.[0]?.message?.content??result?.response??result?.output_text
    ??(Array.isArray(result?.output)?result.output.flatMap((o:{type?:string;content?:{type?:string;text?:string}[]})=>o.type==='message'&&Array.isArray(o.content)?o.content:[]).filter((c:{type?:string})=>c.type==='output_text').map((c:{text?:string})=>c.text||'').join(''):'');
   const completion=validatedCompletion({content:intent==='itinerary-draft'&&content&&typeof content==='object'&&!Array.isArray(content)?JSON.stringify(content):content});
   if(!completion)throw unavailable();
   console.warn('Pip backup decision',{outcome:'returned',provider:'cloudflare',elapsedMs:Math.max(0,now()-backupStarted)});
   return completion;
  }catch(backupError){
   signal?.throwIfAborted();
   if(timeout.aborted){pauseProvider(fetchImpl,'cloudflare',now(),timeout.reason);throw timeout.reason;}
   pauseProvider(fetchImpl,'cloudflare',now(),backupError);
   if((backupError as {status?:number})?.status===429)throw withPrimaryRecovery(backupError);
   throw unavailable();
  }finally{recordProviderAttempt(onAttempt,{provider:'cloudflare',usage});}
 }
}
