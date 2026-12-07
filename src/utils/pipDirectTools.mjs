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

 // Resolve non-curated cities without using the language model.
 export async function globalClock(question,{fetcher=globalThis.fetch,signal,date}={}){
 const q=String(question).trim().replace(/[?？。！!]+$/,'').trim();
 const known=directClock(q,date||new Date());if(known)return known;
 const match=q.match(/^(?:what(?:'s| is) (?:the )?(?:local |current )?time in|what time is it in|current time in|local time in|time in)\s+(.+?)(?:\s+now)?$/i)||q.match(/^what(?:'s| is)\s+(.+?)\s+(?:local |current )?time$/i);
 if(!match)return null;
 const name=match[1].trim(),result=text=>({text,mode:'tool',to:'/time',action:'World clock'});
 try{
 const [city,region]=name.split(',').map(s=>s.trim());
 const url=new URL('https://geocoding-api.open-meteo.com/v1/search');
 url.search=new URLSearchParams({name:city,count:'10',language:'en',format:'json'}).toString();
 const response=await fetcher(url.toString(),{signal});if(!response.ok)throw Error('Geocoding unavailable');
 const data=await response.json();
 const normalize=s=>String(s||'').normalize('NFKC').toLowerCase();
 const candidates=(data.results||[]).filter(c=>normalize(c.name)===normalize(city)&&c.timezone&&(!region||[c.country,c.country_code,c.admin1,c.admin2].some(v=>normalize(v)===normalize(region))));
 if(!candidates.length)return result("I couldn't verify the time zone for "+name+". Try the city and country.");
 if(new Set(candidates.map(c=>c.timezone)).size>1)return result("There are several places named "+city+". Please include the country or region.");
 const c=candidates[0],t=clock(date||new Date(),c.timezone);
 return result("It's "+t.time+" in "+[c.name,c.admin1,c.country].filter(Boolean).join(', ')+" ("+t.date+", "+t.offset+"). From the world clock tool — no AI quota used.");
 }catch{return result("I couldn't reach the city time service right now. Please try again.");}
 }
