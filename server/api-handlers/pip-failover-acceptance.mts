import {createAgentHandler} from '../agent-http.mts';
import {pipFreeCompletion} from '../pip-free-failover.mts';
import {saveItinerary,readItineraries} from '../../src/utils/pipItinerary.ts';

const branch='test/pip-cloudflare-preview';
const candidate='530ecdcc83c15cb208110e9cc4f66a32cd5ee9a0';
const model='@cf/openai/gpt-oss-20b';
const prompt='Plan a 2-day trip to Tokyo. Total budget 30000 JPY. I like museums and city walks. Suggest up to three activities on each day. No opening times, specific prices or bookings. Put unknown estimates as null.';
export function createAcceptance(env=process.env,liveFetch=fetch){
 let active=false, lastLive=0;
 return async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  const send=(code,val)=>res.status(code).json(val);
  if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==branch)return send(404,{message:'Not found.'});
  if(req.method!=='GET')return send(405,{message:'GET required.'});
  const keys=Object.keys(req.query||{}), fixture=req.query?.fixture;
  if(keys.length!==1||!['check','rate-limited','timeout','both-unavailable'].includes(fixture))return send(400,{message:'Select a fixed QA fixture.'});
  if(fixture==='check')return send(200,{candidate,provider:'cloudflare',model});
  const isLive=fixture!=='both-unavailable';
  if(isLive&&(!/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID||'')||!env.CLOUDFLARE_API_TOKEN))return send(503,{candidate,reason:'preview_cloudflare_not_configured'});
  const started=Date.now();
  if(active||(isLive&&started-lastLive<15000))return send(429,{reason:'qa_run_busy'});
  active=true;if(isLive)lastLive=started;
  try{
   const qaEnv={...env,AGENT_ENABLED:'true',AGENT_METRICS_ENABLED:'false',OPENROUTER_API_KEY:'fixture-only-no-network',OPENROUTER_MODEL:'openrouter/free',PIP_CLOUDFLARE_FREE_BACKUP:'true',...(isLive?{}:{CLOUDFLARE_ACCOUNT_ID:'0'.repeat(32),CLOUDFLARE_API_TOKEN:'fixture-only-no-network'})};
   const counts={primary:0,backup:0}; let code=500,body,backupStatus=null;
   const fetchImpl=async (target, init)=>{
    const url=new URL(String(target));
    if(url.origin==='https://openrouter.ai'&&url.pathname==='/api/v1/chat/completions'){
     counts.primary++;
     if(fixture==='timeout'){
      const signal=init.signal;
      await new Promise((_,reject)=>{if(signal.aborted)reject(signal.reason);else signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});
     }
     return new Response(null,{status:429});
    }
    if(url.origin!=='https://api.cloudflare.com'||url.pathname!==('/client/v4/accounts/'+qaEnv.CLOUDFLARE_ACCOUNT_ID+'/ai/run/'+model)||init?.method!=='POST'||counts.backup!==0)throw Error('Unexpected QA upstream');
    counts.backup++;
    if(!isLive)return new Response(null,{status:503});
    const response=await liveFetch(url,init);
    backupStatus=response.status;return response;
   };
   const handler=createAgentHandler({env:qaEnv,complete:(messages,tools,signal,opts)=>pipFreeCompletion(messages,tools,signal,{...opts,fetchImpl})});
   const host='qa.wander.invalid';
   await handler({method:'POST',headers:{host,origin:'https://'+host,'content-type':'application/json'},body:{question:prompt}},{
    setHeader:()=>{},status:status=>({json:payload=>{code=status;body=payload;}}),
   });
   const draft=body?.itinerary, dayItems=draft?.days?.map(day=>day.items.length)??[];
   let savedAndReopened=false;
   if(draft&&/^tokyo\b/i.test(draft.destination)&&draft.currency==='JPY'&&draft.budget===30000&&dayItems.length===2&&dayItems.every(n=>n>=1&&n<=3)&&draft.conversation?.length===0){
    const storage=new Map(); const device={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
    const saved=saveItinerary(device,draft), reopened=readItineraries(device).find(t=>t.id===saved.id);
    savedAndReopened=reopened?.destination===draft.destination&&reopened?.days?.length===2;
   }
   const handled=isLive?code===200&&backupStatus===200&&savedAndReopened:code===502&&!draft&&/try again/i.test(body?.message??'');
   const passed=handled&&counts.primary===1&&counts.backup===1;
   return send(passed?200:422,{candidate,fixture,passed,primarySimulated:true,backupReal:isLive,attempts:counts,backupStatus,appStatus:code,dayItems,savedAndReopened,elapsedMs:Date.now()-started});
  }catch{return send(500,{candidate,reason:'qa_handler_failed'});}
  finally{active=false;}
 };
}
export default createAcceptance();
