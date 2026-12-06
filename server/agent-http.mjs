import {runTravelAgent,validateRequest} from './travel-agent.mjs';
import {modelConfig,createModelCompletion} from './model-provider.mjs';
import {createDailyQuota,guardedCompletion} from './daily-quota.mjs';
// Public access is opt-in; shared daily quota is mandatory.
export function createAgentHandler({env=process.env,run=runTravelAgent,complete=createModelCompletion({env}),now=Date.now,quota=createDailyQuota({env,now})}={}){
 const hits=new Map();let active=0;
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const send=(status,message)=>res.status(status).json({message});
  if(req.method!=='POST'){res.setHeader('Allow','POST');return send(405,'POST required.');}
  if(env.AGENT_ENABLED!=='true'||!modelConfig(env)||(env.VERCEL_ENV!=='preview'&&env.AGENT_PUBLIC_ENABLED!=='true'))return send(503,'Pip’s chat is not available yet. You can still use the travel tips.');
  // Same-origin browser check mitigates cross-site misuse; it is not authentication.
  try{const u=new URL(req.headers.origin);if(u.protocol!=='https:'||u.host!==req.headers.host)return send(403,'Please open WanderWhiz to ask Pip.');}catch{return send(403,'Please open WanderWhiz to ask Pip.');}
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return send(415,'Send a JSON question.');
  let body;try{const raw=typeof req.body==='string'?req.body:Buffer.isBuffer(req.body)?req.body.toString('utf8'):JSON.stringify(req.body);if(!raw||Buffer.byteLength(raw)>8192)return send(413,'Your question is too long.');body=validateRequest(JSON.parse(raw));}catch(e){return send(e.status||400,'Enter a travel question of up to 500 characters.');}
  const time=now();for(const [key,h] of hits)if(h.until<=time)hits.delete(key);
  const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim().slice(0,100);
  if(active>=3||(!hits.has(ip)&&hits.size>=1000))return send(429,'Pip is busy. Try again in a minute.');
  const hit=hits.get(ip)||{count:0,until:time+60000};hits.set(ip,hit);
  if(++hit.count>3)return send(429,'Pip is busy. Try again in a minute.');
  active++;
  try{await quota.reserveQuestion(ip);const result=await run(body,{complete:guardedCompletion(complete,quota),signal:AbortSignal.timeout(24000)});return res.status(200).json({answer:result.answer});}
  catch(e){if(e.code==='DAILY_LIMIT')return res.status(429).json({code:'DAILY_LIMIT',message:e.message});if(e.code==='QUOTA_UNAVAILABLE')return send(503,e.message);return send(502,'Pip couldn’t answer just now. Please try again.');}
  finally{active--;}
 };
}
