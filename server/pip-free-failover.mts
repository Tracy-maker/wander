import {isPipPreviewApproved} from './preview-authorization.mjs';
import {PIP_PLAN_PRIMARY_MS,PIP_PLAN_BACKUP_MS,PIP_CHAT_PRIMARY_MS,PIP_CHAT_BACKUP_MS,PIP_PLAN_MAX_TOKENS,PIP_CHAT_MAX_TOKENS} from '../src/utils/pipTiming.ts';
import {boundedProviderJson} from './request-security.mjs';
import {openRouterCompletion,isItineraryIntent,reportedUsage,recordProviderAttempt,retryAfterMs,validatedCompletion} from './free-ai.mjs';
import type {AgentMessage,CompletionIntent,CompletionMessage,ProviderAttempt,TokenUsage} from './free-ai.mjs';

const MODEL='@cf/openai/gpt-oss-20b';
type Options={env?:NodeJS.ProcessEnv; fetchImpl?:typeof fetch; primaryMs?:number; backupMs?:number; intent?:CompletionIntent; acceptDraft?:(response:CompletionMessage|undefined)=>boolean; onAttempt?:(attempt:ProviderAttempt)=>void; now?:()=>number};
const transient=new Set([404,408,429,500,502,503,504]);
type Provider='openrouter'|'cloudflare';
type Pause={until:number;rateLimited:boolean;quotaPaused?:true};
const cooldowns=new WeakMap<typeof fetch,Partial<Record<Provider,Pause>>>();
// Warm-runtime evidence only; no new Redis traffic, private data or global
// assumptions. Prefer Cloudflare for this one intent only after two recent
// primary failures AND a successful draft validated by the application.
const DRAFT_WINDOW_MS=10*60_000,DRAFT_PREFERENCE_MS=2*60_000;
type DraftHealth={failures:number,lastFailure:number,preferUntil:number};
const draftHealth=new WeakMap<typeof fetch,DraftHealth>();
function draftFailed(fetchImpl:typeof fetch,now:number){
 const previous=draftHealth.get(fetchImpl);
 draftHealth.set(fetchImpl,{failures:previous&&now-previous.lastFailure<=DRAFT_WINDOW_MS?previous.failures+1:1,lastFailure:now,preferUntil:0});
}
function draftBackupAccepted(fetchImpl:typeof fetch,now:number){
 const health=draftHealth.get(fetchImpl);
 if(health&&health.failures>=2&&now-health.lastFailure<=DRAFT_WINDOW_MS&&!health.preferUntil){
  health.preferUntil=now+DRAFT_PREFERENCE_MS;
 }
}
function draftBackupFailed(fetchImpl:typeof fetch){const health=draftHealth.get(fetchImpl);if(health)health.preferUntil=0;}
const providerPaused=(fetchImpl:typeof fetch,provider:Provider,now:number)=>(cooldowns.get(fetchImpl)?.[provider]?.until??0)>now;
const isTransient=(error:unknown)=>{
 const e=error as {name?:string;status?:number;upstreamStatus?:number};
 return e.upstreamStatus!==undefined?transient.has(e.upstreamStatus):e.name==='TimeoutError'||e.status===502||e.status===429;
};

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
 {env=process.env,fetchImpl=fetch,primaryMs,backupMs,intent,acceptDraft,onAttempt,now=Date.now}:Options={}):Promise<CompletionMessage|undefined>{
 const configured=backupConfigured(env);
 const compatible=!tools.length&&messages.every(m=>['system','user','assistant'].includes(m.role)&&!m.tool_calls);
 const input=configured&&compatible?backupInput(messages):null;
 const plan=isItineraryIntent(intent);
 // The two free providers have independent clocks and cooldowns. A complete
 // plan needs a longer window than ordinary chat; a disabled backup never
 // enables Cloudflare or a paid provider. No speculative parallel requests.
 const primaryDeadline=primaryMs??(plan?PIP_PLAN_PRIMARY_MS:PIP_CHAT_PRIMARY_MS);
 const backupDeadline=backupMs??(plan?PIP_PLAN_BACKUP_MS:PIP_CHAT_BACKUP_MS);
 const judgeDraft=intent==='itinerary-draft'&&acceptDraft?acceptDraft:null;
 let primaryIncomplete:CompletionMessage|undefined;
 const attemptPrimary=async()=>{
  coolingDown(fetchImpl,'openrouter',now());
  try{
   const response=await openRouterCompletion(messages,tools,signal,{env,fetchImpl,intent,onAttempt,...(input?{maxAttempts:1,attemptTimeoutMs:primaryDeadline}:plan?{attemptTimeoutMs:primaryDeadline}:{})});
   if(judgeDraft&&!judgeDraft(response)){
    primaryIncomplete=response;
    console.warn('Pip draft routing',{provider:'openrouter',outcome:'invalid_draft'});
    throw Object.assign(Error('Free model did not return a valid draft.'),{status:502,code:'invalid_draft'});
   }
   if(judgeDraft){draftHealth.delete(fetchImpl);console.info('Pip draft routing',{provider:'openrouter',outcome:'valid_draft'});}
   return response;
  }catch(error){
   signal?.throwIfAborted();
   if(judgeDraft&&isTransient(error)&&(error as {status?:number}).status!==429)draftFailed(fetchImpl,now());
   if((error as {code?:string}).code!=='invalid_draft')pauseProvider(fetchImpl,'openrouter',now(),error);
   throw error;
  }
 };
 let cloudFirst=false;
 try{
  signal?.throwIfAborted();
  // Preserve the existing exact, protected-preview-only witness.
  if(input&&plan&&env.PIP_PREVIEW_BACKUP_WITNESS==='true'&&env.PIP_APPROVED_PREVIEW_REF===env.VERCEL_GIT_COMMIT_REF&&isPipPreviewApproved(env)){
   console.warn('Pip backup witness',{primary:'not_called',reason:'approved_preview_only'});
   throw new DOMException('Protected preview backup witness','TimeoutError');
  }
  if(judgeDraft&&input&&(draftHealth.get(fetchImpl)?.preferUntil??0)>now()&&!providerPaused(fetchImpl,'cloudflare',now())){
   cloudFirst=true;
   // This is an explicit policy decision, not a primary outage or quota charge.
   console.info('Pip draft routing',{provider:'cloudflare',outcome:'preferred_for_draft'});
   throw Object.assign(Error('Use proven free draft backup first.'),{status:502,code:'draft_preference'});
  }
  return await attemptPrimary();
 }catch(error){
  signal?.throwIfAborted();
  if(!input){
   console.warn('Pip backup decision',{outcome:'skipped',reason:!configured?(env.PIP_CLOUDFLARE_FREE_BACKUP!=='true'?'disabled':'configuration') : !compatible?'tool_context':'privacy'});
   if(primaryIncomplete)return primaryIncomplete;
   throw error;
  }
  const e=error as {name?:string;status?:number;upstreamStatus?:number;code?:string};
  if(!isTransient(e))throw error;
  console.warn('Pip backup decision',{outcome:'eligible',reason:cloudFirst?'draft_preference':e.code==='invalid_draft'?'invalid_draft':e.status===429?'rate_limit':e.name==='TimeoutError'?'timeout':'provider_unavailable',intent:plan?'itinerary':'chat'});
  // A backup daily pause is not proof that the independent primary is
  // exhausted. Carry the primary recovery window to the HTTP adapter so the
  // browser never blocks a recovered OpenRouter model until Cloudflare midnight.
  const nextPrimary=()=>Math.max(0,(cooldowns.get(fetchImpl)?.openrouter?.until??now())-now());
  const withPrimaryRecovery=(err:unknown)=>Object.assign(err as object,{primaryRetryAfterMs:nextPrimary()});
  const attemptBackup=async()=>{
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
    throw Object.assign(unavailable(),{upstreamStatus:response.status});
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
   const status=(backupError as {upstreamStatus?:number})?.upstreamStatus;
   throw Number.isInteger(status)?Object.assign(unavailable(),{upstreamStatus:status}):unavailable();
  }finally{recordProviderAttempt(onAttempt,{provider:'cloudflare',usage});}
  };
  let result:CompletionMessage;
  try{result=await attemptBackup();}
  catch(backupError){
   signal?.throwIfAborted();
   if(judgeDraft)draftBackupFailed(fetchImpl);
   if(cloudFirst&&isTransient(backupError)&&!providerPaused(fetchImpl,'openrouter',now())){
    try{return await attemptPrimary();}catch(primaryError){if(primaryIncomplete)return primaryIncomplete;throw primaryError;}
   }
   if(primaryIncomplete)return primaryIncomplete;
   throw backupError;
  }
  if(judgeDraft){
   if(judgeDraft(result)){
    draftBackupAccepted(fetchImpl,now());
    console.info('Pip draft routing',{provider:'cloudflare',outcome:'valid_draft'});
   }else{
    draftBackupFailed(fetchImpl);
    console.warn('Pip draft routing',{provider:'cloudflare',outcome:'invalid_draft'});
    // If the preferred provider underperforms, try the independent primary
    // once within the same sequential budget. Never make a third model call.
    if(cloudFirst&&!providerPaused(fetchImpl,'openrouter',now())){
     try{return await attemptPrimary();}catch(primaryError){
      signal?.throwIfAborted();
      if(primaryIncomplete)return primaryIncomplete;
      // The caller reports an incomplete plan and keeps the user's input.
      if(!isTransient(primaryError))throw primaryError;
     }
    }
   }
  }
  return result;
 }
}
