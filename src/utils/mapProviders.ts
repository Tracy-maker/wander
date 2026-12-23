import { areaFor, coordinate, normalizePlaces, normalizeOsm, osmQuery, providerError, localSearch, localCitySuggestions, CITIES, PLACE_TYPES } from './mapData.mjs';

// Low-volume requests use Private.coffee's Overpass service, which permits app use.
// Use a dedicated provider for production-scale traffic and review provider terms.
import type {OsmElement} from './mapData.mjs';
import {cityQueryParts,lookupPublicCityRows,matchingCityRows,publicCityIdentity,mergeCityChoices,countryCodeForName,normalizedCityText} from './globalCityLookup.ts';
import type {MappedPlace, MapPoint} from './discovery.mjs';
export interface SearchLocation extends MapPoint {label: string; suggestion?: boolean; identity?: ReturnType<typeof publicCityIdentity>}
type CensusRow = {trading_name: string; business_address: string; latitude: number; longitude: number};
type LegacyCityRow = {lat?: unknown; lon?: unknown; display_name?: string};
const osmEndpoint = process.env.REACT_APP_MAP_OVERPASS_URL === 'disabled' ? '' : (process.env.REACT_APP_MAP_OVERPASS_URL || 'https://overpass.private.coffee/api/interpreter');
const geocoder = process.env.REACT_APP_MAP_GEOCODER_URL;
export const placesConfigured = Boolean(osmEndpoint);
const cache = new Map<string, {time: number; result: MappedPlace[]}>();
const melbourneFallback = process.env.REACT_APP_MAP_MELBOURNE_FALLBACK !== 'disabled';
const isMelbourne = (p: MapPoint) => p.lat>=-37.92&&p.lat<=-37.70&&p.lng>=144.78&&p.lng<=145.08;
// Official census data are historical, not a live business directory.
async function melbournePlaces(center: MapPoint,signal: AbortSignal){
 const a=areaFor(center,0.012),url=new URL('https://data.melbourne.vic.gov.au/api/explore/v2.1/catalog/datasets/cafes-and-restaurants-with-seating-capacity/records');
 const fields='trading_name,business_address,latitude,longitude,census_year';
 url.searchParams.set('where',`year(census_year)=2024 AND latitude>=${a.sw.lat} AND latitude<=${a.ne.lat} AND longitude>=${a.sw.lng} AND longitude<=${a.ne.lng} AND industry_anzsic4_description IN ('Cafes and Restaurants','Takeaway Food Services')`);
 url.searchParams.set('select',fields);url.searchParams.set('group_by',fields);url.searchParams.set('limit','100');
 const data=await json<{results?: CensusRow[]}>(url,{signal});if(!Array.isArray(data.results))throw Error('The Melbourne census service returned invalid data.');
 return normalizePlaces(data.results.map(r=>({id:`census:${r.trading_name}:${r.latitude}:${r.longitude}`,name:r.trading_name,address:r.business_address,latitude:r.latitude,longitude:r.longitude,rating:null,source:'City of Melbourne · 2024 census',historical:true})));
}
async function timedFetch(url: URL,signal: AbortSignal,ms=7000){
 const c=new AbortController();const abort=()=>c.abort(signal!.reason);if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(()=>c.abort('provider timeout'),ms);
 try{return await json<{remark?: unknown; elements?: OsmElement[]}>(url,{signal:c.signal});}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
async function json<T>(url: URL, options: RequestInit) : Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) throw Error(providerError(response.status));
  return response.json();
}
export async function searchPlaces(type: string, center: MapPoint, signal: AbortSignal) {
  if (!PLACE_TYPES.includes(type)) throw Error('Unsupported place category.');
  const area = areaFor(center);
  const key = `${type}:${center.lat.toFixed(3)}:${center.lng.toFixed(3)}`;
  const existing = cache.get(key);
  if (existing && Date.now() - existing.time < 120000) return existing.result;
  let result: MappedPlace[] | undefined;
  let upstreamError: unknown;
  if (!result && osmEndpoint) {
    try {
      const url = new URL(osmEndpoint);
      url.searchParams.set('data',osmQuery(type,area));
      const data=await timedFetch(url,signal);
      if(data.remark)throw Error('The places service could not complete the area search. Try a smaller area later.');
      result=normalizeOsm(data);
    }catch(error){if(signal?.aborted)throw error;upstreamError=error;}
  }
  if ((!result||!result.length)&&melbourneFallback&&osmEndpoint&&type==='restaurants'&&isMelbourne(center)){
    try{const fallback=await melbournePlaces(center,signal);if(fallback.length)result=fallback;}
    catch(error){if(signal?.aborted)throw error;if(!upstreamError)upstreamError=error;}
  }
  if(!result&&upstreamError){
    const message = typeof upstreamError === 'object' && 'message' in upstreamError ? upstreamError.message : undefined;
    throw Error((typeof message === 'string' && message) || 'Places service unavailable. Try again or use the external map.');
  }
  if (!result) throw Error('Configure a places provider to load nearby listings. You can still use the map and city search.');
  if (cache.size >= 50) cache.delete(cache.keys().next().value!);
  cache.set(key,{time:Date.now(),result});
  return result;
}
export async function searchCities(query: string, signal: AbortSignal) : Promise<SearchLocation[]> {
  const q = query.trim();
  const local = localSearch(q);
  if (!q || /^-?\d+(?:\.\d+)?\s*[, ]\s*-?\d+(?:\.\d+)?$/.test(q)) return local;
  const suggestions=localCitySuggestions(q);
  const {name,country,regions}=cityQueryParts(q);
  const localChoices=(country?CITIES.filter(row=>normalizedCityText(row.label.split(',')[0])===normalizedCityText(name)):local)
   .filter(row=>!regions.length&&(!country||countryCodeForName(row.label.split(',').at(-1))===country))
   .map(row=>({...row,...(normalizedCityText(row.label.split(',')[0])===normalizedCityText(name)?{}:{suggestion:true})}));
  let result: SearchLocation[] = [];
  // A qualifier becomes an explicit provider filter, not part of a fuzzy name.
  // Never silently resolve a qualified query to another country/region.
  try{
    const rows=matchingCityRows(await lookupPublicCityRows(name,country,signal),country,regions);
    result=rows.map(row=>({lat:row.latitude,lng:row.longitude,label:[row.name,row.admin1,row.country].filter(Boolean).join(', '),identity:publicCityIdentity(row)}));
  }catch(error){if(signal?.aborted)throw error;if(!geocoder||country||regions.length){if(localChoices.length)return localChoices;if(suggestions.length)return suggestions;throw error;}}
  if(!result.length&&!localChoices.length&&geocoder&&!country&&!regions.length){
    const url=new URL(geocoder);url.searchParams.set('q',q);url.searchParams.set('format','jsonv2');url.searchParams.set('limit','5');
    const data=await json<LegacyCityRow[]>(url,{signal});if(!Array.isArray(data))throw Error('City search returned invalid data.');
    result=data.flatMap(row=>{const point=coordinate(row.lat,row.lon);return point&&row.display_name?[{...point,label:row.display_name}]:[];});
  }
  result=mergeCityChoices<SearchLocation>(result,localChoices,row=>row.label,row=>row.identity?.country||countryCodeForName(row.label.split(',').at(-1))||undefined,name);
  if(suggestions.length)result=[...suggestions,...result.filter(city=>!suggestions.some(s=>Math.abs(s.lat-city.lat)<.04&&Math.abs(s.lng-city.lng)<.04))].slice(0,8);
  return result;
}
