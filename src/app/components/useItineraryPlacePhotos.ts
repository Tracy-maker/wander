import {useEffect,useState} from 'react';
import {fetchCityAttractions,type EventCity,type GuidePlace} from '../../utils/eventCities.mjs';
import {recentAttractionPlaces} from '../../utils/discovery.mjs';
import {eligibleItineraryPhoto,itineraryPhotoForStop,type ItineraryPlacePhoto} from '../../utils/itineraryPlacePhotos';
import type {EditableActivity} from '../../utils/pipItinerary.mjs';

// Existing free city-guide feed only; one bounded, shared public-city lookup,
// never one request per itinerary stop. Keep empty/failure results cached too.
const cache=new Map<string,{expires:number;result:Promise<GuidePlace[]>}>();
function cityPhotoKey(city:EventCity){return [city.country,city.name.normalize('NFKC').trim().toLowerCase(),city.lat.toFixed(3),city.lng.toFixed(3)].join(':');}
function cityPhotoFeed(city:EventCity,key:string){
 const now=Date.now(),existing=cache.get(key);
 if(existing&&existing.expires>now)return existing.result;
 for(const [k,v] of cache)if(v.expires<=now)cache.delete(k);
 if(cache.size>=12)cache.delete(cache.keys().next().value!);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 const result=fetchCityAttractions(city,controller.signal).then(rows=>rows.slice(0,60)).catch(()=>[]).finally(()=>clearTimeout(timer));
 cache.set(key,{expires:now+30*60_000,result});
 return result;
}

export function useItineraryPlacePhotos(items:readonly EditableActivity[],city:EventCity|null,enabled:boolean){
 const key=city?cityPhotoKey(city):'',recent=city?recentAttractionPlaces(city,city.name):[];
 const [loaded,setLoaded]=useState<{key:string;rows:GuidePlace[]}|null>(null);
 const lookup=!!(enabled&&city&&items.some(stop=>eligibleItineraryPhoto(stop,city)&&!itineraryPhotoForStop(stop,city,recent)));
 useEffect(()=>{
  if(!lookup||!city||!key)return;
  let ignored=false;
  void cityPhotoFeed(city,key).then(rows=>{if(!ignored)setLoaded({key,rows});});
  return()=>{ignored=true;};
 },[lookup,key]);
 const result=new Map<string,ItineraryPlacePhoto>();
 if(enabled&&city)for(const stop of items){
  const photo=itineraryPhotoForStop(stop,city,recent)??itineraryPhotoForStop(stop,city,loaded?.key===key?loaded.rows:[]);
  if(photo)result.set(stop.id,photo);
 }
 return result;
}
