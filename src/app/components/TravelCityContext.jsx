import React,{createContext,useCallback,useContext,useEffect,useState} from 'react';
import {EVENT_STORAGE,EVENT_CITIES,initialEventCity,normalizeEventCity,cityNearPoint} from '../../utils/eventCities.mjs';
import {coordinate} from '../../utils/mapData.mjs';
export const TRAVEL_CITY_STORAGE='wanderwhiz.travel.city.v1';
const Context=createContext(null);
export function asTravelCity(raw){
 if(!raw)return null;
 const p=coordinate(raw.lat,raw.lng);if(!p)return null;
 const label=String(raw.label||raw.name||'').trim();
 const known=EVENT_CITIES.find(c=>c.name.toLowerCase()===label.split(',')[0].toLowerCase()&&Math.abs(c.lat-p.lat)<.5&&Math.abs(c.lng-p.lng)<.5);
 const nearby=!raw.zone&&!known?cityNearPoint(p):null;
 const city=normalizeEventCity({...known,...raw,name:raw.name||known?.name||nearby?.name||label,zone:raw.zone||known?.zone||nearby?.zone});
 return city?{...city,label:nearby?nearby.name:label||city.name}:null;
}
function load(){
 const fallback=asTravelCity(initialEventCity(Intl.DateTimeFormat().resolvedOptions().timeZone)||EVENT_CITIES.find(c=>c.name==='Melbourne'));
 try{const current=JSON.parse(localStorage.getItem(TRAVEL_CITY_STORAGE));const c=asTravelCity(current?.city);if(c)return {city:c,manual:Boolean(current.manual)};
 const old=JSON.parse(localStorage.getItem(EVENT_STORAGE));const migrated=asTravelCity(old?.primary);if(migrated&&old.manual)return {city:migrated,manual:true};}catch{}
 return {city:fallback,manual:false};
}
export function TravelCityProvider({children}){
 const [state,setState]=useState(load);
 const chooseCity=useCallback((raw,manual=true)=>{const city=asTravelCity(raw);if(!city)return false;setState(old=>old.manual===manual&&JSON.stringify(old.city)===JSON.stringify(city)?old:{city,manual});return true;},[]);
 const chooseDevice=useCallback(point=>{const city=cityNearPoint(point);if(city)chooseCity(city,false);return city;},[chooseCity]);
 useEffect(()=>{try{localStorage.setItem(TRAVEL_CITY_STORAGE,JSON.stringify(state));}catch{}},[state]);
 return <Context.Provider value={{...state,chooseCity,chooseDevice}}>{children}</Context.Provider>;
}
export const useTravelCity=()=>useContext(Context);
