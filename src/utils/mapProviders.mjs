import { areaFor, coordinate, normalizePlaces, normalizeOsm, osmQuery, providerError, localSearch, PLACE_TYPES } from './mapData.mjs';

// Low-volume requests use Private.coffee's Overpass service, which permits app use.
// Use a dedicated provider for production-scale traffic and review provider terms.
const rapidKey = process.env.REACT_APP_MAP_RAPIDAPI_KEY;
const rapidHost = process.env.REACT_APP_MAP_RAPIDAPI_HOST || 'travel-advisor.p.rapidapi.com';
const osmEndpoint = process.env.REACT_APP_MAP_OVERPASS_URL === 'disabled' ? '' : (process.env.REACT_APP_MAP_OVERPASS_URL || 'https://overpass.private.coffee/api/interpreter');
const geocoder = process.env.REACT_APP_MAP_GEOCODER_URL;
export const placesConfigured = Boolean(rapidKey || osmEndpoint);
const cache = new Map();
const cityCache = new Map();
async function json(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw Error(providerError(response.status));
  return response.json();
}
export async function searchPlaces(type, center, signal) {
  if (!PLACE_TYPES.includes(type)) throw Error('Unsupported place category.');
  const area = areaFor(center);
  const key = `${type}:${center.lat.toFixed(3)}:${center.lng.toFixed(3)}`;
  const existing = cache.get(key);
  if (existing && Date.now() - existing.time < 120000) return existing.result;
  let result;
  if (rapidKey) {
    const params = new URLSearchParams({bl_latitude:area.sw.lat,bl_longitude:area.sw.lng,tr_latitude:area.ne.lat,tr_longitude:area.ne.lng});
    const base = process.env.REACT_APP_MAP_PLACES_BASE_URL || 'https://travel-advisor.p.rapidapi.com';
    try {
      const data = await json(`${base.replace(/\/$/,'')}/${type}/list-in-boundary?${params}`,{signal,headers:{'x-rapidapi-key':rapidKey,'x-rapidapi-host':rapidHost}});
      result = normalizePlaces(data.data).map(p=>({...p,source:'Tripadvisor'}));
    } catch (error) {
      if (signal?.aborted || !osmEndpoint) throw error;
    }
  }
  if (!result && osmEndpoint) {
    const url = new URL(osmEndpoint);
    url.searchParams.set('data',osmQuery(type,area));
    const data=await json(url,{signal});
    if(data.remark)throw Error('The places service could not complete the area search. Try a smaller area later.');
    result = normalizeOsm(data);
  }
  if (!result) throw Error('Configure a places provider to load nearby listings. You can still use the map and city search.');
  if (cache.size >= 50) cache.delete(cache.keys().next().value);
  cache.set(key,{time:Date.now(),result});
  return result;
}
export async function searchCities(query, signal) {
  const q = query.trim();
  const local = localSearch(q);
  if (local.length || !q) return local;
  if (cityCache.has(q.toLowerCase())) return cityCache.get(q.toLowerCase());
  let result = [];
  if (geocoder) {
    const url = new URL(geocoder);
    url.searchParams.set('q',q); url.searchParams.set('format','jsonv2'); url.searchParams.set('limit','5');
    const data = await json(url,{signal});
    if (!Array.isArray(data)) throw Error('City search returned an invalid response.');
    result = data.flatMap(row => {const p=coordinate(row.lat,row.lon);return p && row.display_name ? [{...p,label:row.display_name}] : [];});
  } else if (process.env.REACT_APP_GEO_API_URL && process.env.REACT_APP_RAPIDAPI_KEY) {
    const base=process.env.REACT_APP_GEO_API_URL.replace(/\/$/,'');
    const data=await json(`${base}/cities?${new URLSearchParams({namePrefix:q,limit:'5'})}`,{signal,headers:{'x-rapidapi-key':process.env.REACT_APP_RAPIDAPI_KEY,'x-rapidapi-host':process.env.REACT_APP_RAPIDAPI_HOST}});
    result=(data.data||[]).flatMap(row=>{const p=coordinate(row.latitude,row.longitude);return p?[{...p,label:`${row.name}, ${row.countryCode}`}]:[];});
  }
  else {
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.searchParams.set('name', q); url.searchParams.set('count','5'); url.searchParams.set('language','en'); url.searchParams.set('format','json');
    const data=await json(url,{signal});
    result=(data.results||[]).flatMap(row=>{const p=coordinate(row.latitude,row.longitude);return p?[{...p,label:[row.name,row.admin1,row.country].filter(Boolean).join(', ')}]:[];});
  }
  if (cityCache.size >= 50) cityCache.delete(cityCache.keys().next().value);
  cityCache.set(q.toLowerCase(),result);
  return result;
}
