export const quickReplies=['Hello, Pip!','How are you?','Surprise me!','Tell me a travel joke'];
export function smallTalk(question: unknown,date=new Date()){
 const q=String(question).trim().toLowerCase().replace(/[!?.。！？，,]+$/,'').trim();
 if(/^(hi|hello|hey)(,? pip)?$/.test(q)||/^(你好|嗨|哈喽|你好呀)$/.test(q))return {text:/[\u4e00-\u9fff]/.test(q)?'你好呀，旅行者！今天想去哪里玩？':'Hey! Good to see you.'};
 if(/^(how are you( doing)?|how are you,? pip)$/.test(q))return {text:"I'm doing well! How's your day going?"};
 if(/^(good morning|good afternoon|good evening|good night)(,? pip)?$/.test(q))return {text:'Hello, traveler! '+(date.getHours()<11?'A fresh day for new adventures.':date.getHours()>=21?'Time to rest and dream of tomorrow.':'Hope your day has a little sparkle.')};
 if(/^(thanks|thank you|thank you,? pip|谢谢)$/.test(q))return {text:'Anytime!'};
 if(/^(what(?:['’]s| is) your favou?rite food|what food do you like|what do you like to eat)(,? pip)?$/.test(q))return {text:"Dumplings, if I could eat! Especially the crispy ones. How about you?"};
 if(/^(你最喜欢吃什么|你最喜欢的食物是什么|你喜欢吃什么)$/.test(q))return {text:'如果我能吃东西，我最想尝尝饺子！你呢？'};
 if(q==='surprise me')return {text:'A tiny adventure: pick a direction, find a new café, or explore a nearby park. Want to see ideas?',to:'/attractions',action:'Find something to do'};
 if(q==='tell me a travel joke')return {text:'Why did the suitcase feel so confident? It had everything packed!'};
 if(/^(bye|goodbye|see you|晚安)$/.test(q))return {text:'See you later! Take care.'};
 return null;
}

 // A narrow offline response only when a genuine model request fails.
 // Do not intercept travel questions, figurative phrases with other meanings, or crisis disclosures.
 export function offlineMoodReply(question: unknown){
  const q=String(question).trim().toLowerCase().replace(/’/g,"'").replace(/[!?.。！？，,]+$/,'').trim();
  if(/^(?:but\s+)?(?:i am|i'm|i feel|i'm feeling|i am feeling|feeling)\s+(?:a (?:bit|little) |really |quite |so )?(?:blue|sad|down|low|lonely)(?: today| right now)?$/.test(q))return "I'm having trouble connecting right now, but I'm sorry you're feeling down. Want to tell me what's been going on?";
  if(/^(?:但是|不过)?我(?:今天|现在)?(?:有点|很|挺)?(?:难过|伤心|不开心|孤单|心情不好)$/.test(q))return '我的聊天服务暂时连不上，不过听起来你今天不太开心。愿意说说发生了什么吗？';
  return null;
 }
