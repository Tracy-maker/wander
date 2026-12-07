// Temporary preview-only smoke test. Never merge into production.
import {isAgentConfigured,openRouterCompletion} from '../server/free-ai.mjs';
import {runTravelAgent} from '../server/travel-agent.mjs';
let result;
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'||process.env.VERCEL_ENV!=='preview')return res.status(404).json({ok:false});
 if(process.env.AGENT_ENABLED!=='true'||!isAgentConfigured())return res.status(503).json({ok:false,stage:'configuration',keyPresent:Boolean(process.env.OPENROUTER_API_KEY),modelMatches:process.env.OPENROUTER_MODEL==='openai/gpt-oss-20b:free',enabled:process.env.AGENT_ENABLED==='true'});
 if(!result)result=(async()=>{
  let upstreamStatus=null;
  const complete=(messages,tools,signal)=>openRouterCompletion(messages,tools,signal,{fetchImpl:async(url,options)=>{
   const r=await fetch(url,options);upstreamStatus=r.status;return r;
  }});
  try{
   const r=await runTravelAgent({question:'What time is it in Tokyo? Use the city time tool.',location:null},{complete,signal:AbortSignal.timeout(22000)});
   return {ok:true,stage:'agent',upstreamStatus,answer:r.answer,tools:r.trace};
  }catch(e){return {ok:false,stage:'agent',upstreamStatus,reason:e.name==='TimeoutError'||e.name==='AbortError'?'timeout':e.message==='Travel assistant tool limit reached.'?'tool-limit':e.message==='AI did not return a response.'?'empty-answer':'provider-or-agent-error'};}
 })();
 const out=await result;return res.status(out.ok?200:502).json(out);
}
