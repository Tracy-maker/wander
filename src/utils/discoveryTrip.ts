import {workspaceLocalStorage,workspaceSessionStorage} from './deviceWorkspaceScope.ts';
import {distanceKm} from './discovery.mjs';
import {destinationCountry,exactDestinationCity,tripDestinationCity} from './itineraryDestination.mjs';
import {addTripStop,dayTimeSlot} from './itineraryEditor.mjs';
import {readTripLifecycleForWrite} from './tripLifecycle.mjs';
import {formatTripCity,scheduledEvent,tripDate,updateItinerary,validDate,MAX_DAY_STOPS,MAX_TRIP_STOPS} from './pipItinerary.mjs';
import {coordinate} from './mapData.mjs';
import {publicDestinationLink} from './pipDestination.mjs';
import {normalizeEventCity} from './eventCities.mjs';
import type {EventCity} from './eventCities.mjs';
import type {SavedItinerary,EditableDay,ItineraryActivity} from './pipItinerary.mjs';
import {canPlan,savedItem,eventListedClock} from './tripPlan.mjs';
import type {SavedPlace} from './tripPlan.mjs';

export type DiscoveryTripLocation = Pick<EventCity,'name'|'lat'|'lng'> & {country?: string;zone?:string};
export type DiscoveryTripDay = {tripId: string; tripName: string; dayId: string; date: string};
const firstCity=(label:string)=>label.split(',')[0].normalize('NFKC').trim().toLowerCase();
const normalized=(label:string)=>label.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ');

// A new Explore selection doesn't select or change the travel destination. Scope only the
// trip picker; the persisted trip destination, other stops and favorites are not overwritten.
type ReadStorage=Pick<Storage,'getItem'>;
function matchesLocation(plan:SavedItinerary,item:SavedPlace,location:DiscoveryTripLocation,store?:ReadStorage,session?:ReadStorage){
 let primary=store,legacy=session;
 if(!store)try{primary=workspaceLocalStorage();legacy=workspaceSessionStorage();}catch{/* a pure fixture or unavailable browser */}
 const city=tripDestinationCity(plan,primary,legacy);
 const spot=coordinate(item.latitude,item.longitude);
 if(spot&&distanceKm(location,spot)>50)return false;
 if(city)return (!city.country||!location.country||city.country===location.country)&&
  (spot?distanceKm(city,spot)<=40:
   firstCity(city.name)===firstCity(location.name)&&distanceKm(city,location)<=20);
 // An exact full destination label is the only safe fallback for unlisted cities. If
 // context is just an unnamed coordinate or "near me", don't guess the saved trip.
 return normalized(plan.destination)===normalized(location.name)&&(!spot||distanceKm(location,spot)<=40);
}
function containsItem(day:SavedItinerary['days'][number],item:SavedPlace){
 return day.items.some(stop=>stop.place?.id===item.id||
  (normalized(stop.title)===normalized(item.name)&&(item.kind==='event'||!stop.place||
   distanceKm({lat:stop.place.latitude,lng:stop.place.longitude},item)<=0.05)));
}
function tripDaysFor(plans:SavedItinerary[],item:SavedPlace,location:DiscoveryTripLocation,eventDate:string|undefined,alreadyAdded:boolean,store?:ReadStorage,session?:ReadStorage):DiscoveryTripDay[]{
 if(item.kind==='event'&&(!validDate(eventDate)||!canPlan(item,eventDate)||item.listedTime&&location.zone&&item.listedTime.zone!==location.zone||item.verifiedSchedule&&location.zone&&item.verifiedSchedule.zone!==location.zone))return [];
 return plans.flatMap(plan=>matchesLocation(plan,item,location,store,session)&&(alreadyAdded||plan.days.reduce((sum,day)=>sum+day.items.length,0)<MAX_TRIP_STOPS)?plan.days.flatMap((day,index)=>{
  const date=tripDate(plan.startDate,index);
  return (item.kind!=='event'||date===eventDate)&&(alreadyAdded||day.items.length<MAX_DAY_STOPS)&&containsItem(day,item)===alreadyAdded?
   [{tripId:plan.id,tripName:plan.name,dayId:day.id,date}]:[];
 }):[]);
}
export function discoveryTripDays(plans:SavedItinerary[],item:SavedPlace,location:DiscoveryTripLocation,eventDate?:string,store?:ReadStorage,session?:ReadStorage){
 return tripDaysFor(plans,item,location,eventDate,false,store,session);
}
export function existingDiscoveryTripDay(plans:SavedItinerary[],item:SavedPlace,location:DiscoveryTripLocation,eventDate?:string,store?:ReadStorage,session?:ReadStorage){
 return tripDaysFor(plans,item,location,eventDate,true,store,session)[0];
}
export function discoveryTripActivity(item:SavedPlace){
 const spot=coordinate(item.latitude,item.longitude),eventListing=item.kind==='event'?scheduledEvent(item):undefined;
 return {title:item.name,time:eventListing?eventListedClock(eventListing):'',category:item.kind==='event'?'Event':item.kind==='food'?'Food':'Sightseeing',
  estimate:null,...(eventListing?{eventListing}:{}),...(spot?{place:{id:item.id,name:item.name,latitude:spot.lat,longitude:spot.lng}}:{})};
}

// Chronologically insert only a newly added sourced session. Do not reorder
// the traveler's existing stops (including untimed stops).
export function addDiscoveryActivity(days:EditableDay[],dayId:string,activity:ItineraryActivity){
 const next=addTripStop(days,dayId,activity),time=activity.eventListing&&dayTimeSlot(activity.time);
 if(!time)return next;
 return next.map(day=>{
  if(day.id!==dayId)return day;
  const items=day.items.slice(0,-1),last=day.items.at(-1)!;
  const later=items.findIndex(item=>(dayTimeSlot(item.time)?.from??-1)>time.from);
  return later<0?day:{...day,items:[...items.slice(0,later),last,...items.slice(later)]};
 });
}

export type DiscoveryTripStarter={item:SavedPlace;destination:string;location:DiscoveryTripLocation;city:EventCity|null;eventDate?:string;returnTo:string};
export function discoveryTripStarter(value:unknown):DiscoveryTripStarter|null{
 const state=value as {item?:unknown;location?:Partial<DiscoveryTripLocation>;eventDate?:unknown;returnTo?:unknown}|null;
 const item=savedItem(state?.item),raw=state?.location,point=coordinate(raw?.lat,raw?.lng);
 const name=typeof raw?.name==='string'?formatTripCity(raw.name):'';
 if(!item||!point||!name||name.length>100||!/^\p{L}/u.test(name)||
    /^(?:choose a city|current location|nearby(?: places)?|map area|coordinates|unknown|other)$/i.test(name))return null;
 const spot=coordinate(item.latitude,item.longitude),country=typeof raw?.country==='string'&&/^[A-Z]{2}$/.test(raw.country)?raw.country:destinationCountry(name)||'';
 // A moved map or guessed location must not attach the place to an unrelated trip.
 if(spot&&distanceKm(point,spot)>40)return null;
 if(!spot&&item.kind!=='event')return null;
 const eventDate=validDate(state?.eventDate)?state.eventDate:undefined;
 if(item.kind==='event'&&(!eventDate||!canPlan(item,eventDate)||!scheduledEvent(item)))return null;
 const catalog=exactDestinationCity(name);
 if(catalog&&distanceKm(catalog,point)>20)return null;
 const city=normalizeEventCity({...point,name,country,zone:raw?.zone})||catalog;
 const returnTo=typeof state?.returnTo==='string'&&/^\/attractions(?:\?[^#]*)?$/.test(state.returnTo)?state.returnTo:'/attractions';
 return {item,destination:name,location:{...point,name,country,zone:city?.zone},city,eventDate,returnTo};
}
export function addDiscoveryTripStop(storage:Pick<Storage,'getItem'|'setItem'>,selection:DiscoveryTripDay,
 item:SavedPlace,location:DiscoveryTripLocation,eventDate?:string){
 if(readTripLifecycleForWrite(selection.tripId,storage).stage==='finished')throw Error('This trip is archived. Reopen it before adding stops.');
 return updateItinerary(storage,selection.tripId,current=>{
  const fresh=discoveryTripDays([current],item,location,eventDate,storage).some(row=>row.dayId===selection.dayId&&row.date===selection.date);
  if(!fresh)throw Error('This trip day is no longer available for that place. Close this window and try again.');
  return {days:addDiscoveryActivity(current.days,selection.dayId,discoveryTripActivity(item))};
 });
}

export function tripDiscoveryLink(path:'/weather'|'/events'|'/attractions',city:DiscoveryTripLocation,date:string,tripId:string){
 const url=new URL(publicDestinationLink(path,{lat:city.lat,lng:city.lng,label:city.name}), 'https://wanderwhiz.invalid');
 if(validDate(date))url.searchParams.set('date',date);
 if(/^[A-Za-z0-9:_-]{1,64}$/.test(tripId))url.searchParams.set('trip',tripId);
 return url.pathname+url.search;
}
export function discoveryTripReturn(params:URLSearchParams){
 const id=params.get('trip'),date=params.get('date');
 return id&&/^[A-Za-z0-9:_-]{1,64}$/.test(id)&&validDate(date)?'/trip/pip/'+encodeURIComponent(id)+'?date='+encodeURIComponent(date):null;
}
