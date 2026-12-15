import {providerJson} from './provider-reliability.mjs';
import {coordinate} from '../src/utils/mapData.mjs';
import {distanceKm} from '../src/utils/discovery.mjs';
import {normalizeEventCity} from '../src/utils/eventCities.mjs';
import {enrichAttractions} from './attractionDetails.mjs';
import {loadCityAttractions} from './cityGuideAttractions.mts';
import type {MapPoint} from '../src/utils/discovery.mjs';
import type {EventCity, GuidePlace} from '../src/utils/eventCities.mjs';
export {normalizeWikiAttractions,rankCityAttractions,recentViews} from './cityGuideAttractions.mts';

type OsmElement = {lat?: number; lon?: number; center?: {lat: number; lon: number}; tags?: Record<string,string>};
type OsmResponse = {remark?: unknown; elements: OsmElement[]};
type NearResult = {cities: (MapPoint & {name: string; zone: string; country?: string})[]};
type GuideResult = {places: GuidePlace[]; ranking: string};
type LocalResult = {city: EventCity | null; degraded?: true};
type GuideResponse = NearResult | GuideResult | LocalResult;
type CityGuideOptions = {fetchImpl?: typeof fetch; enrich?: typeof enrichAttractions};
type LocalCityFeature = {
 properties?: {city?: unknown; osm_value?: string; name?: unknown; countrycode?: unknown};
 geometry?: {coordinates?: unknown[]};
};
type LocalCityResponse = {features?: LocalCityFeature[]};
const agent='WanderWhiz/1.0 (low-volume city travel guide; https://wander-liard.vercel.app)';
const cache=new Map<string, {at: number;value: GuideResponse}>(),pending=new Map<string, Promise<GuideResponse>>();
const fail=(message: string,status=503)=>Object.assign(Error(message),{status});
const clean=(s: unknown)=>typeof s==='string'?s.trim().slice(0,180):'';
// Callers use disjoint 'local', 'near' and 'guide' cache-key namespaces.
async function cached<T extends GuideResponse>(key: string,load: () => Promise<T>): Promise<T> {const item=cache.get(key);if(item&&Date.now()-item.at<600000)return item.value as T;const running=pending.get(key);if(running)return running as Promise<T>;const p=load().then(value=>{if(cache.size>=120)cache.delete(cache.keys().next().value!);cache.set(key,{at:Date.now(),value});return value;}).finally(()=>pending.delete(key));pending.set(key,p);return p;}
function json<T>(url: string, fetchImpl: typeof fetch, opts: RequestInit = {}): Promise<T> {
 return providerJson<T>(url, {...opts, headers:{'User-Agent':agent, ...opts.headers}, redirect:'error'}, {fetchImpl});
}
export function normalizeNearbyTowns(data: OsmResponse | null | undefined,point: MapPoint,zone: string,country?: string){
 const rows=(data?.elements||[]).flatMap(e=>{const p=coordinate(e.lat??e.center?.lat,e.lon??e.center?.lon);const name=clean(e.tags?.['name:en']||e.tags?.name);if(!p||!name||!['city','town'].includes(e.tags?.place!))return [];return [{...p,name,zone,...(country?{country}:{})}];});
 return rows.filter(c=>distanceKm(point,c)>8&&distanceKm(point,c)<=180).sort((a,b)=>distanceKm(point,a)-distanceKm(point,b)).slice(0,40);
}
async function overpass(query: string,fetchImpl: typeof fetch){const data=await json<OsmResponse>('https://overpass-api.de/api/interpreter',fetchImpl,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({data:query})});if(data.remark||!Array.isArray(data.elements))throw fail('City data unavailable');return data;}
const localities=new Set(['city','town','village','hamlet','municipality']);
function localCity(data: LocalCityResponse | null | undefined,point: MapPoint,zone: unknown){
 const features=data?.features;
 for(const feature of Array.isArray(features)?features:[]){
  const props=feature?.properties||{},coords=feature?.geometry?.coordinates;
  const location=Array.isArray(coords)&&coordinate(coords[1],coords[0]);
  if(!location||distanceKm(location,point)>25)continue;
  const name=clean(props.city)||(localities.has(props.osm_value??'')?clean(props.name):'');
  const country=clean(props.countrycode).toUpperCase();
  if(!name||!/^[A-Z]{2}$/.test(country))continue;
  const city=normalizeEventCity({...point,name,zone,country});
  if(city)return city;
 }
 return null;
}
async function localGuide(point: MapPoint,fetchImpl: typeof fetch){
 const coords={lat:point.lat.toFixed(2),lng:point.lng.toFixed(2)};
 return cached('local:'+coords.lat+':'+coords.lng,async()=>{
  const approx=coordinate(coords.lat,coords.lng)!; // Already validated before rounding.
  const reverse=new URLSearchParams({lat:coords.lat,lon:coords.lng,radius:'25',limit:'5',lang:'en'});
  const timezone=new URLSearchParams({latitude:coords.lat,longitude:coords.lng,timezone:'auto',current:'temperature_2m',forecast_days:'1'});
  const [map,clock]=await Promise.all([
   json<LocalCityResponse>('https://photon.komoot.io/reverse?'+reverse,fetchImpl),
   json<{timezone?: unknown}>('https://api.open-meteo.com/v1/forecast?'+timezone,fetchImpl),
  ]);
  return {city:localCity(map,approx,clock?.timezone)};
 }).catch(() => ({city:null, degraded:true as const})); // Leave the manual path available; don't cache an outage.
}
export function cityGuide(q: Record<string,unknown> & {mode:'attractions'},options?: CityGuideOptions): Promise<GuideResult>;
export function cityGuide(q: Record<string,unknown> & {mode:'nearby'},options?: CityGuideOptions): Promise<NearResult>;
export function cityGuide(q: Record<string,unknown> & {mode:'local'},options?: CityGuideOptions): Promise<LocalResult>;
export function cityGuide(q: Record<string,unknown>,options?: CityGuideOptions): Promise<GuideResponse>;
export async function cityGuide(q: Record<string,unknown>,{fetchImpl=fetch,enrich=enrichAttractions}: CityGuideOptions={}): Promise<GuideResponse>{
 const point=coordinate(q.lat,q.lng);if(!point||!['nearby','attractions','local'].includes((q.mode as string)))throw fail('Invalid city guide query',400);
 if((q.mode as string)==='local')return localGuide(point,fetchImpl);
 if((q.mode as string)==='nearby'){
  const primary=normalizeEventCity({...point,name:'Selected city',zone:q.zone});if(!primary)throw fail('Invalid city time zone',400);
  const country=q.country;
  if(country!==undefined&&(typeof country!=='string'||!/^[A-Z]{2}$/.test(country)))throw fail('Invalid city country',400);
  if(country&&['SG','HK','MO','MC','VA'].includes(country))return {cities:[]};
  return cached('near:'+point.lat.toFixed(2)+':'+point.lng.toFixed(2)+':'+primary.zone+':'+(country??''),async()=>{
   const area=country?'area["ISO3166-1"="'+country+'"]["admin_level"="2"]->.nation;':'';
   const boundary=country?'(area.nation)':'';
   const data=await overpass('[out:json][timeout:6];'+area+'node["place"~"^(city|town)$"]["name"]'+boundary+'(around:180000,'+point.lat+','+point.lng+');out 180;',fetchImpl);
   return {cities:normalizeNearbyTowns(data,point,primary.zone,country)};
  });
 }
 return cached('guide:'+point.lat.toFixed(3)+':'+point.lng.toFixed(3),()=>
  loadCityAttractions(point,q.city,{json,overpass,fetchImpl,enrich,fail})
 );
}
