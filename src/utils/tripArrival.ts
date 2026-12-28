import {destinationCountry,exactDestinationCity,tripCityLabel} from './itineraryDestination';
import {inspectSavedItineraries,tripDate,validDate} from './pipItinerary.mjs';
import {currencyForCountry} from './tripCurrency.mjs';

type ReadStorage=Pick<Storage,'getItem'>;
const cityIdentity=(label:string)=>{
 const city=exactDestinationCity(label);
 return city?city.name.split(',')[0].toLowerCase()+':'+city.country:(tripCityLabel(label)||label.trim()).toLowerCase();
};
const localCurrency=(label:string)=>currencyForCountry(exactDestinationCity(label)?.country||destinationCountry(label));

export function sharedTripStart(storage:ReadStorage,destination:string,date:string){
 if(!destination||!validDate(date))return {cities:[],currencies:[],lastDeparture:''};
 return sharedTripStartForPlans(inspectSavedItineraries(storage).plans,destination,date);
}
/** The editor already receives a validated snapshot from My Trip. Rendering
 * each keystroke against that snapshot avoids repeated full storage parsing.
 * Commit/review paths must still use the fresh storage-taking function. */
export function sharedTripStartForPlans(plans:readonly import('./pipItinerary').SavedItinerary[],destination:string,date:string){
 if(!destination||!validDate(date))return {cities:[],currencies:[],lastDeparture:''};
 const key=cityIdentity(destination);
 const matches=plans.filter(plan=>date>=plan.startDate&&date<=tripDate(plan.startDate,plan.days.length-1)&&cityIdentity(plan.destination)!==key);
 const cities=[...new Set(matches.map(plan=>tripCityLabel(plan.destination)||plan.destination))];
 const currencies=[...new Set([...cities,destination].flatMap(label=>{const code=localCurrency(label);return code?[code]:[];}))];
 const lastDeparture=matches.reduce((last,plan)=>{const end=tripDate(plan.startDate,plan.days.length-1);return end>last?end:last;},'');
 return {cities,currencies,lastDeparture};
}

export const validArrivalTime=(time:string)=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);

type TripRange=Pick<import('./pipItinerary').EditableItinerary,'destination'|'startDate'|'arrival'>&{id?:string;days:readonly unknown[]};

/** Inclusive local calendar dates; an overlap is not proof of where someone traveled. */
export function tripDateOverlaps(current:TripRange,plans:readonly import('./pipItinerary').SavedItinerary[],includeSameCity=false){
 const end=tripDate(current.startDate,current.days.length-1);
 const currentCity=cityIdentity(current.destination);
 return plans.flatMap(plan=>{
  const sameCity=cityIdentity(plan.destination)===currentCity;
  if(plan.id===current.id||(sameCity&&!includeSameCity))return [];
  const otherEnd=tripDate(plan.startDate,plan.days.length-1);
  const first=current.startDate>plan.startDate?current.startDate:plan.startDate;
  const last=end<otherEnd?end:otherEnd;
  if(first>last)return [];
  const transfer=!sameCity&&first===last&&(
   (current.startDate===first&&otherEnd===first&&current.arrival?.date===first)||
   (plan.startDate===first&&end===first&&plan.arrival?.date===first));
  const canShareBoundary=first===last&&((current.startDate===first&&otherEnd===first)||(plan.startDate===first&&end===first));
  return [{plan,first,last,transfer,canShareBoundary,sameCity}];
 }).sort((a,b)=>a.first.localeCompare(b.first)||a.plan.id.localeCompare(b.plan.id));
}

export function savedTripDateOverlaps(storage:ReadStorage,current:TripRange,includeSameCity=false){
 return tripDateOverlaps(current,inspectSavedItineraries(storage).plans,includeSameCity);
}

export function reviewedTripOverlapKey(storage:ReadStorage,current:TripRange){
 const data=inspectSavedItineraries(storage);
 if(data.unreadable&&!data.plans.length)throw Error('Saved trips could not be checked. Your draft has not been lost.');
 // Individual invalid rows are preserved by saveItinerary, but must not
 // prevent checking valid plans. A change to partial readability still
 // invalidates an already displayed review.
 return JSON.stringify([data.unreadable,tripDateOverlaps(current,data.plans,true).map(({plan,first,last,transfer})=>[
  plan.id,plan.destination,plan.startDate,plan.days.length,plan.currency,plan.arrival??null,first,last,transfer,
 ])]);
}

export function mayTransferFromSavedTrip(storage:ReadStorage,destination:string,date:string){
 if(!destination||!validDate(date))return false;
 return mayTransferFromTripPlans(inspectSavedItineraries(storage).plans,destination,date);
}
export function mayTransferFromTripPlans(plans:readonly import('./pipItinerary').SavedItinerary[],destination:string,date:string){
 if(!destination||!validDate(date))return false;
 const matches=tripDateOverlaps({destination,startDate:date,days:[{id:'arrival',day:1,items:[]}]},plans);
 return matches.length>0&&matches.every(({plan})=>tripDate(plan.startDate,plan.days.length-1)===date);
}
