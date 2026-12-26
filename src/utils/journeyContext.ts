import {workspaceLocalStorage,workspaceSessionStorage} from './deviceWorkspaceScope.ts';
import {readItineraries,tripDate,validDate,type SavedItinerary} from './pipItinerary.mjs';
import {exactDestinationCity,readRememberedTripCity} from './itineraryDestination.ts';
import {publicExploreDestination} from './pipDestination.mjs';
import {distanceKm} from './discovery.mjs';
import {readTripLifecycle,tripReviewClock} from './tripLifecycle.mjs';
import {tripTravelerCount} from './tripParty.ts';

type ReadStorage=Pick<Storage,'getItem'>;
const linkedRoutes=new Set(['/attractions','/maps','/events','/weather','/travel-essentials']);
const safeId=(value:string)=>/^[A-Za-z0-9:_-]{1,64}$/.test(value)&&value!=='preview';
export function journeyCity(plan:Pick<SavedItinerary,'id'|'destination'|'destinationCity'>,storage:ReadStorage,session?:ReadStorage){
 return readRememberedTripCity(plan.id,plan.destination,storage,session)??plan.destinationCity??exactDestinationCity(plan.destination);
}
/** Derived access to the existing saved journey, never a second mutable trip store.
 * Only an explicit trip route or a same-origin trip-day handoff can supply context.
 * Browser location or a new public search is not a saved destination update. */
export function readJourneyContext(pathname:string,search:string,storage:ReadStorage,session?:ReadStorage,now=new Date()){
 const params=new URLSearchParams(search);
 const route=pathname.match(/^\/trip\/pip\/([^/]+)\/?$/u);
 let id:string;
 try{id=route?decodeURIComponent(route[1]):linkedRoutes.has(pathname)?params.get('trip')??'':'';}catch{return null;}
 if(!safeId(id))return null;
 const plan=readItineraries(storage).find(row=>row.id===id);
 if(!plan?.days.length)return null;
 const dates=plan.days.map((_,i)=>tripDate(plan.startDate,i)),requested=params.get('date');
 const linked=!route;
 // Linked discovery context is valid only for a particular existing date, and
 // only if the linked coordinates still belong to this saved destination.
 if(linked&&(!validDate(requested)||!dates.includes(requested)))return null;
 let selected:string|null=null;
 try{const key='wander.trip.explore-day.v1.'+id;selected=storage.getItem(key)||session?.getItem(key)||null;}catch{/* explicit date still works */}
 const remembered=plan.days.findIndex(day=>day.id===selected);
 const explicit=validDate(requested)?dates.indexOf(requested):-1;
 const index=explicit>=0?explicit:remembered>=0?remembered:0;
 const city=journeyCity(plan,storage,session);
 if(linked){
  const destination=publicExploreDestination(params);
  if(!city||!destination||distanceKm(city,destination)>20)return null;
 }
 const stage=readTripLifecycle(id,storage).stage;
 const today=city?tripReviewClock(city.zone,now).today:null;
 const status=stage==='finished'?'completed':stage==='traveling'?'in-progress':today&&today<dates[0]?'upcoming':'planning';
 return {tripId:id,plan,city,date:dates[index],endDate:dates[dates.length-1],day:plan.days[index],dayIndex:index,travelers:tripTravelerCount(plan.travelerCount),status,linked};
}
export function currentJourneyContext(pathname:string,search:string){
 try{return readJourneyContext(pathname,search,workspaceLocalStorage(),workspaceSessionStorage());}catch{return null;}
}
