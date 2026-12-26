import {countryCodeForName, EVENT_CITIES, normalizeEventCity, searchEventCities} from './eventCities.mjs';
import type {EventCity} from './eventCities.mjs';
import {distanceKm} from './discovery.mjs';
import {coordinate} from './mapData.mjs';
import {isAccommodationFavorite} from './tripPlan.mjs';
import type {SavedPlace} from './tripPlan.mjs';
import {formatTripCity} from './pipItinerary.mjs';

const cityRadiusKm=40;
// Existing pins allow regional day trips, but a distant legacy pin must be rechecked.
const retainedPinRadiusKm=150;
export function isPinOutsideTripCity(city:{lat:number;lng:number}|null|undefined,place:{latitude:number;longitude:number}|undefined){
 return Boolean(city&&place&&distanceKm(city,place)>retainedPinRadiusKm);
}
const normalized=(value:unknown)=>String(value??'').normalize('NFKC').trim().toLowerCase();
const first=(value:string)=>value.split(',')[0].trim();
const extraCountries:Record<string,string>={'Asia/Kolkata':'IN','America/Toronto':'CA','America/Vancouver':'CA','Africa/Cairo':'EG','Africa/Johannesburg':'ZA','Asia/Dubai':'AE','America/Sao_Paulo':'BR'};
const extraCities:EventCity[]=[{name:'Kuala Lumpur',country:'MY',zone:'Asia/Kuala_Lumpur',lat:3.139,lng:101.6869}];
const cityCatalog:EventCity[]=[...EVENT_CITIES.flatMap(row=>{
 const c=normalizeEventCity(row);
 return c?[{...c,country:c.country||extraCountries[c.zone]||''}]:[];
}),...extraCities];
const aliases:Record<string,string>={'東京':'tokyo','东京':'tokyo','墨尔本':'melbourne','墨爾本':'melbourne','大阪':'osaka','京都':'kyoto','大连':'dalian','大連':'dalian'};
export function destinationCountry(value:string){
 const parts=value.split(',').map(piece=>piece.trim());
 return countryCodeForName(parts.at(-1))||null;
}
export function exactDestinationCity(value:string):EventCity|null {
 value=value.replace(/，/gu,',');
 const namedCountry=countryCodeForName(value);
 if(namedCountry&&!['SG'].includes(namedCountry))return null;
 const country=destinationCountry(value), raw=normalized(first(value)), term=aliases[raw]||raw;
 if(value.includes(',')&&(!country||value.split(',').length>2))return null; // The starter catalog has no verified administrative-region qualifiers.
 const found=cityCatalog.filter(c=>normalized(first(c.name))===term&&(!country||c.country===country));
 if(!found.length)return null;
 const chosen=found[0];return found.every(c=>distanceKm(chosen,c)<2)?chosen:null;
}
const cityParts=(value:string)=>value.normalize('NFKC').split(',').map(part=>part.trim()).filter(Boolean);
const cityKey=(value:string)=>value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const cityNameKey=(name:string)=>cityKey(aliases[normalized(name)]||name);

export function isSavedTripCity(destination:string,city:EventCity,allowCountryOnly=false){
 const [name,...qualifiers]=cityParts(destination),[candidate,...parts]=cityParts(city.name);
 if(!name||!candidate||!city.country||!coordinate(city.lat,city.lng))return false;
 const countryOnly=qualifiers.length===0?countryCodeForName(name):null;
 if(allowCountryOnly&&countryOnly&&countryOnly!=='SG')return city.country===countryOnly;
 if(cityNameKey(name)!==cityNameKey(candidate))return false;
 const country=qualifiers.length?countryCodeForName(qualifiers.at(-1)):null;
 if(country!==null&&country!==city.country)return false;
 const regions=country?qualifiers.slice(0,-1):qualifiers;
 const candidateRegions=parts.filter(part=>countryCodeForName(part)!==city.country).map(cityKey);
 return regions.every(region=>candidateRegions.includes(cityKey(region)));
}

export const savedTripCityKey=(id:string)=>'wander.trip.map-city.v1.'+id;
export function readRememberedTripCity(id:string,destination:string,...stores:(Pick<Storage,'getItem'>|undefined)[]){
 for(const store of stores){
  try{
   const row=JSON.parse(store?.getItem(savedTripCityKey(id))||'null');
   const city=normalizeEventCity(row?.city);
   if(row?.destination===destination&&city&&isSavedTripCity(destination,city,true))return city;
  }catch{/* An invalid/truncated device cache does not prevent fallback. */}
 }
 return null;
}

/** A confirmed portable city is the authority across devices. Legacy cache is
 * only a fallback for older trips that never saved a city identity. */
export function tripDestinationCity(plan:{id:string;destination:string;destinationCity?:EventCity},...stores:(Pick<Storage,'getItem'>|undefined)[]){
 const persisted=normalizeEventCity(plan.destinationCity);
 if(persisted&&isSavedTripCity(plan.destination,persisted))return persisted;
 return readRememberedTripCity(plan.id,plan.destination,...stores)??exactDestinationCity(plan.destination);
}

export async function resolveSavedTripCity(destination:string,signal:AbortSignal,fetchImpl:typeof fetch=fetch){
 const [name]=cityParts(destination);
 if(!name||!/^\p{L}/u.test(name)||(countryCodeForName(name)&&countryCodeForName(name)!=='SG'))return null;
 const local=exactDestinationCity(destination);
 if(local&&isSavedTripCity(destination,local))return local;
 const rows=(await searchEventCities(destination,signal,fetchImpl)).filter(city=>isSavedTripCity(destination,city));
 const first=rows[0];
 return first&&rows.every(city=>city.country===first.country&&distanceKm(city,first)<2)?first:null;
}

const countryNames=new Intl.DisplayNames(['en'],{type:'region'});

export function tripCityLabel(value:string, knownCountry?:string){
 const text=value.trim().replace(/，/gu,',').replace(/\s+/gu,' ');
 const parts=text.split(',').map(part=>part.trim()).filter(Boolean);
 if(!parts.length||!/^\p{L}/u.test(parts[0])||/^(?:choose a city|current location|selected location|nearby(?: places)?|map area|coordinates|unknown|other)$/i.test(parts[0]))return '';
 const cityOnlyCountry=countryCodeForName(parts[0]);
 if(cityOnlyCountry&&cityOnlyCountry!=='SG')return '';
 const known=knownCountry?countryCodeForName(knownCountry):null;
 const supplied=parts.length>1?countryCodeForName(parts.at(-1)):null;
 if(supplied&&known&&supplied!==known)return '';
 const match=exactDestinationCity(text);
 const country=supplied||known||match?.country;
 if(!country)return '';
 const city=formatTripCity(match?.name.split(',')[0]||parts[0]);
 const qualifiers=parts.slice(1,supplied?-1:undefined);
 const result=[city,...qualifiers.map(formatTripCity),countryNames.of(country)].join(', ');
 return result.length<=100?result:'';
}

export const tripCityFormatHint='Enter a city and country, for example Melbourne, Australia.';
export function isPlaceNearTripCity(city:EventCity|null,place:SavedPlace){
 if(!city||!coordinate(place.latitude,place.longitude))return false;
 return (!place.city?.country||place.city.country===city.country)&&distanceKm(city,place)<=cityRadiusKm;
}
export function destinationSavedPlaces(city:EventCity|null, saved:SavedPlace[]) {
 if(!city)return [];
 return saved.filter(place=>!isAccommodationFavorite(place)&&isPlaceNearTripCity(city,place)).map(place=>({place,distance:distanceKm(city,place)})).sort((a,b)=>a.distance-b.distance).map(row=>row.place);
}
// Saved events are selected by their listing city, not by device location or a made-up venue pin.
export function destinationSavedEvents(city:EventCity|null,saved:SavedPlace[]){
 if(!city)return [];
 const resolved=exactDestinationCity(city.name);
 const recognized=Boolean(resolved&&resolved.country===city.country&&distanceKm(city,resolved)<=20);
 return saved.filter(event=>event.kind==='event'&&event.city&&
  normalized(event.city.name)===normalized(first(city.name))&&
  (!event.city.country||event.city.country===city.country)&&
  (recognized||normalized(event.address.split(' · ').at(-1))===normalized(city.name)));
}
type PlaceFeature={
 geometry?:{type?:string;coordinates?:unknown[]};
 properties?:{osm_type?:string;osm_id?:number;name?:string;countrycode?:string;
  housenumber?:string;street?:string;city?:string;state?:string;country?:string};
};
export function destinationPlaceResults(body:unknown,city:EventCity):SavedPlace[]{
 const list=(body as {features?:unknown}|null)?.features;
 if(!Array.isArray(list))return [];
 const seen=new Set<string>();
 return list.flatMap((row:PlaceFeature|null)=>{
  const p=row?.properties,g=row?.geometry;
  if(!p?.name?.trim()||!p.osm_id||!['N','W','R'].includes(p.osm_type??'')||g?.type!=='Point')return [];
  const location=coordinate(g.coordinates?.[1],g.coordinates?.[0]);
  if(!location||distanceKm(city,location)>cityRadiusKm||
   (p.countrycode&&city.country&&p.countrycode.toUpperCase()!==city.country))return [];
  const id='itinerary-photon:'+p.osm_type+':'+p.osm_id;
  if(seen.has(id))return [];seen.add(id);
  return [{id,kind:'attraction' as const,name:p.name.trim().slice(0,180),
   latitude:location.lat,longitude:location.lng,
   address:[[p.housenumber,p.street].filter(Boolean).join(' '),p.city||p.state,p.country].filter(Boolean).join(', ').slice(0,300),
   url:null,admission:'unknown' as const,start:null,end:null}];
 }).slice(0,8);
}
export async function searchDestinationPlaces(query:string,city:EventCity,signal:AbortSignal,fetchImpl:typeof fetch=fetch) {
 const params=new URLSearchParams({q:query.trim().slice(0,120)+' '+first(city.name),
  lat:String(city.lat),lon:String(city.lng),limit:'12'});
 const response=await fetchImpl('https://photon.komoot.io/api/?'+params,{signal});
 if(!response.ok)throw Error('Place lookup unavailable');
 return destinationPlaceResults(await response.json(),city);
}

function placeSearchKey(title:string){
 return title.trim().replace(/\s+(?:walk|stroll|visit|tour)$/i,'').replace(/^(?:visit|explore|walk around)\s+/i,'')
  .normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]/gu,'');
}
export async function searchDestinationGuidePlaces(query:string,city:EventCity,signal:AbortSignal,fetchImpl:typeof fetch=fetch):Promise<SavedPlace[]>{
 const key=placeSearchKey(query);
 if(key.length<2)return [];
 const p=new URLSearchParams({mode:'attractions',city:city.name,lat:String(city.lat),lng:String(city.lng)});
 const response=await fetchImpl('/api/city-guide?'+p,{signal});
 if(!response.ok)throw Error('City guide unavailable');
 const data=await response.json() as {places?:Array<{id?:string;name?:string;latitude?:number;longitude?:number;address?:string}>};
 const list=Array.isArray(data?.places)?data.places:[];
 return list.flatMap(row=>{
  if(!row?.id||!row.name||placeSearchKey(row.name)!==key)return [];
  const point=coordinate(row.latitude,row.longitude);
  if(!point||distanceKm(city,point)>cityRadiusKm)return [];
  return [{id:row.id,name:row.name,latitude:point.lat,longitude:point.lng,kind:'attraction' as const,
   address:row.address||city.name,url:null,admission:'unknown' as const,start:null,end:null}];
 }).slice(0,5);
}

/** Retain provider identity when transferring a selected public chat city.
 * A raw map/device point is not a verified city and may not invent a zone. */
export function confirmedChatCity(location:{label:string;lat:number;lng:number;identity?:{id:string;country:string|null;zone:string|null;region:string|null};city?:EventCity}|null|undefined){
 if(!location)return null;
 const point=coordinate(location.lat,location.lng);
 if(!point)return null;
 const identity=location.identity;
 if(identity&&(!identity.country||!identity.zone))return null;
 const candidate=normalizeEventCity(location.city??(identity?{name:location.label,lat:point.lat,lng:point.lng,country:identity.country,zone:identity.zone,region:identity.region,providerId:identity.id}:exactDestinationCity(location.label)));
 return candidate&&isSavedTripCity(location.label,candidate)&&distanceKm(candidate,point)<2?candidate:null;
}
