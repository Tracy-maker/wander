// Keep model selection server-side and fail closed rather than use a paid model.
export const FREE_MODEL = 'openai/gpt-oss-20b:free';
export function isAgentConfigured(env=process.env) {
 return Boolean(env.OPENROUTER_API_KEY && env.OPENROUTER_MODEL===FREE_MODEL);
}
export async function openRouterCompletion(messages,tools=[],signal,{env=process.env,fetchImpl=fetch}={}) {
 if(!isAgentConfigured(env))throw Object.assign(Error('Free AI service is not configured.'),{status:503});
 const response=await fetchImpl('https://openrouter.ai/api/v1/chat/completions',{
  method:'POST',headers:{Authorization:'Bearer '+env.OPENROUTER_API_KEY,'Content-Type':'application/json'},
  body:JSON.stringify({model:FREE_MODEL,messages,max_tokens:900,provider:{allow_fallbacks:false,require_parameters:true,max_price:{prompt:0,completion:0}},...(tools.length?{tools,tool_choice:'auto'}:{})}),signal
 });
 if(!response.ok)throw Object.assign(Error('Free AI service unavailable. Offline travel tips are available.'),{status:response.status===429?429:502});
 const message=(await response.json()).choices?.[0]?.message;
 if(!message)throw Object.assign(Error('Free AI returned no answer.'),{status:502});
 return message;
}
