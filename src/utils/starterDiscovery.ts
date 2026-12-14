import {dedupeNearbyPlaces,distanceKm,fetchGlobalPlaces} from './discovery.mjs';
import type {EventCity} from './eventCities.mjs';
import {safeLink} from './mapData.mjs';

const radiusKm=10;
export async function starterDiscoverPlaces(city:EventCity,signal:AbortSignal){
 const rows=await fetchGlobalPlaces('attractions',city,'',signal,radiusKm,city.name);
 return dedupeNearbyPlaces(rows.filter(place=>typeof place.source==='string'&&place.source.trim()&&distanceKm(city,place)<=radiusKm))
  .slice(0,4).map(place=>({
   id:('attraction:'+place.id).slice(0,300),name:place.name.slice(0,180),kind:'attraction' as const,
   lat:place.latitude,lng:place.longitude,source:place.source!.trim().slice(0,120),
   address:typeof place.address==='string'?place.address.trim().slice(0,220):'',
   url:safeLink(place.officialWebsite)||safeLink(place.guideUrl)||safeLink(place.web_url)||safeLink(place.website)
  }));
}
export type StarterDiscoverPlace=Awaited<ReturnType<typeof starterDiscoverPlaces>>[number];
