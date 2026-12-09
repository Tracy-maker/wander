export const quickReplies=['Hello, Pip!','How are you?','Surprise me!','Tell me a travel joke'];
export function smallTalk(question,date=new Date()){
 const q=String(question).trim().toLowerCase().replace(/[!?.。！？，,]+$/,'').trim();
 if(/^(hi|hello|hey)(,? pip)?$/.test(q)||/^(你好|嗨|哈喽|你好呀)$/.test(q))return {text:/[\u4e00-\u9fff]/.test(q)?'你好呀，旅行者！今天想去哪里玩？':'Hello, traveler! Lovely to see you. Shall we dream up a little adventure?'};
 if(/^(how are you( doing)?|how are you,? pip)$/.test(q))return {text:'Feeling bright and ready for a little adventure! How is your day going?'};
 if(/^(good morning|good afternoon|good evening|good night)(,? pip)?$/.test(q))return {text:'Hello, traveler! '+(date.getHours()<11?'A fresh day for new adventures.':date.getHours()>=21?'Time to rest and dream of tomorrow.':'Hope your day has a little sparkle.')};
 if(/^(thanks|thank you|thank you,? pip|谢谢)$/.test(q))return {text:'Anytime, traveler! Happy to be your little travel buddy.'};
 if(/^(what(?:['’]s| is) your favou?rite food|what food do you like|what do you like to eat)(,? pip)?$/.test(q))return {text:"If I could eat, I'd pick dumplings! They're little parcels of adventure. What about you?"};
 if(/^(你最喜欢吃什么|你最喜欢的食物是什么|你喜欢吃什么)$/.test(q))return {text:'如果我能吃东西，我最想尝尝饺子！你呢？'};
 if(q==='surprise me')return {text:'A tiny adventure: pick a direction, find a new café, or explore a nearby park. Want to see ideas?',to:'/attractions',action:'Find something to do'};
 if(q==='tell me a travel joke')return {text:'Why did the suitcase feel so confident? It had everything packed!'};
 if(/^(bye|goodbye|see you|晚安)$/.test(q))return {text:'See you on the next little adventure. Take care!'};
 return null;
}
