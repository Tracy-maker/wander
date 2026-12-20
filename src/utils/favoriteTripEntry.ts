import {OTHER_CITY} from './favoriteCities.mjs';
import type {FavoriteCityGroup} from './favoriteCities.mjs';
import {countryCodeForName} from './eventCities.mjs';
import {destinationSavedPlaces,exactDestinationCity} from './itineraryDestination.mjs';
import {coordinate} from './mapData.mjs';
import {isAccommodationFavorite} from './tripPlan.mjs';
import {formatTripCity} from './pipItinerary.mjs';

const countryNames=new Intl.DisplayNames(['en'],{type:'region'});

export function favoriteTripEntry(group:FavoriteCityGroup|undefined){
 if(!group||group.key===OTHER_CITY||!group.country||countryCodeForName(group.country)!==group.country)return null;
 const destination=formatTripCity(group.name+', '+countryNames.of(group.country));
 if(destination.length>100)return null;
 const exact=exactDestinationCity(destination);
 const byCity=exact?destinationSavedPlaces(exact,group.places):group.places;
 const places=byCity.flatMap(place=>{
  // Events must be scheduled from a saved itinerary on a listed date.
  const point=place.kind!=='event'&&!isAccommodationFavorite(place)&&coordinate(place.latitude,place.longitude);
  return point?[{...place,...point}]:[];
 });
 return {destination,places};
}
