import {normalizeEventCity} from './eventCities.mjs';

export const TRIP_DESTINATION_KEY='wanderwhiz.trip-destination.v1';
export const DESTINATION_TOOLS=[
 {to:'/maps',label:'Food'},{to:'/attractions',label:'Things to do'},
 {to:'/weather',label:'Weather'},{to:'/events',label:'Events'}
];

// Opt-in data lives only on the selected navigation entry, never in global page state.
export function destinationForTool(path,state){
 return DESTINATION_TOOLS.some(tool=>tool.to===path)&&state?.source==='my-trip'
   ?normalizeEventCity(state.tripDestination):null;
}
export function readTripDestination(storage){
 try{return normalizeEventCity(JSON.parse(storage.getItem(TRIP_DESTINATION_KEY)));}catch{return null;}
}
export function writeTripDestination(storage,city){
 try{if(city)storage.setItem(TRIP_DESTINATION_KEY,JSON.stringify(city));else storage.removeItem(TRIP_DESTINATION_KEY);}catch{}
}
