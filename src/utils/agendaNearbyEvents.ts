import {distanceKm} from './discovery.mjs';
import {fetchEvents,fetchNearbyCities,mergeNearbyCities,nearbyGuideAllowed} from './eventCities.mjs';
import type {EventCity,EventListing} from './eventCities.mjs';
import {coordinate,safeLink} from './mapData.mjs';
import {eventOccursOn,validDay} from './tripPlan.mjs';

const radiusKm=80,maxCities=2,maxResults=3,localRadiusKm=8,candidateVenueRadiusKm=30;
export type NearbyEvent={event:EventListing;city:EventCity;km:number;url:string};
export type NearbyEventSearch={rows:NearbyEvent[];checked:string[];limited:boolean;unavailable:boolean;noCandidates:boolean};
const empty=():NearbyEventSearch=>({rows:[],checked:[],limited:false,unavailable:false,noCandidates:false});
const label=(city:EventCity)=>city.name.split(/[,，]/u)[0].trim();
const clean=(value:unknown)=>typeof value==='string'?value.trim():'';

export async function searchNearbyAgendaEvents(primary:EventCity,day:string,signal:AbortSignal,{
 neighbors=fetchNearbyCities, listings=fetchEvents,
}: {neighbors?:typeof fetchNearbyCities;listings?:typeof fetchEvents}={}):Promise<NearbyEventSearch>{
 const result=empty();
 signal.throwIfAborted();
 if(!validDay(day)||!nearbyGuideAllowed(primary))return {...result,noCandidates:true};
 let nearby:unknown[]=[];
 try{nearby=await neighbors(primary,signal);}catch{signal.throwIfAborted();result.limited=true;}
 signal.throwIfAborted();
 const cities=mergeNearbyCities(primary,nearby).filter(city=>city.country===primary.country&&distanceKm(primary,city)<=radiusKm)
  .sort((a,b)=>distanceKm(primary,a)-distanceKm(primary,b)||a.name.localeCompare(b.name)).slice(0,maxCities);
 if(!cities.length)return {...result,noCandidates:!result.limited,unavailable:result.limited};
 const seenIds=new Set<string>(),seenLinks=new Set<string>(),found:NearbyEvent[]=[];
 // Do not run parallel provider fan-out. Check only the selected local day.
 for(const city of cities){
  signal.throwIfAborted();
  try{
   const feed=await listings(city,day,day,signal);
   signal.throwIfAborted();
   if(feed.stale){result.limited=true;continue;} // Stale suggestions are not fresh nearby evidence.
   result.checked.push(label(city));
   result.limited ||= Boolean(feed.partial||feed.truncated||feed.limitedScope||feed.coverage==='single-source');
   for(const event of feed.events){
    const url=safeLink(event?.url), point=coordinate(event?.latitude,event?.longitude);
    if(!url||!point||!clean(event.id)||!clean(event.title)||!clean(event.source)||!(clean(event.venue)||clean(event.address))||
       !eventOccursOn(event,day)||distanceKm(city,point)>candidateVenueRadiusKm)continue;
    // The provider searches around a hub, not municipality borders. Never
    // claim the venue is in the hub; show the supplied venue and distance.
    const km=distanceKm(primary,point);
    if(km<=localRadiusKm||km>radiusKm)continue;
    const id=event.source+'\u0000'+event.id;
    if(seenIds.has(id)||seenLinks.has(url))continue;
    seenIds.add(id);seenLinks.add(url);
    found.push({event,city,km,url});
   }
  }catch{if(signal.aborted)throw signal.reason;result.limited=true;}
 }
 result.unavailable=result.checked.length===0;
 result.rows=found.sort((a,b)=>a.km-b.km||a.event.title.localeCompare(b.event.title)).slice(0,maxResults);
 return result;
}
