import {workspaceLocalStorage,workspaceSessionStorage} from './deviceWorkspaceScope.ts';
import {coordinate} from './mapData.mjs';
import {canPlan,savedItem,isAccommodationFavorite,eventListedClock} from './tripPlan.mjs';
import type {SavedPlace,TripState} from './tripPlan.mjs';
import {MAX_DAY_STOPS,MAX_TRIP_STOPS,scheduledEvent,tripDate} from './pipItinerary.mjs';
import type {ConfirmedPlace,ItineraryActivity,ItineraryDraft,SavedItinerary} from './pipItinerary.mjs';
import {destinationSavedEvents,destinationSavedPlaces,tripDestinationCity} from './itineraryDestination.mjs';
import {favoriteCityFromLabel} from './favoriteCities.mjs';

const normalized=(value:string)=>value.normalize('NFKC').trim().toLowerCase();
// Use only this trip's explicit destination (including a city the traveler chose for it).
export function favoriteTripCity(plan:Pick<SavedItinerary,'id'|'destination'|'destinationCity'>,store?:Pick<Storage,'getItem'>){
 if(store)return tripDestinationCity(plan,store);
 let local:Pick<Storage,'getItem'>|undefined,legacy:Pick<Storage,'getItem'>|undefined;
 try{local=workspaceLocalStorage();}catch{/* Anonymous or restricted browser. */}
 try{legacy=workspaceSessionStorage();}catch{/* Anonymous or restricted browser. */}
 return tripDestinationCity(plan,local,legacy);
}
export function stopMatchesFavorite(stop:ItineraryActivity,place:SavedPlace){
 if(stop.eventListing&&place.kind==='event')return stop.eventListing.id===place.id;
 return stop.place?.id===place.id||Boolean(place.kind==='event'&&normalized(stop.category)==='event'&&normalized(stop.title)===normalized(place.name));
}
export function favoriteTripDay(plan:SavedItinerary,place:SavedPlace,city=favoriteTripCity(plan)){
 const matches=place.kind==='event'?destinationSavedEvents(city,[place]):destinationSavedPlaces(city,[place]);
 if(place.kind==='event'&&city&&(place.listedTime?.zone??place.verifiedSchedule?.zone)&&(place.listedTime?.zone??place.verifiedSchedule?.zone)!==city.zone)return null;
 if(!matches.length||plan.days.reduce((n,day)=>n+day.items.length,0)>=MAX_TRIP_STOPS)return null;
 const i=plan.days.findIndex((day,index)=>day.items.length<MAX_DAY_STOPS&&
  canPlan(place,tripDate(plan.startDate,index))&&!day.items.some(stop=>stopMatchesFavorite(stop,place)));
 return i<0?null:tripDate(plan.startDate,i);
}
// Recover only unambiguous old event stops. Never guess at a manually entered event with
// no matching listing, or a stale favorite that did not cover the stop's original day.
export function withLegacyEventDates(previous:SavedItinerary,days:SavedItinerary['days'],favorites:SavedPlace[]){
 const recovered=new Map(previous.days.flatMap((day,index)=>day.items.flatMap(stop=>{
  if(stop.eventListing)return [];
  const date=tripDate(previous.startDate,index);
  const matches=favorites.filter(place=>stopMatchesFavorite(stop,place)&&canPlan(place,date));
  const event=matches.length===1?scheduledEvent(matches[0]):undefined;
  if(!event)return [];
  // Historic favorites might now contain newly refreshed clock metadata.
  // Do not retroactively assert that an old manual visit had that interval.
  const {listedTime,...dateEvidence}=event;
  return [[stop.id,listedTime&&eventListedClock(event)===stop.time?event:dateEvidence] as const];
 })));
 if(!recovered.size)return days;
 return days.map(day=>({...day,items:day.items.map(stop=>{
  const eventListing=recovered.get(stop.id);
  return eventListing&&!stop.eventListing?{...stop,eventListing}:stop;
 })}));
}
export function favoriteMatchesPlace(row:SavedPlace,place:ConfirmedPlace){
 if(row.id===place.id)return true;
 const a=coordinate(row.latitude,row.longitude),b=coordinate(place.latitude,place.longitude);
 return Boolean(a&&b&&normalized(row.name)===normalized(place.name)&&Math.abs(a.lat-b.lat)<=0.00015&&Math.abs(a.lng-b.lng)<=0.00015);
}
export function saveConfirmedStopFavorites(state:TripState,stops:ItineraryActivity[],destination:string,selected:SavedPlace[]=[]){
 const next=[...state.saved];
 for(const stop of stops){
  const place=stop.place;
  if(!place||!coordinate(place.latitude,place.longitude)||next.some(row=>favoriteMatchesPlace(row,place))||next.length>=200)continue;
  const chosen=selected.find(row=>row.id===place.id);
  const item=savedItem({...place,kind:/food|meal|restaurant|lunch|dinner|café|cafe|breakfast/i.test(stop.category)?'food':'attraction',
   city:favoriteCityFromLabel(destination),...chosen});
  if(item)next.push(item);
 }
 return next.length===state.saved.length?state:{...state,saved:next};
}


// An existing pin or one unique, same-name saved place in the trip city is safe to reuse.
// No provider coordinates and no approximate name matching are trusted here.
export function matchDraftStopFavorites(draft:ItineraryDraft,nearby:SavedPlace[]):ItineraryDraft {
 return {...draft,days:draft.days.map(day=>({...day,items:day.items.map(stop=>{
  if(stop.place)return stop;
  const matches=nearby.filter(place=>!isAccommodationFavorite(place)&&normalized(place.name)===normalized(stop.title));
  if(matches.length!==1)return stop;
  const p=matches[0],point=coordinate(p.latitude,p.longitude);
  return point?{...stop,place:{id:p.id,name:p.name,latitude:point.lat,longitude:point.lng}}:stop;
 })}))};
}
