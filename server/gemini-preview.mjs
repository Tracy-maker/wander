import {loadForecast} from './travel-agent.mjs';
import {readItineraries, saveItinerary, validateItinerary} from '../src/utils/pipItinerary.mjs';

export const MODEL='gemini-3.5-flash-lite';
export const BRANCH='test/pip-gemini-preview';
const url='https://generativelanguage.googleapis.com/v1beta/models/'+MODEL+':generateContent';
const tokyo={lat:35.6812,lng:139.7671,label:'Tokyo'};
const forecastTool={name:'get_forecast',description:'Read current weather at the fixed public city-centre coordinates for this fixture.',parameters:{type:'object',properties:{}}};
const planSchema={type:'object',required:['destination','budget','currency','days'],properties:{
 destination:{type:'string'},budget:{type:'number'},currency:{type:'string'},
 days:{type:'array',minItems:2,maxItems:2,items:{type:'object',required:['items'],properties:{
  items:{type:'array',minItems:1,maxItems:3,items:{type:'object',required:['title','time','category','estimate'],properties:{
   title:{type:'string'},time:{type:'string'},category:{type:'string'},estimate:{type:['number','null']}
  }}}
 }}}
}};
const tripFixtures=Object.freeze({
 'plan-au':Object.freeze({city:'Melbourne',currency:'AUD',budget:300}),
 'plan-nz':Object.freeze({city:'Auckland',currency:'NZD',budget:320}),
 'plan-sg':Object.freeze({city:'Singapore',currency:'SGD',budget:240}),
 'plan-my':Object.freeze({city:'Kuala Lumpur',currency:'MYR',budget:600}),
 'plan-th':Object.freeze({city:'Bangkok',currency:'THB',budget:4500}),
});
const scenarios=new Set(['weather','plan-en','plan-zh',...Object.keys(tripFixtures)]);
export const isPrivatePreview=(env)=>env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF===BRANCH;
const failure=(status,code)=>Object.assign(Error('Gemini preview test failed'),{status,code});
const user=text=>({role:'user',parts:[{text}]});
const instructions=text=>({parts:[{text}]});
const answerParts=data=>data?.candidates?.[0]?.content?.parts||[];
const textOf=parts=>parts.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('').trim();

async function generate(key,payload,{fetchImpl,signal}){
 const res=await fetchImpl(url,{method:'POST',headers:{'x-goog-api-key':key,'Content-Type':'application/json'},body:JSON.stringify(payload),signal});
 if(!res.ok)throw failure(res.status===429?429:502,'google_'+res.status);
 return answerParts(await res.json());
}

export async function runGeminiFixture(fixture,{key,signal,fetchImpl=fetch,getForecast=loadForecast}={}){
 if(!scenarios.has(fixture)||typeof key!=='string'||!key.trim())throw failure(400,'bad_fixture');
 if(fixture==='weather'){
  const first=user('Synthetic test, no personal information. Use get_forecast to check the current weather in Tokyo and tell me the temperature and condition. Do not guess.');
  const tool={functionDeclarations:[forecastTool]};
  const base={systemInstruction:instructions('You are Pip. Use only the supplied forecast for live weather facts. Never estimate the weather; if unavailable, say so.'),tools:[tool],generationConfig:{maxOutputTokens:800}};
  const model=await generate(key,{...base,contents:[first],toolConfig:{functionCallingConfig:{mode:'ANY',allowedFunctionNames:['get_forecast']}}},{fetchImpl,signal});
  const calls=model.filter(p=>p.functionCall);
  if(calls.length!==1||calls[0].functionCall.name!=='get_forecast'||Object.keys(calls[0].functionCall.args||{}).length)throw failure(422,'no_grounded_forecast');
  const data=await getForecast(tokyo,{signal});
  if(!Number.isFinite(data?.current?.temperature))throw failure(502,'weather_unavailable');
  const temperatureC=data.current.temperature,weatherCode=data.current.code;
  const response={name:'get_forecast',response:{temperatureC,weatherCode}};
  if(calls[0].functionCall.id)response.id=calls[0].functionCall.id;
  // Preserve Google's full returned model parts, including opaque thought signatures.
  const done=await generate(key,{...base,contents:[first,{role:'model',parts:model},{role:'user',parts:[{functionResponse:response}]}],toolConfig:{functionCallingConfig:{mode:'NONE'}}},{fetchImpl,signal});
  const answer=textOf(done);
  if(!answer||!answer.includes(String(Math.round(temperatureC)))&&!answer.includes(String(temperatureC)))throw failure(422,'forecast_answer_not_grounded');
  return {fixture,model:MODEL,weatherToolUsed:true,temperatureC,answer};
 }
 const zh=fixture==='plan-zh';
 const trip=tripFixtures[fixture]??{city:'Tokyo',currency:'JPY',budget:30000};
 const prompt=zh
  ?'这是虚构数据测试。安排东京两天，预算30000日元，不含住宿。每天最多3个活动。可写建议时间，但不要写地铁线路、票价、营业时间或任何未核实详情。每项费用 estimate 必须为 null。'
  :'This is a synthetic test. Plan two days in '+trip.city+' with a '+trip.currency+' '+trip.budget+' budget, excluding lodging. At most three activities per day. Suggested visit times are okay. Do not state transit lines, ticket prices, opening hours or unverified details. Every activity estimate must be null.';
 const parts=await generate(key,{systemInstruction:instructions('Draft a simple itinerary for Pip. Follow the JSON schema and the provided budget and currency. Do not invent operational facts or prices.'),contents:[user(prompt)],generationConfig:{responseMimeType:'application/json',responseJsonSchema:planSchema,maxOutputTokens:2600}},{fetchImpl,signal});
 let draft;try{draft=validateItinerary(JSON.parse(textOf(parts)));}catch{throw failure(422,'no_saveable_plan');}
 if(draft.currency!==trip.currency||draft.budget!==trip.budget||(tripFixtures[fixture]&&!draft.destination.toLowerCase().includes(trip.city.toLowerCase()))||draft.days.length!==2||draft.days.some(d=>d.items.length>3||d.items.some(i=>i.estimate!==null)))throw failure(422,'fixture_rules_failed');
 let stored;const scratch={getItem:()=>stored,setItem:(_key,value)=>{stored=value;}};
 const saved=saveItinerary(scratch,draft),reopened=readItineraries(scratch)[0];
 if(reopened?.id!==saved.id||reopened.days.length!==2)throw failure(422,'save_reopen_failed');
 return {fixture,model:MODEL,canSaveAndReopen:true,draft};
}

export function createGeminiPreviewHandler({env=process.env,run=runGeminiFixture,now=Date.now}={}){
 let count=0,period=0,active=false;
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!isPrivatePreview(env))return res.status(404).json({message:'Not found.'});
  if(req.method!=='GET')return res.status(405).json({message:'GET required.'});
  const q=req.query||{};
  if(Object.keys(q).some(key=>key!=='fixture')||!scenarios.has(q.fixture))return res.status(400).json({message:'Choose a fixed preview fixture.'});
  if(!env.GEMINI_API_KEY)return res.status(503).json({message:'Preview key not available.'});
  const time=now();if(time-period>=60000){period=time;count=0;}
  if(active||count>=6)return res.status(429).json({message:'Preview API busy.'});
  active=true;count++;
  try{return res.status(200).json(await run(q.fixture,{key:env.GEMINI_API_KEY,signal:AbortSignal.timeout(23000)}));}
  catch(e){return res.status(e.status||((e.name==='TimeoutError'||e.name==='AbortError')?504:502)).json({message:'Preview fixture failed.',reason:e.code||'unavailable'});}
  finally{active=false;}
 };
}
