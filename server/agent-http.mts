import {runTravelAgent,isAgentConfigured,validateRequest} from './travel-agent.mjs';
import {pipFreeCompletion} from './pip-free-failover.mjs';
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
type HttpError = {name?: string; status?: number; upstreamStatus?: number; message?: string};
type HandlerOptions = {env?: NodeJS.ProcessEnv; run?: typeof runTravelAgent; complete?: typeof pipFreeCompletion; now?: () => number; requestTimeoutMs?: number};
// Public model access is deliberately opt-in. In-memory throttling is not a global quota.
export function createAgentHandler({env=process.env,run=runTravelAgent,complete=(messages,tools,signal)=>pipFreeCompletion(messages,tools,signal,{env}),now=Date.now,requestTimeoutMs=24000}: HandlerOptions={}){
 const hits=new Map<string,{count:number;until:number}>();let active=0;
 return async function handler(req: ApiRequest,res: ApiResponse){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const send=(status: number,message: string,retrySeconds=60)=>{
   if(status===429)res.setHeader('Retry-After',String(Math.max(1,retrySeconds)));
   return res.status(status).json({message});
  };
  if(req.method!=='POST'){res.setHeader('Allow','POST');return send(405,'POST required.');}
  if(env.AGENT_ENABLED!=='true'||!isAgentConfigured(env)||(env.VERCEL_ENV!=='preview'&&env.AGENT_PUBLIC_ENABLED!=='true'))return send(503,'Pip’s chat is not available yet. You can still use the travel tips.');
  // Same-origin browser check mitigates cross-site misuse; it is not authentication.
  try{const u=new URL(req.headers.origin as string);if(u.protocol!=='https:'||u.host!==req.headers.host)return send(403,'Please open WanderWhiz to ask Pip.');}catch{return send(403,'Please open WanderWhiz to ask Pip.');}
  if(!/^application\/json(?:\s*;|$)/i.test((req.headers['content-type']||'') as string))return send(415,'Send a JSON question.');
  let body;try{const raw=typeof req.body==='string'?req.body:Buffer.isBuffer(req.body)?req.body.toString('utf8'):JSON.stringify(req.body);if(!raw||Buffer.byteLength(raw)>8192)return send(413,'Your question is too long.');body=validateRequest(JSON.parse(raw));}catch(e){return send((e as HttpError).status||400,'Enter a travel question of up to 500 characters.');}
  const time=now();for(const [key,h] of hits)if(h.until<=time)hits.delete(key);
  const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim().slice(0,100);
  if(active>=3||(!hits.has(ip)&&hits.size>=1000))return send(429,'Pip is busy. Try again in a minute.');
  const hit=hits.get(ip)||{count:0,until:time+60000};hits.set(ip,hit);
  if(++hit.count>3)return send(429,'Pip is busy. Try again in a minute.',Math.ceil((hit.until-time)/1000));
  active++;
  const controller=new AbortController();
  let timer: ReturnType<typeof setTimeout>|undefined, outcome:'ok'|'draft_incomplete'|'timeout'|'rate_limited'|'unavailable'='unavailable';
  const deadline=new Promise<never>((_resolve,reject)=>{
   timer=setTimeout(()=>{
    const error=new DOMException('Pip request deadline','TimeoutError');
    reject(error);controller.abort(error);
   },requestTimeoutMs);
  });
  try{
   // The adapter still finishes on time if a provider never settles or ignores its signal.
   const result: AgentResult=await Promise.race([deadline,run(body,{complete,signal:controller.signal})]);
   outcome=result.itineraryIncomplete?'draft_incomplete':'ok';
   return res.status(200).json({answer:result.answer,...(result.itinerary?{itinerary:result.itinerary}:{}),...(result.itineraryIncomplete?{itineraryIncomplete:true}:{})});
  }
  catch(error){
   const e=(error||{}) as HttpError,timeout=controller.signal.aborted||e.name==='TimeoutError'||e.name==='AbortError';
   outcome=timeout?'timeout':e.status===429?'rate_limited':'unavailable';
   console.warn('Pip chat failure',{timeout,status:e.status??null,upstreamStatus:e.upstreamStatus??null});
   return send(timeout?504:e.status===429?429:502,timeout?'Pip took too long to respond. Please try again.':'Pip is temporarily unavailable. Please try again.');
  }
  finally{
   clearTimeout(timer);active--;
   if(env.AGENT_METRICS_ENABLED==='true')console.info('Pip request',{outcome,elapsedMs:Math.max(0,now()-time)});
  }
 };
}
