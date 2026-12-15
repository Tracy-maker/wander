import {normalizeEventCity} from './eventCities.mjs';
import {destinationCountry,exactDestinationCity} from './itineraryDestination.ts';
import {readItineraries,tripDate,validDate} from './pipItinerary.mjs';
import type {EventCity} from './eventCities.mjs';

type ReadStorage=Pick<Storage,'getItem'>;
export function readPipTripContext(pathname:string,search:string,storage:ReadStorage,session?:ReadStorage){
 const match=pathname.match(/^\/trip\/pip\/([^/]+)\/?$/u);
 if(!match)return null;
 let id:string;
 try{id=decodeURIComponent(match[1]);}catch{return null;}
 if(id==='preview')return null;
 const plan=readItineraries(storage).find(row=>row.id===id);
 if(!plan?.days.length)return null;
 const dateFromLink=new URLSearchParams(search).get('date');
 const dates=plan.days.map((_,i)=>tripDate(plan.startDate,i));
 const key='wander.trip.explore-day.v1.'+plan.id;
 let selectedDay:string|null=null, selectedCity:EventCity|null=null;
 try{selectedDay=storage.getItem(key)||session?.getItem(key)||null;}catch{/* Ignore unreadable day preference. */}
 try{
  const choice=JSON.parse(session?.getItem('wander.trip.map-city.v1.'+plan.id)||'null');
  const city=normalizeEventCity(choice?.city),country=destinationCountry(plan.destination);
  if(choice?.destination===plan.destination&&city&&(!country||city.country===country))selectedCity=city;
 }catch{/* An invalid remembered city cannot override the trip. */}
 const index=plan.days.findIndex(day=>day.id===selectedDay);
 const city=exactDestinationCity(plan.destination)||selectedCity;
 return {city,date:index>=0?dates[index]:validDate(dateFromLink)&&dates.includes(dateFromLink)?dateFromLink:dates[0],tripId:plan.id};
}

export const refersToActiveTrip=(question:string)=>/\b(?:(?:my|this|the) (?:trip|plan|travel day)|(?:this|that|the selected) day)\b|行程|这一天|这天|那天|所选日期/iu.test(question);
export const asksDeviceLocation=(question:string)=>/\b(?:my actual location|my device location|near me|where i am|my location|my area|weather here|forecast here)\b|设备定位|真实位置|我这儿|我这里|我所在/iu.test(question);
export const hasPipWeatherTime=(question:string)=>/\b(?:\d{4}-\d{2}-\d{2}|now|today|tomorrow|tonight|weekend|week|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|next month|morning|afternoon|evening)\b|现在|今天|明天|后天|今晚|早上|下午|晚上|周[一二三四五六日天末]|星期|下周|下个月|\d{1,2}月\d{1,2}[日号]/iu.test(question);
