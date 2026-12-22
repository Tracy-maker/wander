import {EVENT_CITIES,countryCodeForName,normalizeEventCity} from './eventCities';
import type {ClockCity} from './cityPreferences.mjs';

// Use geocoder metadata or an exact, coordinate-verified catalogue match,
// never infer a country's identity from an IANA zone alone.
export function clockCityLabel(city:ClockCity){
 const parts=city.name.split(',').map(s=>s.trim());
 const name=parts[0]||city.name;
 const explicit=(city as ClockCity&{country?:string}).country;
 const known=EVENT_CITIES.find(c=>c.zone===city.zone&&c.name.toLowerCase()===name.toLowerCase()&&Math.hypot(c.lat-city.lat,c.lng-city.lng)<.3);
 const country=(explicit&&/^[A-Z]{2}$/.test(explicit)?countryCodeForName(explicit):null)||(known?normalizeEventCity(known)?.country:null)||(parts.length>1?countryCodeForName(parts.at(-1)):null)||'';
 return {name:country?name:city.name,country};
}
