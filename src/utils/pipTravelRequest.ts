import {exactDestinationCity,tripCityLabel} from './itineraryDestination.ts';
import {validateTripPreferences,type TripPreferences} from './pipTripPreferences.ts';
import type {PlanningTurn} from './pipPlanningContext.ts';

// Only infer a single clear city from the explicit trip request or an answer
// to the destination question. A country, multiple cities or an ambiguous
// name must still go through the existing confirmation flow.
export function pipTravelRequest(question:string,history:PlanningTurn[]|null){
 const turns=[...(history??[]),{role:'user' as const,content:question}];
 let destination:string|undefined,food:TripPreferences['food']='',sight:TripPreferences['sight']='',pace:TripPreferences['pace'];
 for(let i=turns.length-1;i>=0;i--){
  if(turns[i].role!=='user')continue;
  const q=turns[i].content.replace(/，/g,',').trim();
  if(!destination){
   const raw=/\b(?:trip|itinerary|travel plan)\s+(?:to|in|around)\s+([\p{L}\p{M} ,.'’-]{2,100})/iu.exec(q)?.[1]
    ??(/\b(?:destination|which city|where (?:would|do) you)\b|目的地|哪个城市/iu.test(turns[i-1]?.content??'')||history&&exactDestinationCity(q)?q:undefined);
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
   if(/\b(?:no (?:meat|animal products)|vegetarian|vegan)\b|素食|纯素/iu.test(q))food='vegetarian';
   else if(/\bseafood\b|海鲜/iu.test(q))food='seafood';
   else if(/\b(?:caf[eé]s?|bakery|bakeries)\b|咖啡/iu.test(q))food='cafes';
   else if(/\blocal food\b|当地美食/iu.test(q))food='local';
  }
  if(!sight){
   if(/\b(?:museums?|galleries|culture)\b|博物馆|文化/iu.test(q))sight='culture';
   else if(/\b(?:beach(?:es)?|parks?|nature|outdoors)\b|海滩|公园|自然/iu.test(q))sight='outdoors';
   else if(/\b(?:landmarks?|architecture|historic sites?)\b|建筑|地标/iu.test(q))sight='landmarks';
   else if(/\bfamily.friendly\b|亲子/iu.test(q))sight='family';
  }
  if(!pace&&/\b(?:walk less|less walking|relaxed|slow pace|easy pace)\b|少走路|慢节奏/iu.test(q))pace='relaxed';
 }
 return {destination,preferences:validateTripPreferences({food,sight,pace})};
}
export function matchesRequestedDestination(requested:string|undefined,returned:string){
 return !requested||tripCityLabel(returned).normalize('NFKC').toLowerCase()===requested.normalize('NFKC').toLowerCase();
}

// A model response has no evidence for a restaurant's dietary suitability.
// Keep the explicit meal time, not an invented or unsuitable named venue.
export function applyDietaryConstraint<T extends import('./pipItinerary.mjs').ItineraryDraft>(plan:T,preferences:TripPreferences|undefined):T{
 if(preferences?.food!=='vegetarian')return plan;
 return {...plan,days:plan.days.map(day=>({...day,items:day.items.map(item=>{
  if(!/(?:food|meal|breakfast|lunch|dinner|restaurant|dining|餐|饭|食)/iu.test(item.category)&&!/^(?:breakfast|lunch|dinner|早餐|午餐|晚餐)\b/iu.test(item.title))return item;
  const meal=/breakfast|早餐/i.test(item.title)?'Breakfast':/lunch|午餐/i.test(item.title)?'Lunch':/dinner|晚餐/i.test(item.title)?'Dinner':'Meal';
  return {title:meal+' · vegetarian venue to confirm',time:item.time,category:'Food',estimate:null};
 })}))};
}
