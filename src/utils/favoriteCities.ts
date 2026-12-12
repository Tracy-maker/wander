import {distanceKm} from './discovery.mjs';
import {EVENT_CITIES,countryCodeForName,countryForZone} from './eventCities.mjs';
import {coordinate} from './mapData.mjs';
import type {MapPoint} from './discovery.mjs';
import type {SavedPlace} from './tripPlan.mjs';

export type FavoriteCity = {name: string; country?: string};
const nameKey=(name: string)=>name.normalize('NFKC').trim().toLowerCase();
const regionNames=new Intl.DisplayNames(['en'],{type:'region'});
const extraZones: Record<string,string>={'America/Toronto':'CA','America/Vancouver':'CA','America/Sao_Paulo':'BR','Africa/Cairo':'EG','Africa/Johannesburg':'ZA','Asia/Dubai':'AE','Asia/Kolkata':'IN'};
const known=[...EVENT_CITIES.map(c=>({...c,country:countryForZone(c.zone)||extraZones[c.zone]})),{name:'Ottawa',lat:45.4215,lng:-75.6972,country:'CA'}];
const knownByName=new Map(known.map(city=>[nameKey(city.name),city]));
const generic=/^(?:choose a city|current location|nearby|map area|unknown|other)$/i;

export function normalizeFavoriteCity(value: unknown): FavoriteCity | undefined {
 if(!value||typeof value!=='object'||!('name' in value)||typeof value.name!=='string')return undefined;
 const name=value.name.trim().slice(0,100);
 if(!/\p{L}/u.test(name)||generic.test(name))return undefined;
 const rawCountry='country' in value&&typeof value.country==='string'?value.country:'';
 const knownCity=knownByName.get(nameKey(name));
 const country=rawCountry?countryCodeForName(rawCountry):knownCity?.country;
 return {name:knownCity?.name||name,...(country?{country}:{})};
}
export function favoriteCityFromLabel(label: string,country?: string): FavoriteCity | undefined {
 const [name,...area]=label.split(',').map(part=>part.trim());
 return normalizeFavoriteCity({name,country:country||area.map(countryCodeForName).at(-1)||undefined});
}

// An explicit searched city is context only near its own center, never a visitor's device location.
export function favoriteCityFromSearch(label: string,searchPoint: MapPoint | null,place: {latitude?: unknown; longitude?: unknown}) {
 return searchPoint&&distanceKm(searchPoint,place)<=15?favoriteCityFromLabel(label):undefined;
}
function cityForFavorite(place: SavedPlace): FavoriteCity | undefined {
 if(place.city)return place.city;
 const addressParts=place.address.split(/[·,]/).map(part=>part.trim());
 const exact=addressParts.map(part=>knownByName.get(nameKey(part))).filter((city):city is typeof known[number]=>Boolean(city));
 if(exact.length===1){
  const city=exact[0],point=coordinate(place.latitude,place.longitude);
  const country=addressParts.length>1?countryCodeForName(addressParts.at(-1)):null;
  if(country||!point||distanceKm(point,city)<=40)return {name:city.name,country:country||city.country};
 }
 if(place.kind==='event'&&place.address.includes(' · ')){
  // Older event cards included their selected city as the last address segment.
  const label=place.address.split(' · ').at(-1);
  const eventCity=label?.includes(',')?favoriteCityFromLabel(label):undefined;
  if(eventCity?.country)return eventCity;
 }
 const point=coordinate(place.latitude,place.longitude);
 if(!point)return undefined;
 const nearby=known.map(city=>({city,distance:distanceKm(point,city)})).filter(row=>row.distance<=15).sort((a,b)=>a.distance-b.distance);
 if(!nearby.length||(nearby[1]&&nearby[1].distance-nearby[0].distance<3))return undefined;
 return {name:nearby[0].city.name,country:nearby[0].city.country};
}
export type FavoriteCityGroup = {key: string; name: string; country?: string; label: string; places: SavedPlace[]};
export const OTHER_CITY='other';
export function groupFavoriteCities(places: SavedPlace[]): FavoriteCityGroup[]{
 const groups=new Map<string,FavoriteCityGroup>();
 const matches=places.map(place=>({place,city:cityForFavorite(place)}));
 const countries=new Map<string,Set<string>>();
 for(const {city} of matches){
  if(!city)continue;
  const key=nameKey(city.name),values=countries.get(key)||new Set<string>();
  values.add(city.country||'');countries.set(key,values);
 }
 for(const {place,city} of matches){
  const name=city?.name||'Other cities';
  const knownCountries=city?countries.get(nameKey(name)):undefined;
  const country=city?.country;
  const key=city?'city:'+nameKey(name)+':'+(country||''):OTHER_CITY;
  const label=knownCountries&&knownCountries.size>1?name+' · '+(country?regionNames.of(country):'country unknown'):name;
  const group=groups.get(key);
  if(group)group.places.push(place);
  else groups.set(key,{key,name,country,label,places:[place]});
 }
 return [...groups.values()].sort((a,b)=>Number(a.key===OTHER_CITY)-Number(b.key===OTHER_CITY)||a.label.localeCompare(b.label));
}

export function groupFavoriteCountries(cities: FavoriteCityGroup[]){
 const groups=new Map<string,{key:string;label:string;cities:FavoriteCityGroup[]}>();
 for(const city of cities){
  const country=city.country||OTHER_CITY;
  const group=groups.get(country);
  if(group)group.cities.push(city);
  else groups.set(country,{key:country,label:city.country?regionNames.of(city.country)||city.country:'Other locations',cities:[city]});
 }
 return [...groups.values()].sort((a,b)=>Number(a.key===OTHER_CITY)-Number(b.key===OTHER_CITY)||a.label.localeCompare(b.label));
}
