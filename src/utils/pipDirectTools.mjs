import {WORLD_CITIES,clock} from './worldTime.mjs';
// A narrow, deterministic tool route. Never substitute a canned reply for general AI questions.
const aliases={东京:'Tokyo',墨尔本:'Melbourne',悉尼:'Sydney',上海:'Shanghai',伦敦:'London',巴黎:'Paris',纽约:'New York',新加坡:'Singapore',迪拜:'Dubai',奥克兰:'Auckland'};
export function directClock(question,date=new Date()){
 const q=String(question).trim().replace(/[?？。！!]+$/,'').trim();
 if(/^(?:what(?:'s| is) the (?:local |current )?time|what time is it|current time|local time)(?: now)?$/i.test(q)){
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const t=clock(date,zone);
 return {text:`It's ${t.time} on your device (${t.date}, ${t.offset}). From the world clock tool — no AI quota used.`,mode:'tool',to:'/time',action:'World clock'};
 }
 const english=q.match(/^(?:what(?:'s| is) the (?:local |current )?time in|what time is it in|current time in|local time in|time in)\s+(.+?)(?:\s+now)?$/i);
 const chinese=q.match(/^(.+?)(?:现在|当地)?(?:几点了?|时间是几点|现在时间)$/);
 if(!english&&!chinese)return null;
 const name=(english||chinese)[1].trim();
 const city=WORLD_CITIES.find(c=>c.name.toLowerCase()===(Object.hasOwn(aliases,name)?aliases[name]:name).toLowerCase());
 if(!city)return null;
 const t=clock(date,city.zone);
 return {text:chinese?`${name}当地时间：${t.time}（${t.offset}）。来自世界时钟工具，不消耗 AI 额度。`:`It's ${t.time} in ${city.name} (${t.date}, ${t.offset}). From the world clock tool — no AI quota used.`,mode:'tool',to:'/time',action:chinese?'世界时钟':'World clock'};
}
