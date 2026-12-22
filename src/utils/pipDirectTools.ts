import {WORLD_CITIES} from './worldTime.mjs';
import {convertAmount,isOldReferenceRate,loadExchangeRates} from './exchangeRates.mjs';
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


// Use the app's same published reference rates. Amount and pair stay in the browser.
export async function directExchangeRate(question: unknown,{signal,rates=loadExchangeRates}: {signal?: AbortSignal; rates?: typeof loadExchangeRates}={}){
 const q=cleanQuestion(question);
 const english=q.match(/^(?:(?:please )?convert\s+|how much is\s+|what(?:'s| is)\s+)?(\d+(?:\.\d{1,6})?)\s*([A-Z]{3})\s*(?:in|to|into|=)\s*([A-Z]{3})(?:\s+(?:now|today))?$/i)
  ||q.match(/^(?:(?:what(?:'s| is) the )?exchange rate\s+(?:from|for)?\s*)([A-Z]{3})\s*(?:to|and|\/)\s*([A-Z]{3})(?:\s+today)?$/i);
 const chinese=q.match(/^(\d+(?:\.\d{1,6})?)\s*(澳元|澳币|印尼盾|日元|日币|韩元|人民币|美元|欧元|英镑|港币|新加坡元|[A-Z]{3})\s*(?:换|兑|等于|换成|能换)(?:多少)?\s*(澳元|澳币|印尼盾|日元|日币|韩元|人民币|美元|欧元|英镑|港币|新加坡元|[A-Z]{3})$/iu);
 if(!english&&!chinese)return null;
 const names: Record<string,string>={澳元:'AUD',澳币:'AUD',印尼盾:'IDR',日元:'JPY',日币:'JPY',韩元:'KRW',人民币:'CNY',美元:'USD',欧元:'EUR',英镑:'GBP',港币:'HKD',新加坡元:'SGD'};
 const code=(name: string)=>Object.hasOwn(names,name)?names[name]:name.toUpperCase();
 const match=english||chinese!;
 const [amount,fromName,toName]=match.length===4?match.slice(1):['1',...match.slice(1)];
 const from=code(fromName),to=code(toName);
 const reply=(text: string)=>({text,mode:'tool',to:'/currency',action:chinese?'打开汇率换算':'Open Currency'});
 try{
  const snap=await rates(signal);
  if(signal?.aborted)throw signal.reason;
  const converted=convertAmount(snap.rates,amount,from,to);
  if(!converted)return reply(chinese?'查不到这组币种的参考汇率。':"I couldn’t verify a rate for that currency pair.");
  const fmt=new Intl.NumberFormat(chinese?'zh-CN':'en-AU',{maximumSignificantDigits:6});
  const value=`${fmt.format(converted.amount)} ${from} ≈ ${fmt.format(converted.total)} ${to}`;
  const date=new Date(snap.updated).toISOString().slice(0,10);
  const older=isOldReferenceRate(snap);
  return {...reply(chinese?`${value}。参考汇率更新于 ${date}${older?'，已超过 48 小时':''}，实际到账可能不同。`:
   `${value}. Reference rate as of ${date}${older?' (more than 48 hours old)':''}; what you pay may differ.`),exchangeRateSource:true};
 }catch{
  if(signal?.aborted)throw signal.reason;
  return reply(chinese?'现在查不到参考汇率，稍后再试试。':"I couldn’t verify the exchange rate just now. Try again in a little while.");
 }
}
