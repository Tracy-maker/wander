import {isActualExpense} from './tripPlan.mjs';
import {cityKey} from './cityPreferences.mjs';
import {addDays} from './eventCities.mjs';
import type {EventCity} from './eventCities.mjs';
import type {EditableDay,SavedItinerary} from './pipItinerary.mjs';
import {CURRENCIES,minorUnits,setting,validDay} from './tripPlan.mjs';
import type {Expense} from './tripPlan.mjs';
import type {DecisionInput} from './tripDecisions.ts';
import type {WeatherForecast} from './weatherData.mjs';

type TripScope=Pick<SavedItinerary,'id'|'currency'|'budget'>;
type StopSettings=DecisionInput['stops'][number]['setting'];
export const DAY_FORECAST_TTL_MS=5*60_000;

export function stopWeatherSetting(category:string):StopSettings {
 const value=category.trim().toLowerCase();
 if(value==='outdoor'||value==='outdoors')return 'outdoor';
 if(value==='indoor'||value==='indoors')return 'indoor';
 return setting({kind:value});
}

export function savedDayDecisionInput(plan:TripScope,day:EditableDay,date:string,city:EventCity|null,expenses:readonly Expense[]|null,forecast?:DecisionInput['forecast']):DecisionInput {
 // A saved budget of zero can mean either “free” or “decide later” in older trips.
 const minor=plan.budget>0&&CURRENCIES.includes(plan.currency)?minorUnits(plan.budget,plan.currency):null;
 const budget=expenses&&minor!==null?{currency:plan.currency,minor}:undefined;
 return {tripId:plan.id,localDate:date,cityKey:cityKey(city)??'',budget,forecast,
  stops:day.items.map(item=>({id:item.id,time:item.time,setting:stopWeatherSetting(item.category)})),
  receipts:(expenses??[]).flatMap(e=>e.itineraryId===plan.id&&isActualExpense(e)?[{tripId:plan.id,currency:e.currency,minor:e.amount}]:[])};
}

// Request the city forecast, not device or stop locations. Use a current-day
// snapshot for the destination zone and only the exact mapped itinerary date.
export function reliableCityForecastDay(city:EventCity,localDate:string,weather:WeatherForecast,receivedAt:Date){
 if(!validDay(localDate)||!Number.isFinite(receivedAt.getTime())||!weather.timezone)return undefined;
 let localNow:string;
 try{
  const clock=new Intl.DateTimeFormat('en-CA',{timeZone:city.zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const weatherZone=new Intl.DateTimeFormat('en',{timeZone:weather.timezone}).resolvedOptions().timeZone;
  if(clock.resolvedOptions().timeZone!==weatherZone)return undefined;
  const parts=clock.formatToParts(receivedAt);
  const part=(name:string)=>parts.find(p=>p.type===name)?.value??'';
  localNow=part('year')+'-'+part('month')+'-'+part('day')+'T'+part('hour')+':'+part('minute');
 }catch{return undefined;}
 const current=weather.current?.time;
 // The provider's current timestamp describes the current conditions window,
 // not when it generated the daily forecast. Reject clearly stale snapshots.
 if(!current||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(current)||!validDay(current.slice(0,10)))return undefined;
 const age=Date.parse(localNow+'Z')-Date.parse(current+'Z');
 if(!Number.isFinite(age)||age>120*60_000||age< -15*60_000||localDate<localNow.slice(0,10))return undefined;
 if(localDate>addDays(localNow.slice(0,10),6))return undefined;
 const days=weather.days?.filter(day=>day.date===localDate)??[];
 return days.length===1?days[0]:undefined;
}

export function decisionRainForecast(city:EventCity,localDate:string,weather:WeatherForecast,receivedAt:Date):DecisionInput['forecast'] {
 const probability=reliableCityForecastDay(city,localDate,weather,receivedAt)?.rain;
 if(typeof probability!=='number'||!Number.isFinite(probability)||probability<0||probability>100)return undefined;
 return {cityKey:cityKey(city),localDate,source:'Destination weather service',probability};
}
