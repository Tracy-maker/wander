// Location and provider helpers. No dependency on the browser or React.
import {osmRainVisit,osmDeferredVisit} from './osmRainVisit.ts';
import type {MappedPlace, MapPoint} from './discovery.mjs';
export const DEFAULT_CENTER = { lat: -37.8136, lng: 144.9631 };
export const PLACE_TYPES = ['restaurants', 'hotels', 'attractions'];
export function coordinate(lat: unknown, lng: unknown) : MapPoint | null {
  if (!['string','number'].includes(typeof lat) || !['string','number'].includes(typeof lng) || lat == null || lng == null || String(lat).trim() === '' || String(lng).trim() === '') return null;
  const a = Number(lat), b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? {lat:a,lng:b} : null;
}
export function areaFor(center: {lat?: unknown; lng?: unknown} | null | undefined, radius = 0.025) {
  const point = coordinate(center?.lat, center?.lng);
  if (!point || !Number.isFinite(radius) || radius <= 0 || radius > 0.1) throw Error('Choose a valid search area.');
  return {sw:{lat:Math.max(-90,point.lat-radius),lng:Math.max(-180,point.lng-radius)},ne:{lat:Math.min(90,point.lat+radius),lng:Math.min(180,point.lng+radius)}};
}
export function normalizePlaces(rows: unknown) : MappedPlace[] {
  if (!Array.isArray((rows as (Partial<MappedPlace> & {location_id?: unknown} | null)[]))) throw Error('The places provider returned an invalid response.');
  const seen = new Set();
  return (rows as (Partial<MappedPlace> & {location_id?: unknown} | null)[]).flatMap(row => {
    if (!row || typeof row !== 'object') return [];
    const point = coordinate(row.latitude, row.longitude);
    if (!point || typeof row.name !== 'string' || !row.name.trim()) return [];
    const id = String(row.location_id || row.id || `${row.name}:${point.lat}:${point.lng}`);
    if (seen.has(id)) return [];
    seen.add(id);
    const score = row.rating == null || String(row.rating).trim() === '' ? null : Number(row.rating);
    return [{...row,id,name:row.name.trim(),latitude:point.lat,longitude:point.lng,rating:Number.isFinite(score!) && score! > 0 && score! <= 5 ? score! : null}];
  });
}
export function filterPlaces<T extends MappedPlace>(places: T[], rating: string | number) {
  return rating === '' ? places : places.filter(p => p.rating !== null && p.rating >= Number(rating));
}
export function providerError(status: number) {
  if (status === 429) return 'The places service is rate limited. Wait a moment and try again.';
  if (status === 401 || status === 403) return 'The places service is not authorised. Check its API configuration.';
  return 'The places service is temporarily unavailable. Please try again.';
}
export function safeLink(value: unknown) {
  if (typeof value !== 'string' || value.length > 4096 || /[\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    // Reject credentials/user-info (which can disguise the actual destination)
    // and executable, local-file, blob or data protocols at every link boundary.
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export function osmQuery(type: string, area: {sw: MapPoint; ne: MapPoint} | null | undefined) {
  const selectors: Record<string,string> = {restaurants:'["amenity"~"^(restaurant|cafe|fast_food|food_court)$"]',hotels:'["tourism"~"^(hotel|hostel|guest_house|motel)$"]',attractions:'["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park)$"]'};
  if (!selectors[type]) throw Error('Unsupported place category.');
  const sw=coordinate(area?.sw?.lat,area?.sw?.lng),ne=coordinate(area?.ne?.lat,area?.ne?.lng);
  if (!sw || !ne || ne.lat < sw.lat || ne.lng < sw.lng || ne.lat-sw.lat > 0.21 || ne.lng-sw.lng > 0.21) throw Error('Choose a smaller search area.');
  return `[out:json][timeout:15];nwr${selectors[type]}["name"](${sw.lat},${sw.lng},${ne.lat},${ne.lng});out center 150;`;
}
export type OsmElement = {type?: string; id?: string | number; tags?: Record<string,string>; lat?: number; lon?: number; center?: {lat?: number; lon?: number}};
export function normalizeOsm(input: unknown) {
  const data = input as {elements?: OsmElement[]} | null | undefined;
  const elements = data?.elements;
  if (!Array.isArray(elements)) throw Error('The map data provider returned an invalid response.');
  const diet=(tags:OsmElement['tags'])=>{const fields=Object.fromEntries(['vegetarian','vegan','halal'].flatMap(key=>{const value=typeof tags?.['diet:'+key]==='string'?tags['diet:'+key].toLowerCase().trim():null;return value&&['yes','only','no'].includes(value)?[[key,value]]:[];}));return Object.keys(fields).length?{diet:fields}:{};};
  return normalizePlaces(elements.map(e => ({id:`${e.type}/${e.id}`,name:e.tags?.name,latitude:e.lat ?? e.center?.lat,longitude:e.lon ?? e.center?.lon,rating:null,address:[e.tags?.['addr:housenumber'],e.tags?.['addr:street'],e.tags?.['addr:city']].filter(Boolean).join(' '),website:e.tags?.website || e.tags?.['contact:website'],phone:e.tags?.phone || e.tags?.['contact:phone'],source:'OpenStreetMap',admission:e.tags?.fee==='no'?'free':e.tags?.fee==='yes'?'paid':'unknown',admissionSource:e.tags?.fee==='no'||e.tags?.fee==='yes'?'OpenStreetMap fee tag':null,feeChecked:e.tags?.['check_date:fee']||e.tags?.check_date||null,hours:e.tags?.opening_hours,rainVisit:osmRainVisit(`${e.type}/${e.id}`,e.tags,e.lat??e.center?.lat,e.lon??e.center?.lon),deferredVisit:osmDeferredVisit(`${e.type}/${e.id}`,e.tags,e.lat??e.center?.lat,e.lon??e.center?.lon),wikidata:e.tags?.wikidata,commonsFile:e.tags?.wikimedia_commons||(/^File:/i.test(e.tags?.image||'')?e.tags?.image:undefined),kind:e.tags?.amenity||e.tags?.tourism||'',...diet(e.tags),landmark:Boolean(e.tags?.wikidata||e.tags?.wikipedia),cuisine:(e.tags?.cuisine||'').split(';').filter(Boolean).map(name=>({name}))})));
}
const CITY_ROWS: [string,number,number][] = [
  ['Melbourne, Australia',-37.8136,144.9631], ['Sydney, Australia',-33.8688,151.2093], ['Brisbane, Australia',-27.4698,153.0251], ['Perth, Australia',-31.9523,115.8613], ['Adelaide, Australia',-34.9285,138.6007], ['Darwin, Australia',-12.4634,130.8456], ['Canberra, Australia',-35.2809,149.1300], ['Hobart, Australia',-42.8821,147.3272], ['Shenzhen, China',22.5431,114.0579], ['Dalian, China',38.9140,121.6147], ['Shanghai, China',31.2304,121.4737], ['Beijing, China',39.9042,116.4074], ['London, UK',51.5072,-0.1276], ['New York, USA',40.7128,-74.0060], ['Tokyo, Japan',35.6762,139.6503], ['Singapore',1.3521,103.8198], ['Paris, France',48.8566,2.3522]
];
export const CITIES = CITY_ROWS.map(([label,lat,lng])=>({label,lat,lng}));
export function localSearch(query: string) {
  const q=query.trim();
  if(!q) return [];
  const match=q.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if(match){const p=coordinate(match[1],match[2]);return p?[{...p,label:`${p.lat}, ${p.lng}`}]:[];}
  return CITIES.filter(c=>c.label.toLowerCase().includes(q.toLowerCase()));
}

// A cautious suggestion for well-known cities when the user makes a one-character typo.
export function localCitySuggestions(query: unknown) {
 const name=String(query||'').normalize('NFKD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase();
 if(name.length<5||!/^[a-z]+(?: [a-z]+)*$/.test(name))return [];
 const close=(a: string,b: string)=>{
  if(a===b||Math.abs(a.length-b.length)>1)return false;
  if(a.length>b.length)[a,b]=[b,a];
  let i=0;while(i<a.length&&a[i]===b[i])i++;
  if(a.length!==b.length)return a.slice(i)===b.slice(i+1);
  return a.slice(i+1)===b.slice(i+1)||(a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
 };
 return CITIES.filter(city=>close(name,city.label.split(',')[0].toLowerCase())).map(city=>({...city,suggestion:true}));
}
