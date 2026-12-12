import {openRouterCompletion,reportedUsage,recordProviderAttempt} from './free-ai.mjs';
import type {AgentMessage,CompletionMessage,ProviderAttempt,TokenUsage} from './free-ai.mjs';

const MODEL='@cf/openai/gpt-oss-20b';
type Options={env?:NodeJS.ProcessEnv; fetchImpl?:typeof fetch; primaryMs?:number; backupMs?:number; onAttempt?:(attempt:ProviderAttempt)=>void};
const transient=new Set([404,408,429,500,502,503,504]);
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
 {env=process.env,fetchImpl=fetch,primaryMs=6500,backupMs=11000,onAttempt}:Options={}):Promise<CompletionMessage|undefined>{
 const eligible=backupConfigured(env)&&!tools.length&&messages.every(m=>['system','user','assistant'].includes(m.role)&&!m.tool_calls);
 const input=eligible?backupInput(messages):null;
 if(!input)return openRouterCompletion(messages,tools,signal,{env,fetchImpl,onAttempt});
 try{return await openRouterCompletion(messages,tools,signal,{env,fetchImpl,maxAttempts:1,attemptTimeoutMs:primaryMs,onAttempt});}
 catch(error){
  signal?.throwIfAborted();
  const e=error as {name?:string;status?:number;upstreamStatus?:number};
  if(e.upstreamStatus!==undefined?!transient.has(e.upstreamStatus):e.name!=='TimeoutError'&&e.status!==502)throw error;
  const timeout=AbortSignal.timeout(backupMs);
  const deadline=signal?(AbortSignal as typeof AbortSignal & {any(signals:AbortSignal[]):AbortSignal}).any([signal,timeout]):timeout;
  let usage:TokenUsage={};
  try{
   const response=await fetchImpl('https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/ai/run/'+MODEL,{
    method:'POST',headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},
    body:JSON.stringify({messages:input,max_tokens:input.some(m=>m.role==='user'&&/itinerary|plan.{0,30}trip|行程/i.test(m.content))?2400:650,reasoning_effort:'low'}),signal:deadline
   });
   if(response.status===429)throw Object.assign(unavailable(),{status:429});
   if(!response.ok)throw unavailable();
   const data=await response.json();
   deadline.throwIfAborted();
   if(data?.success===false)throw unavailable();
   const result=data?.result??data;
   usage={...reportedUsage(data?.usage),...reportedUsage(result?.usage)};
   const content=result?.choices?.[0]?.message?.content??result?.response??result?.output_text
    ??(Array.isArray(result?.output)?result.output.flatMap((o:{type?:string;content?:{type?:string;text?:string}[]})=>o.type==='message'&&Array.isArray(o.content)?o.content:[]).filter((c:{type?:string})=>c.type==='output_text').map((c:{text?:string})=>c.text||'').join(''):'');
   if(typeof content!=='string'||!content.trim())throw unavailable();
   return {content};
  }catch(backupError){
   signal?.throwIfAborted();
   if(timeout.aborted)throw timeout.reason;
   if((backupError as {status?:number})?.status===429)throw Object.assign(unavailable(),{status:429});
   throw unavailable();
  }finally{recordProviderAttempt(onAttempt,{provider:'cloudflare',usage});}
 }
}
