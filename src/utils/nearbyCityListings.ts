import {distanceKm,fetchGlobalPlaceFeed} from './discovery.mjs';
import {fetchCityAttractions,fetchEvents} from './eventCities.mjs';
import type {EventCity,EventListing,GuidePlace} from './eventCities.mjs';
import {coordinate,safeLink} from './mapData.mjs';
import {eventOccursOn} from './tripPlan.mjs';

export const nearbyCityTabs=[['sights','Sightseeing'],['food','Food & Drink'],['events','Events'],['stays','Stays']] as const;
export type NearbyCityTab=(typeof nearbyCityTabs)[number][0];
export type NearbyCityResult={places:GuidePlace[];events:EventListing[];stale?:boolean;partial?:boolean};

export function nearbyCityListingKey(city:EventCity,tab:NearbyCityTab,day:string){
 return JSON.stringify([city.name,city.country,city.zone,city.lat,city.lng,tab,tab==='events'?day:null]);
}
const meaningful=(text:unknown):text is string=>typeof text==='string'&&Boolean(text.trim());
const within=(city:EventCity,row:{latitude?:number;longitude?:number},radius:number)=>{
 const point=coordinate(row.latitude,row.longitude);
 return Boolean(point&&distanceKm(city,point)<=radius);
};

export async function loadNearbyCityListings(city:EventCity,tab:NearbyCityTab,day:string,signal:AbortSignal):Promise<NearbyCityResult>{
 if(tab==='events'){
  const feed=await fetchEvents(city,day,day,signal);
  const urls=new Set<string>();
  const events=feed.events.filter(event=>{
   if(!event||!meaningful(event.id)||!meaningful(event.title)||!meaningful(event.source)||
      !(meaningful(event.venue)||meaningful(event.address))||!eventOccursOn(event,day)||!within(city,event,30))return false;
   const url=safeLink(event.url);
   if(!url||urls.has(url))return false;
   urls.add(url);
   return true;
  });
  return {events,places:[],stale:feed.stale,partial:Boolean(feed.partial||feed.truncated||feed.limitedScope||feed.coverage==='single-source')};
 }
 if(tab==='sights'){
  const places=await fetchCityAttractions(city,signal);
  return {places:places.filter(place=>place&&meaningful(place.id)&&meaningful(place.name)&&within(city,place,25)),events:[]};
 }
 const stays=tab==='stays',radius=stays?3:10;
 const feed=await fetchGlobalPlaceFeed(stays?'attractions':'restaurants',city,'',signal,radius,city.name,stays?'lodging':'');
 return {places:feed.places.filter(place=>within(city,place,radius)),events:[],stale:feed.stale};
}
