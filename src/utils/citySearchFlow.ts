import type {SearchLocation} from './mapProviders.mjs';

const CITY_SEARCH_MS=12_000;

export async function withCitySearchDeadline<T>(controller:AbortController, lookup:(signal:AbortSignal)=>Promise<T>):Promise<T>{
 // The calling page still owns cancellation and deciding whether this request is current.
 const timer=setTimeout(()=>controller.abort('timeout'),CITY_SEARCH_MS);
 try{return await lookup(controller.signal);}finally{clearTimeout(timer);}
}

export function classifyCityMatches(cities:SearchLocation[]){
 if(cities.length===1&&!cities[0].suggestion)return {kind:'exact',city:cities[0]} as const;
 if(cities.length)return {kind:'choices',cities} as const;
 return {kind:'empty'} as const;
}
