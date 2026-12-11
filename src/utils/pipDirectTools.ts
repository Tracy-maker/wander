import {WORLD_CITIES} from './worldTime.mjs';
// A narrow, deterministic tool route. Never substitute a canned reply for general AI questions.
const aliases: Record<string,string>={东京:'Tokyo',墨尔本:'Melbourne',悉尼:'Sydney',上海:'Shanghai',伦敦:'London',巴黎:'Paris',纽约:'New York',新加坡:'Singapore',迪拜:'Dubai',奥克兰:'Auckland'};
const cleanQuestion=(q: unknown)=>String(q).trim().replace(/’/g,"'").replace(/[?？。！!]+$/,'').trim();
const cityQuestion=(q: string)=>q.match(/^(?:what(?:'s| is) (?:the )?(?:local |current )?time|what time is it|current time|local time|time)(?: right now| now)? in\s+(.+?)(?:\s+(?:right )?now)?$/i)||q.match(/^what(?:'s| is)\s+(.+?)\s+(?:local |current )?time(?: now)?$/i);
const formatTime=(date: Date,zone: string,chinese=false)=>new Intl.DateTimeFormat(chinese?'zh-CN':'en-AU',{timeZone:zone,hour:'numeric',minute:'2-digit',hour12:!chinese}).format(date);
export function looksLikeToolCall(content: unknown){
 const text=String(content);
 return /<\/?(?:tool_call|function_call)\b/i.test(text)||(/\{[\s\S]*["'](?:tool|tool_calls|function_call|arguments)["']\s*:/i.test(text)&&/get_(?:current_time|city_time|forecast|packing_tips)|["'](?:tool|tool_calls|function_call)["']\s*:/i.test(text));
}
export function directClock(question: unknown,date=new Date(),{allowDevice=true}={}){
 const q=cleanQuestion(question);
 if(allowDevice&&/^(?:what(?:'s| is) the (?:local |current )?time|what time is it|current time|local time)(?: now)?$/i.test(q)){
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 return {text:`It's ${formatTime(date,zone)} where you are.`,mode:'tool',to:'/time',action:'World clock'};
 }
 const english=cityQuestion(q);
 const chinese=q.match(/^(.+?)(?:现在|当地)?(?:几点了?|时间是几点|现在时间)$/);
 if(!english&&!chinese)return null;
 const name=(english||chinese)![1].trim();
 const city=WORLD_CITIES.find(c=>c.name.toLowerCase()===(Object.hasOwn(aliases,name)?aliases[name]:name).toLowerCase());
 if(!city)return null;
 return {text:chinese?`${name}现在是 ${formatTime(date,city.zone,true)}。`:`It's ${formatTime(date,city.zone)} in ${city.name} right now.`,mode:'tool',to:'/time',action:chinese?'世界时钟':'World clock'};
}

 // Resolve non-curated cities without using the language model.
 export async function globalClock(question: unknown,{fetcher=fetch,signal,date}: {fetcher?: typeof fetch; signal?: AbortSignal; date?: Date}={}){
 const q=cleanQuestion(question);
 const known=directClock(q,date||new Date());if(known)return known;
 const match=cityQuestion(q);
 if(!match)return null;
 const name=match[1].trim(),result=(text: string)=>({text,mode:'tool',to:'/time',action:'World clock'});
 try{
 const [city,region]=name.split(',').map(s=>s.trim());
 const url=new URL('https://geocoding-api.open-meteo.com/v1/search');
 url.search=new URLSearchParams({name:city,count:'10',language:'en',format:'json'}).toString();
 const response=await fetcher(url.toString(),{signal});if(!response.ok)throw Error('Geocoding unavailable');
 const data=await response.json() as {results?: {name: string; timezone: string; country?: string; country_code?: string; admin1?: string; admin2?: string}[]};
 const normalize=(s: unknown)=>String(s||'').normalize('NFKC').toLowerCase();
 const candidates=(data.results||[]).filter(c=>normalize(c.name)===normalize(city)&&c.timezone&&(!region||[c.country,c.country_code,c.admin1,c.admin2].some(v=>normalize(v)===normalize(region))));
 if(!candidates.length)return result("I couldn't verify the time zone for "+name+". Try the city and country.");
 if(new Set(candidates.map(c=>c.timezone)).size>1)return result("There are several places named "+city+". Please include the country or region.");
 const c=candidates[0];
 return result("It's "+formatTime(date||new Date(),c.timezone)+" in "+c.name+" right now.");
 }catch{return result("I couldn't reach the city time service right now. Please try again.");}
 }
