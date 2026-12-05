import {WORLD_CITIES} from './worldTime.mjs';
import {coordinate} from './mapData.mjs';
export const MAX_FAVORITES=6;
export const CITY_STORAGE='wanderwhiz.clock.preferences.v1';
export const cityKey=c=>c.zone+':'+Number(c.lat).toFixed(2)+':'+Number(c.lng).toFixed(2);
export function validCity(c){
 if(!c||typeof c.name!=='string'||!c.name.trim()||c.name.length>180||typeof c.zone!=='string')return null;
 const p=coordinate(c.lat,c.lng);if(!p)return null;
 try{new Intl.DateTimeFormat('en',{timeZone:c.zone}).format();}catch{return null;}
 return {...p,name:c.name.trim(),zone:c.zone};
}
export function defaultPreferences(zone){
 const home=WORLD_CITIES.find(c=>c.zone===zone)||WORLD_CITIES.find(c=>c.name==='Melbourne');
 return {home,favorites:['London','Tokyo','New York'].map(n=>WORLD_CITIES.find(c=>c.name===n)).filter(c=>cityKey(c)!==cityKey(home))};
}
export function sanitizePreferences(value,zone){
 const fallback=defaultPreferences(zone),home=validCity(value?.home)||fallback.home;
 if(!Array.isArray(value?.favorites))return {...fallback,home,favorites:fallback.favorites.filter(c=>cityKey(c)!==cityKey(home))};
 const seen=new Set([cityKey(home)]),favorites=[];
 for(const raw of value.favorites){const c=validCity(raw);if(!c||seen.has(cityKey(c)))continue;seen.add(cityKey(c));favorites.push(c);if(favorites.length===MAX_FAVORITES)break;}
 return {home,favorites};
}
export function updatePreferences(p,city,action){
 const c=validCity(city);if(!c)return p;const k=cityKey(c);
 if(action==='home')return {...p,home:c,favorites:p.favorites.filter(f=>cityKey(f)!==k)};
 if(action==='remove')return {...p,favorites:p.favorites.filter(f=>cityKey(f)!==k)};
 if(action==='add'&&p.favorites.length<MAX_FAVORITES&&cityKey(p.home)!==k&&!p.favorites.some(f=>cityKey(f)===k))return {...p,favorites:[...p.favorites,c]};
 return p;
}
export async function findClockCities(query,signal){
 const q=query.trim();if(!q)return [];
 const local=WORLD_CITIES.filter(c=>c.name.toLowerCase().includes(q.toLowerCase()));
 if(local.length)return local;
 const url=new URL('https://geocoding-api.open-meteo.com/v1/search');url.searchParams.set('name',q);url.searchParams.set('count','8');url.searchParams.set('language','en');url.searchParams.set('format','json');
 const response=await fetch(url,{signal});if(!response.ok)throw Error('City search is temporarily unavailable.');
 const data=await response.json();return (data.results||[]).map(r=>validCity({name:[r.name,r.admin1,r.country].filter(Boolean).join(', '),zone:r.timezone,lat:r.latitude,lng:r.longitude})).filter(Boolean);
}
