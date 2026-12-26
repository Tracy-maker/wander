import {isActualExpense} from './tripPlan.mjs';
import {cityKey} from './cityPreferences.mjs';
import type {EventCity} from './eventCities.mjs';
import type {EditableDay,SavedItinerary} from './pipItinerary.mjs';
import {CURRENCIES,minorUnits,setting} from './tripPlan.mjs';
import type {Expense} from './tripPlan.mjs';
import type {DecisionInput} from './tripDecisions.ts';
import {freshWeatherDay,type WeatherForecast} from './weatherData.mjs';

type TripScope=Pick<SavedItinerary,'id'|'currency'|'budget'|'budgetIntent'>;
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
 const minor=(plan.budget>0||plan.budgetIntent==='zero')&&CURRENCIES.includes(plan.currency)?minorUnits(plan.budget,plan.currency):null;
 const budget=expenses&&minor!==null?{currency:plan.currency,minor}:undefined;
 return {tripId:plan.id,localDate:date,cityKey:cityKey(city)??'',budget,forecast,
  stops:day.items.map(item=>({id:item.id,time:item.time,setting:stopWeatherSetting(item.category)})),
  receipts:(expenses??[]).flatMap(e=>e.itineraryId===plan.id&&isActualExpense(e)?[{tripId:plan.id,currency:e.currency,minor:e.amount}]:[])};
}

// Request the city forecast, not device or stop locations. Use a current-day
// snapshot for the destination zone and only the exact mapped itinerary date.
export function reliableCityForecastDay(city:EventCity,localDate:string,weather:WeatherForecast,receivedAt:Date){
 if(!city.zone)return undefined;
 return freshWeatherDay(weather,localDate,receivedAt,city.zone);
}

export function decisionRainForecast(city:EventCity,localDate:string,weather:WeatherForecast,receivedAt:Date):DecisionInput['forecast'] {
 const probability=reliableCityForecastDay(city,localDate,weather,receivedAt)?.rain;
 if(typeof probability!=='number'||!Number.isFinite(probability)||probability<0||probability>100)return undefined;
 return {cityKey:cityKey(city),localDate,source:'Destination weather service',probability};
}
