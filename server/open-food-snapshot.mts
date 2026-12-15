import source from './place-snapshots/open-food.json' with {type:'json'};
import {distanceKm,matchesCuisine,dedupeNearbyPlaces} from '../src/utils/discovery.mjs';
import type {MapPoint,MappedPlace} from '../src/utils/discovery.mjs';

export type FoodSnapshot={
 bounds: [number,number,number,number]; // south, west, north, east; evidence only
 checkedAt:string;
 sourceUrl:string;
 places:MappedPlace[];
};
export function openFoodSnapshot(center:MapPoint,cuisine:string,radius:number,now=Date.now(),snapshots=source as FoodSnapshot[]){
 for(const row of snapshots){
  const [south,west,north,east]=row.bounds;
  if(center.lat<south||center.lat>north||center.lng<west||center.lng>east)continue;
  const checked=Date.parse(row.checkedAt);
  // Do not present old static listings as live or refresh their timestamps.
  if(!Number.isFinite(checked)||checked>now||now-checked>14*86_400_000)continue;
  const places=dedupeNearbyPlaces(row.places).filter(p=>distanceKm(center,p)<=radius&&matchesCuisine(p,cuisine))
   .sort((a,b)=>distanceKm(center,a)-distanceKm(center,b)).slice(0,30);
  if(places.length)return {places,source:'OpenStreetMap · map snapshot',retrievedAt:row.checkedAt,stale:true as const};
 }
 return null;
}
