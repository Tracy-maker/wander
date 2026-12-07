// Free models only. Never fall back to a billable model.
export const FREE_MODEL='openai/gpt-oss-20b:free';
export const FREE_ROUTER='openrouter/free';
const preferredByRequest=new WeakMap();
export function isAgentConfigured(env=process.env){
 return Boolean(env.OPENROUTER_API_KEY&&[FREE_MODEL,FREE_ROUTER].includes(env.OPENROUTER_MODEL));
}
export async function openRouterCompletion(messages,tools=[],signal,{env=process.env,fetchImpl=fetch}={}){
 if(!isAgentConfigured(env))throw Object.assign(Error('Free AI service is not configured.'),{status:503});
 let model=(signal&&preferredByRequest.get(signal))||env.OPENROUTER_MODEL;
 const request=async()=>fetchImpl('https://openrouter.ai/api/v1/chat/completions',{
  method:'POST',headers:{Authorization:'Bearer '+env.OPENROUTER_API_KEY,'Content-Type':'application/json','HTTP-Referer':'https://wander-liard.vercel.app','X-OpenRouter-Title':'WanderWhiz'},
  body:JSON.stringify({model,messages,max_tokens:1200,provider:{allow_fallbacks:true,require_parameters:true,max_price:{prompt:0,completion:0,request:0}},...(tools.length?{tools,tool_choice:'auto'}:{})}),signal
 });
 let response=await request();
 if([404,408,500,502,503,504].includes(response.status)&&model===FREE_MODEL){
  model=FREE_ROUTER;if(signal)preferredByRequest.set(signal,model);
  response=await request();
 }
 if(!response.ok){
  // Only log numeric upstream status; never log keys, prompts or provider response bodies.
  console.warn('Pip free provider status',response.status);
  throw Object.assign(Error('Free AI service unavailable.'),{status:response.status===429?429:502,upstreamStatus:response.status});
 }
 const payload=await response.json();
 const message=payload.choices?.[0]?.message;
 if(!message)throw Object.assign(Error('Free AI returned no answer.'),{status:502});
 return message;
}
