export const quickReplies=['Hello, Pip!','How are you?','Surprise me!','Tell me a travel joke'];
const travelJokes={
 en:[
  'I packed for a weekend. My suitcase thought we were moving.',
  'A map and a compass went on holiday. The map kept making plans; the compass just pointed out the flaws.',
  'I asked the train for travel advice. It told me to stay on track.',
  'My carry-on and I agreed to pack light. It took the agreement much more seriously than I did.',
  'Why did the passport look so proud? It was collecting stamps without ever posting a letter.',
  'I took the scenic route. My map called it a mistake, but my camera disagreed.',
 ],
 zh:[
  '我说周末出去玩两天，行李箱说：你这是准备搬家吧？',
  '地图问指南针：今天去哪儿？指南针说：我只负责指方向，不负责替你做决定。',
  '我问火车旅行有什么秘诀。它说：别跑偏，顺着轨道来。',
  '我说要轻装出门。行李箱很配合，是我没配合。',
  '护照最喜欢什么？盖章。它一封信没寄，倒是攒了不少邮戳。',
  '导航说我走错路了，相机说我走对了。',
 ],
} as const;
export function travelJokeLanguage(question:unknown):'en'|'zh'|null{
 const q=String(question).trim().toLowerCase().replace(/[!?.。！？，,]+$/,'').trim();
 if(/^(?:please )?(?:tell me (?:a |another )?(?:travel )?joke|another (?:travel )?joke|one more (?:travel )?joke)(?:,? please)?$/.test(q))return 'en';
 if(/^(?:请|再|请再)?(?:给我)?(?:讲|说)(?:一个|个|一则)?(?:旅行|旅游|出游)?笑话(?:吧|好吗)?$|^(?:再来|换)(?:一个|个)(?:旅行|旅游)?笑话(?:吧)?$/u.test(q))return 'zh';
 return null;
}
const conversationReplies={
 hello:['Hey! Good to see you.','Hi there! What’s on your mind?','Hello! Happy to chat. Where shall we start?'],
 checkInEn:["I'm doing well! How's your day going?","I'm here and ready to explore. How are things with you?","Doing well, thanks for asking. Anything nice planned today?"],
 checkInZh:['挺好的，谢谢你问！你今天怎么样？','我在这儿呢，随时可以陪你聊。你今天还好吗？','挺好呀！你今天有什么想做的事吗？'],
} as const;
const surprises={
 surpriseEn:[
  {text:'Pick a park you’ve never been to and look for the oldest tree you can find.',to:'/attractions',action:'Find a park'},
  {text:'Take a pastry detour. Pick a bakery you’ve never tried and ask what they baked this morning.',to:'/attractions?view=food',action:'Explore food'},
  {text:'Make today a gallery day: find a small exhibition and pick one piece you’d take home if you could.',to:'/attractions',action:'Find an exhibition spot'},
  {text:'Check what’s on and choose something you wouldn’t normally pick: live music, a market or a workshop.',to:'/events',action:'See what’s on'},
  {text:'Try a short photo walk. Give yourself one theme, like blue doors or interesting shadows.',to:'/attractions',action:'Explore a neighborhood'},
  {text:'Find a quiet spot by the water. Bring a snack and give yourself twenty minutes with nowhere else to be.',to:'/attractions',action:'Find somewhere to go'},
 ],
 surpriseZh:[
  {text:'挑一个从没去过的公园，看看能不能找到里面最老的一棵树。',to:'/attractions',action:'找个公园'},
  {text:'绕路去一家没试过的面包店，问问他们今天早上烤了什么。',to:'/attractions?view=food',action:'找点好吃的'},
  {text:'逛个小展，挑一件你最想带回家的作品。',to:'/attractions',action:'找个地方逛展'},
  {text:'去看看今天有什么活动，选一个平时不会考虑的：演出、市集，或者手作课。',to:'/events',action:'看看有什么活动'},
  {text:'出去散个步，给照片定个主题，比如蓝色的门，或者有意思的影子。',to:'/attractions',action:'探索附近街区'},
  {text:'找个靠水的安静角落，带一点零食，给自己二十分钟不用赶路的时间。',to:'/attractions',action:'找个想去的地方'},
 ],
} as const;
function normalizedQuestion(question:unknown){
 return String(question).trim().toLowerCase().replace(/[!?.。！？，,]+$/,'').trim();
}
export function smallTalkRotationKey(question:unknown){
 const q=normalizedQuestion(question);
 const language=travelJokeLanguage(q);
 if(language)return language==='en'?'jokeEn':'jokeZh';
 if(q==='surprise me')return 'surpriseEn';
 if(/^(给我(?:来)?个惊喜|来个惊喜|给我一个惊喜)$/u.test(q))return 'surpriseZh';
 if(/^(hi|hello|hey)(,? pip)?$/.test(q))return 'hello';
 if(/^(你好|嗨|哈喽|你好呀)(?:[，, ]*pip)?$/i.test(q))return 'hello';
 if(/^(how are you( doing)?|how are you,? pip)$/.test(q))return 'checkInEn';
 if(/^(你好吗|你还好吗|你今天怎么样|你怎么样)$/.test(q))return 'checkInZh';
 return null;
}
export function smallTalk(question: unknown,date=new Date(),replyIndex=0){
 const q=normalizedQuestion(question);
 const key=smallTalkRotationKey(q);
 const cursor=Number.isSafeInteger(replyIndex)&&replyIndex>=0?replyIndex:0;
 if(key==='surpriseEn'||key==='surpriseZh')return surprises[key][cursor%surprises[key].length];
 if(key){
  const bank=key==='jokeEn'?travelJokes.en:key==='jokeZh'?travelJokes.zh:conversationReplies[key];
  return {text:bank[cursor%bank.length]};
 }
 if(/^(good morning|good afternoon|good evening|good night)(,? pip)?$/.test(q))return {text:'Hello, traveler! '+(date.getHours()<11?'A fresh day for new adventures.':date.getHours()>=21?'Time to rest and dream of tomorrow.':'Hope your day has a little sparkle.')};
 if(/^(thanks|thank you|thank you,? pip|谢谢)$/.test(q))return {text:'Anytime!'};
 if(/^(what(?:['’]s| is) your favou?rite food|what food do you like|what do you like to eat)(,? pip)?$/.test(q))return {text:"Dumplings, if I could eat! Especially the crispy ones. How about you?"};
 if(/^(你最喜欢吃什么|你最喜欢的食物是什么|你喜欢吃什么)$/.test(q))return {text:'如果我能吃东西，我最想尝尝饺子！你呢？'};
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
