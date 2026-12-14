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
 if(!destination||!validDate(date))return {cities:[],currencies:[]};
 const key=cityIdentity(destination);
 const matches=inspectSavedItineraries(storage).plans.filter(plan=>date>=plan.startDate&&date<=tripDate(plan.startDate,plan.days.length-1)&&cityIdentity(plan.destination)!==key);
 const cities=[...new Set(matches.map(plan=>tripCityLabel(plan.destination)||plan.destination))];
 const currencies=[...new Set([...cities,destination].flatMap(label=>{const code=localCurrency(label);return code?[code]:[];}))];
 return {cities,currencies};
}

export const validArrivalTime=(time:string)=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
