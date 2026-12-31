import {normalizePipDayPlanRequest} from './pipItinerary.ts';
import {exactDestinationCity,tripCityLabel} from './itineraryDestination.ts';
import {validateTripPreferences,type TripPreferences} from './pipTripPreferences.ts';
import type {PlanningTurn} from './pipPlanningContext.ts';

// Only infer a single clear city from the explicit trip request or an answer
// to the destination question. A country, multiple cities or an ambiguous
// name must still go through the existing confirmation flow.
export function pipTravelRequest(question:string,history:PlanningTurn[]|null){
 const excluded=(q:string,english:string,chinese:string)=>new RegExp("(?:\\b(?:avoid|skip|no|not|do not want|don[’']t want|don[’']t like)\\s+(?:any\\s+)?(?:"+english+")\\b)|(?:不要|不喜欢|避开|不去)(?:"+chinese+")","iu").test(q);
 const turns=[...(history??[]),{role:'user' as const,content:question}];
 let destination:string|undefined,departureCity:string|undefined,accessibility:TripPreferences['accessibility'],sightInterests:NonNullable<TripPreferences['sightInterests']>=[],excludedSights=new Set<NonNullable<TripPreferences['sightInterests']>[number]>(),excludedFood=new Set<string>(),accessibilityBlocked=false,food:TripPreferences['food']='',sight:TripPreferences['sight']='',pace:TripPreferences['pace'],visitExperience:TripPreferences['visitExperience'];
 for(let i=turns.length-1;i>=0;i--){
  if(turns[i].role!=='user')continue;
  const q=normalizePipDayPlanRequest(turns[i].content).replace(/，/g,',').trim();
  const originReply=/\b(?:departure city|leaving from|departing from|where are you leaving from)\b|出发城市|从哪里出发/iu.test(turns[i-1]?.content??'');
  if(!departureCity){
   const raw=/\b(?:depart(?:ing)?|leav(?:e|ing)|fly(?:ing)?|travel(?:ling|ing)?)\s+from\s+([\p{L}\p{M} ,.'’-]{2,100})/iu.exec(q)?.[1]??/\bfrom\s+([\p{L}\p{M} ,.'’-]{2,100})\s+to\s+[\p{L}\p{M}]/iu.exec(q)?.[1]??/\b(?:trip|itinerary|travel plan)\s+to\s+[^;]+?\s+from\s+([\p{L}\p{M} ,.'’-]{2,100})/iu.exec(q)?.[1]??/从([\p{L}\p{M}]{2,15})(?:出发|去)/u.exec(q)?.[1]??
    (originReply?q:undefined);
   const origin=raw?.split(/\b(?:to|starting|for|with|on|budget|and|then)\b|[.!?]\s+(?=(?:use|mark|keep|include|please)\b)/iu)[0].trim().replace(/[, .]+$/u,'');
   if(origin&&!/[\/、]/u.test(origin)&&!/\b(?:and|or|then)\b/iu.test(origin))departureCity=tripCityLabel(origin)||undefined;
  }
  if(!destination){
   const raw=/\b(?:trip|itinerary|travel plan)\s+(?:to|in|around)\s+([\p{L}\p{M} ,.'’-]{2,100})/iu.exec(q)?.[1]
    ??/\bfrom\s+[\p{L}\p{M} ,.'’-]{2,100}\s+to\s+([\p{L}\p{M} ,.'’-]{2,100})/iu.exec(q)?.[1]
    ??(/\b(?:destination|which city|where (?:would|do) you)\b|目的地|哪个城市/iu.test(turns[i-1]?.content??'')||history&&!originReply&&exactDestinationCity(q)?q:undefined);
   if(raw){
    const part=raw.split(/\b(?:starting|from|for|with|on|budget|in total|economy|balanced|comfort|money saver|vegetarian|museums|walking)\b/iu)[0].trim().replace(/[, .]+$/u,'');
    if(!/\b(?:and|or|then)\b|[\/、]/iu.test(part)){
     const pieces=part.split(',').map(x=>x.trim()).filter(Boolean);
     if(pieces.length<=2)destination=tripCityLabel(part)||undefined;
    }
   }
   if(!destination){
    const chinese=/去([\p{L}\p{M}]{2,15})(?:旅游|旅行|玩|\d+天|[，,])/u.exec(q)?.[1];
    if(chinese){const city=exactDestinationCity(chinese);if(city)destination=tripCityLabel(city.name,city.country)||undefined;}
   }
  }
  if(!food){
   if(excluded(q,'vegan','纯素'))excludedFood.add('vegan');
   if(excluded(q,'vegetarian','素食'))excludedFood.add('vegetarian');
   if(!excludedFood.has('vegan')&&!excluded(q,'vegan','纯素')&&/\b(?:vegan|no animal products)\b|纯素/iu.test(q))food='vegan';
   else if(!excludedFood.has('vegetarian')&&!excluded(q,'vegetarian','素食')&&/\b(?:no meat|vegetarian)\b|素食/iu.test(q))food='vegetarian';
   else if(/\bseafood\b|海鲜/iu.test(q))food='seafood';
   else if(/\b(?:caf[eé]s?|bakery|bakeries)\b|咖啡/iu.test(q))food='cafes';
   else if(/\blocal food\b|当地美食/iu.test(q))food='local';
  }
  const interests:NonNullable<TripPreferences['sightInterests']>=[];
  for(const [category,english,chinese] of [
   ['culture','museums?|galleries|culture','博物馆|文化'],
   ['outdoors','beach(?:es)?|parks?|nature|outdoors','海滩|公园|自然'],
   ['landmarks','landmarks?|architecture|historic sites?','建筑|地标'],
   ['family','family.friendly','亲子'],
  ] as const)if(excluded(q,english,chinese)&&!sightInterests.includes(category))excludedSights.add(category);
  if(/\b(?:museums?|galleries|culture)\b|博物馆|文化/iu.test(q))interests.push('culture');
  if(/\b(?:beach(?:es)?|parks?|nature|outdoors)\b|海滩|公园|自然/iu.test(q))interests.push('outdoors');
  if(/\b(?:landmarks?|architecture|historic sites?)\b|建筑|地标/iu.test(q))interests.push('landmarks');
  if(/\bfamily.friendly\b|亲子/iu.test(q))interests.push('family');
  const positive=interests.filter(i=>!excludedSights.has(i));
  if(!sight&&positive.length)sight=positive[0];
  sightInterests=[...new Set([...sightInterests,...positive])];
  if(!accessibility&&excluded(q,'wheelchair|step[- ]free|mobility aid|accessible travel','轮椅|无障碍'))accessibilityBlocked=true;
  if(!accessibility&&!accessibilityBlocked&&!excluded(q,'wheelchair|step[- ]free|mobility aid|accessible travel','轮椅|无障碍')&&/\b(?:wheelchair|step[- ]free|mobility aid|accessible travel)\b|轮椅|无障碍/iu.test(q))accessibility='step-free';
  if(!visitExperience){
   if(/\b(?:returning visit|return visit|been there before|been to .{1,35} before|not my first (?:time|visit))\b|不是第一次|去过这里|再次到访/iu.test(q))visitExperience='returning';
   else if(/\b(?:my first (?:visit|time)|first visit|first time visiting|never been to)\b|第一次(?:去|到|访问|旅行)/iu.test(q))visitExperience='first';
  }
  if(!pace&&/\b(?:walk less|less walking|relaxed|slow pace|easy pace)\b|少走路|慢节奏/iu.test(q))pace='relaxed';
 }
 return {destination,departureCity,preferences:validateTripPreferences({food,sight,pace:pace??(accessibility?'relaxed':undefined),sightInterests,accessibility,visitExperience})};
}
export function matchesRequestedDestination(requested:string|undefined,returned:string){
 return !requested||tripCityLabel(returned).normalize('NFKC').toLowerCase()===requested.normalize('NFKC').toLowerCase();
}

// A model response has no evidence for a restaurant's dietary suitability.
// Keep the explicit meal time, not an invented or unsuitable named venue.
export function applyDietaryConstraint<T extends import('./pipItinerary.mjs').ItineraryDraft>(plan:T,preferences:TripPreferences|undefined):T{
 if(preferences?.food!=='vegetarian'&&preferences?.food!=='vegan')return plan;
 return {...plan,days:plan.days.map(day=>({...day,items:day.items.map(item=>{
  if(!/(?:food|meal|breakfast|lunch|dinner|restaurant|dining|餐|饭|食)/iu.test(item.category)&&!/^(?:breakfast|lunch|dinner|早餐|午餐|晚餐)\b/iu.test(item.title))return item;
  const meal=/breakfast|早餐/i.test(item.title)?'Breakfast':/lunch|午餐/i.test(item.title)?'Lunch':/dinner|晚餐/i.test(item.title)?'Dinner':'Meal';
  return {title:meal+' · '+preferences.food+' venue to confirm',time:item.time,category:'Food',estimate:null};
 })}))};
}
