import {validateItinerary} from '../src/utils/pipItinerary.mjs';
export const CF_MODEL='@cf/openai/gpt-oss-20b';
const PLAN_SCHEMA={type:'object',properties:{destination:{type:'string'},budget:{type:'number'},currency:{type:'string'},days:{type:'array',items:{type:'object',properties:{items:{type:'array',items:{type:'object',properties:{title:{type:'string'},time:{type:'string'},category:{type:'string'},estimate:{type:['number','null']}},required:['title','time','category','estimate']}}},required:['items']}}},required:['destination','budget','currency','days']};
export const cfCanDraft=(env=process.env)=>/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID||'')&&Boolean(env.CLOUDFLARE_API_TOKEN);
const problem=(status,code)=>Object.assign(Error('Itinerary service unavailable'),{status,code});
function resultText(data){
 const r=data?.result??data;
 if(typeof r?.response==='string'&&r.response.trim())return r.response;
 if(r?.response&&typeof r.response==='object'&&Array.isArray(r.response.days))return JSON.stringify(r.response);
 if(typeof r?.output_text==='string'&&r.output_text.trim())return r.output_text;
 const o=r?.output?.flatMap(x=>x?.type==='message'?(x.content||[]):[])?.filter(x=>x.type==='output_text'&&typeof x.text==='string').map(x=>x.text).join('');
 if(o)return o;
 return r?.choices?.[0]?.message?.content||'';
}
function clearDraft(raw){
 if(typeof raw!=='string'||!raw.trim())throw problem(422,'empty_model_output');
 let payload;
 try{payload=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));}
 catch{throw problem(422,'invalid_json');}
 try{
  const draft=validateItinerary(payload);
  return {...draft,days:draft.days.map(d=>({...d,items:d.items.map(i=>({...i,estimate:null}))}))};
 }catch{throw problem(422,'invalid_plan_shape');}
}
export async function createCloudflarePlan(prompt,{env=process.env,signal,fetchImpl=fetch,maxMs=11000}={}){
 if(!cfCanDraft(env))throw problem(503,'missing_preview_config');
 const timer=AbortSignal.timeout(maxMs);
 const stop=signal?AbortSignal.any([signal,timer]):timer;
 const res=await fetchImpl('https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/ai/run/'+CF_MODEL,{
  method:'POST',headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},
  body:JSON.stringify({messages:[
   {role:'system',content:'You draft day-by-day itineraries for Pip in the user’s language. Return only JSON with destination, budget, currency and days. Each day has items with title, time, category and estimate. Do not invent route lines, travel times, opening hours, admissions, availability or prices. Time is a suggested scheduling slot only or an empty string. All estimate values must be null. Use real-known place names only when confident, otherwise use general activities; never include coordinates. Keep JSON keys in English even if the itinerary is not in English. Currency must be the uppercase three-letter ISO code, budget must be a plain JSON number, and time must be a string. Follow the number of days, currency and budget provided.'},
   {role:'user',content:prompt}],max_tokens:2800,temperature:0.1,reasoning_effort:'low',response_format:{type:'json_schema',json_schema:PLAN_SCHEMA}}),signal:stop
 });
 if(!res.ok)throw problem(res.status===429?429:502,'cloudflare_'+res.status);
 const data=await res.json();if(data?.success===false)throw problem(502,'cloudflare_unavailable');
 stop.throwIfAborted();return clearDraft(resultText(data));
}
export async function tryPlanWithFallback({primary,backup,signal}){
 signal?.throwIfAborted();
 try{return {draft:validateItinerary(await primary()),provider:'cloudflare'};}catch(e){signal?.throwIfAborted();if(!backup)throw e;}
 const draft=validateItinerary(await backup());
 return {draft,provider:'openrouter'};
}
