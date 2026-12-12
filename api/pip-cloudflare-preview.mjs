import {CF_MODEL,cfCanDraft,createCloudflarePlan} from '../server/cloudflare-plan.mjs';
import {readItineraries,saveItinerary} from '../src/utils/pipItinerary.mjs';
export const BRANCH='test/pip-cloudflare-preview';
const fixtures={
 'plan-en':'Synthetic example. Draft an itinerary for Tokyo: two days, JPY 30000 including transit and food, excluding lodging, three activities per day at most. Museums and city walks. No operational detail or prices.',
 'plan-zh':'虚构行程测试：请规划东京两天，预算 30000 日元，不含住宿，每天安排一到三个活动，喜欢博物馆与城市漫步。不要写车次、营业时间或票价。活动标题和类型用简体中文；JSON 键名保持英文，currency 必须是 JPY 字符串，budget 必须是数字 30000（不加逗号），time 必须是字符串，每项 estimate 必须是 null。只返回 JSON。'
};
export function createCloudflarePreviewHandler({env=process.env,run=createCloudflarePlan,now=Date.now}={}){
 let active=false,count=0,period=0;
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
  if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==BRANCH)return res.status(404).json({message:'Not found.'});
  if(req.method!=='GET')return res.status(405).json({message:'GET required.'});
  const q=req.query||{};
  if(typeof q.fixture!=='string'||!Object.hasOwn(fixtures,q.fixture)||Object.keys(q).some(k=>k!=='fixture'))return res.status(400).json({message:'Choose a fixed fixture.'});
  if(!cfCanDraft(env))return res.status(503).json({message:'Preview credentials are not available.'});
  const stamp=now();if(stamp-period>=60000){period=stamp;count=0;}
  if(active||count>=6)return res.status(429).json({message:'Preview API busy.'});
  active=true;count++;
  try{
   const draft=await run(fixtures[q.fixture],{env,maxMs:16000,signal:AbortSignal.timeout(22000)});
   if(draft.budget!==30000||draft.currency!=='JPY'||draft.days.length!==2||draft.days.some(d=>d.items.length>3))return res.status(422).json({message:'Fixture did not keep the requested scope.'});
   let value;const local={getItem:()=>value,setItem:(_key,next)=>{value=next;}};
   const saved=saveItinerary(local,draft);
   return res.status(200).json({fixture:q.fixture,model:CF_MODEL,canSaveAndReopen:readItineraries(local)[0]?.id===saved.id,draft});
  }catch(err){return res.status(err.status||((err.name==='TimeoutError'||err.name==='AbortError')?504:502)).json({message:'Preview fixture failed.',reason:err.code||'unavailable'});}
  finally{active=false;}
 };
}
export default createCloudflarePreviewHandler();
