// Credentials and provider selection remain server-side. No cross-provider automatic forwarding.
export function modelConfig(env=process.env){
 const provider=String(env.AGENT_PROVIDER||'openai').toLowerCase();
 if(provider==='deepseek')return env.DEEPSEEK_API_KEY?{provider,key:env.DEEPSEEK_API_KEY,model:env.DEEPSEEK_MODEL||'deepseek-flash',url:'https://api.deepseek.com/chat/completions'}:null;
 if(provider==='qwen'){
  if(!env.DASHSCOPE_API_KEY)return null;
  const workspace=env.DASHSCOPE_WORKSPACE_ID;
  if(workspace&&!/^[a-zA-Z0-9-]{1,100}$/.test(workspace))return null;
  const host=workspace?workspace+'.cn-beijing.maas.aliyuncs.com':'dashscope.aliyuncs.com';
  return {provider,key:env.DASHSCOPE_API_KEY,model:env.QWEN_MODEL||'qwen-plus',url:'https://'+host+'/compatible-mode/v1/chat/completions'};
 }
 if(provider==='openai'&&env.OPENAI_API_KEY&&env.OPENAI_MODEL)return {provider,key:env.OPENAI_API_KEY,model:env.OPENAI_MODEL,url:'https://api.openai.com/v1/chat/completions'};
 return null;
}
export function createModelCompletion({env=process.env,fetchImpl=fetch}={}){
 return async function complete(messages,toolDefinitions,signal){
  const cfg=modelConfig(env);
  if(!cfg)throw Object.assign(Error('Optional AI service is not configured. Use the offline travel tips.'),{status:503});
  const providerOptions=cfg.provider==='openai'?{store:false,max_completion_tokens:900}:cfg.provider==='deepseek'?{max_tokens:900,thinking:{type:'disabled'}}:{max_tokens:900,enable_thinking:false};
  const response=await fetchImpl(cfg.url,{method:'POST',headers:{Authorization:'Bearer '+cfg.key,'Content-Type':'application/json'},body:JSON.stringify({model:cfg.model,messages,...providerOptions,...(toolDefinitions.length?{tools:toolDefinitions,tool_choice:'auto'}:{})}),signal,redirect:'error'});
  if(!response.ok)throw Object.assign(Error('AI provider unavailable. Check model access, quota and configuration.'),{status:502});
  return (await response.json()).choices?.[0]?.message;
 };
}
