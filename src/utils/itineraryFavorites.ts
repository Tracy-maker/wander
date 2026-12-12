import {coordinate} from './mapData.mjs';
import {savedItem} from './tripPlan.mjs';
import type {SavedPlace,TripState} from './tripPlan.mjs';
import type {ConfirmedPlace,ItineraryActivity} from './pipItinerary.mjs';
import {favoriteCityFromLabel} from './favoriteCities.mjs';

const normalized=(value:string)=>value.normalize('NFKC').trim().toLowerCase();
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
