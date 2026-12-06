// Free-model-only adapter. Never switch to a paid model or external provider automatically.
export function modelConfig(env=process.env){
 const provider=String(env.AGENT_PROVIDER||'glm').toLowerCase();
 if(provider!=='glm'||!env.ZHIPU_API_KEY)return null;
 if(env.GLM_MODEL&&env.GLM_MODEL!=='glm-4.7-flash')return null;
 return {provider,key:env.ZHIPU_API_KEY,model:'glm-4.7-flash',url:'https://open.bigmodel.cn/api/paas/v4/chat/completions'};
}
export function createModelCompletion({env=process.env,fetchImpl=fetch}={}){
 return async function complete(messages,toolDefinitions,signal){
  const cfg=modelConfig(env);
  if(!cfg)throw Object.assign(Error('Free AI service is not configured. Use the offline travel tips.'),{status:503});
  const response=await fetchImpl(cfg.url,{method:'POST',headers:{Authorization:'Bearer '+cfg.key,'Content-Type':'application/json'},body:JSON.stringify({model:cfg.model,messages,max_tokens:900,thinking:{type:'disabled'},...(toolDefinitions.length?{tools:toolDefinitions,tool_choice:'auto'}:{})}),signal,redirect:'error'});
  if(!response.ok)throw Object.assign(Error('Free AI provider unavailable or rate limited.'),{status:502});
  return (await response.json()).choices?.[0]?.message;
 };
}
