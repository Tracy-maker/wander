import {readOsmAccommodationFacilities} from '../src/utils/accommodationFacilities.ts';
import {providerJson} from './provider-reliability.mjs';
import {coordinate,normalizeOsm,safeLink} from '../src/utils/mapData.mjs';
import {distanceKm} from '../src/utils/discovery.mjs';
import {isExploreCategory} from '../src/utils/exploreCategories.mjs';
import type {MapPoint, RankedPlace} from '../src/utils/discovery.mjs';

type Category = keyof typeof TAGS;
type OsmRow = {
 type?: string; id?: string | number; lat?: unknown; lon?: unknown;
 tags?: Partial<Record<string,string>>;
};
type OsmResponse = {elements?: (OsmRow | null)[]; remark?: unknown};
type PhotonFeature = {
 geometry?: {type?: string; coordinates?: unknown[]};
 properties?: {osm_type?: string; osm_id?: string | number; osm_key?: string; osm_value?: string;
  name?: string; housenumber?: string; street?: string; city?: string};
};
const osmTypes: Partial<Record<string,string>>={N:'node',W:'way',R:'relation'};

const RAIL=[['railway','station|halt']];
const BUS=[['amenity','bus_station'],['highway','bus_stop']];
const TRAM=[['railway','tram_stop']];
const FERRY=[['amenity','ferry_terminal']];
const TAGS={
 nature:[['leisure','park|garden|nature_reserve'],['boundary','national_park']],
 culture:[['tourism','museum|gallery']],
 landmarks:[['tourism','attraction|viewpoint'],['historic','castle|fort|palace|monument|memorial|archaeological_site'],['man_made','lighthouse']],
 beaches:[['natural','beach']],family:[['tourism','zoo|aquarium|theme_park']],
 groceries:[['shop','supermarket|convenience']],malls:[['shop','mall']],lodging:[['tourism','hotel|motel|hostel|guest_house|apartment|chalet|camp_site|caravan_site|holiday_village']],
 markets:[['amenity','marketplace']],medical:[['amenity','hospital|clinic'],['healthcare','hospital|clinic']],police:[['amenity','police']],water:[['amenity','drinking_water']],
 transit:[...RAIL,...BUS,...TRAM,...FERRY,['public_transport','station']],rail:RAIL,bus:BUS,tram:TRAM,ferry:FERRY,
 carHire:[['amenity','car_rental']],charging:[['amenity','charging_station']],
 toilets:[['amenity','toilets']],
 pharmacies:[['amenity','pharmacy']],fuel:[['amenity','fuel']],parking:[['amenity','parking']],
 laundry:[['shop','laundry']],cash:[['amenity','atm']]
};
const fallback: Partial<Record<Category,string>>={toilets:'Public toilet',parking:'Public parking',cash:'ATM',fuel:'Petrol station',pharmacies:'Pharmacy',laundry:'Laundromat',water:'Drinking water',charging:'EV charging station'};
const CATEGORY_RESULTS_LIMIT=120;
const PHOTON_RESULTS_LIMIT=50;
const restricted=['private','no','customers','permit','residents'];
const isKnownCategory=(value: unknown): value is Category=>typeof value==='string'&&isExploreCategory(value)&&Object.hasOwn(TAGS,value);
export function exploreQuery(point: MapPoint,radius: number,category: unknown){
 if(!coordinate(point?.lat,point?.lng)||!Number.isInteger(radius)||radius<1||radius>50||!isKnownCategory(category))throw Error('Invalid category search.');
 const around='(around:'+radius*1000+','+point.lat+','+point.lng+');';
 const access='["access"!~"^('+restricted.join('|')+')$"]["disused"!="yes"]["abandoned"!="yes"]';
 const named=Object.hasOwn(fallback,category)||category==='groceries'?'':'["name"]';
 return '[out:json][timeout:6][maxsize:67108864];('+TAGS[category].map(([key,values])=>'nwr["'+key+'"~"^('+values+')$"]'+access+named+around).join('')+');out center;';
}
export function normalizeExplore(input: unknown,point: MapPoint,radius: number,category: unknown){
 const data=input as OsmResponse | null | undefined;
 const elements=data?.elements;
 if(!isKnownCategory(category)||!Array.isArray(elements)||data?.remark)throw Error('Invalid category results.');
 const result=elements.flatMap(row=>{
  const tags=row?.tags;
  if(!tags||restricted.includes(tags.access??'')||tags.disused==='yes'||tags.abandoned==='yes')return [];
  const match=TAGS[category].find(([key,values])=>values.split('|').includes(tags[key]??''));
  const name=[tags.name,tags.brand,tags.operator,fallback[category]].find(v=>typeof v==='string'&&v.trim())?.trim();
  if(!match||!name)return [];
  // Leisure resorts can be day-use only; require independently mapped lodging.
  const lodgingKind=tags.tourism==='holiday_village'||tags.leisure==='resort'?'resort':tags.tourism;
  const cleanTags=category==='lodging'?{...tags,website:safeLink(tags.website)||safeLink(tags['contact:website'])||undefined,'contact:website':undefined,fee:undefined}:tags;
  return [{...row,tags:{...cleanTags,name,amenity:category==='lodging'?lodgingKind:tags[match[0]]}}];
 });
 const distanceOrder=(a: RankedPlace,b: RankedPlace)=>a.distance-b.distance||a.name.localeCompare(b.name);
 const facilitiesById=category==='lodging' ? new Map(result.map(row=>[`${row.type}/${row.id}`,readOsmAccommodationFacilities(row.tags)])) : undefined;
 const ranked=normalizeOsm({elements:result}).map(p=>{
  const accommodationFacilities=facilitiesById?.get(p.id);
  return {...p,distance:distanceKm(point,p),...(accommodationFacilities?{accommodationFacilities}:{})};
 })
  .filter(p=>p.distance<=radius).sort(distanceOrder);
 // Convenience-store density should not crowd real supermarkets out of a bounded response.
 if(category==='groceries'){
  const picked: RankedPlace[]=[];
  const fill=(kind: string)=>{
   for(const place of ranked){
    if(picked.length===CATEGORY_RESULTS_LIMIT)break;
    if(place.kind!==kind||picked.some(other=>other.id===place.id||(other.kind===kind&&other.name.toLowerCase()===place.name.toLowerCase()&&other.id.split('/')[0]!==place.id.split('/')[0]&&distanceKm({lat:place.latitude,lng:place.longitude},other)<=.035)))continue;
    picked.push(place);
   }
  };
  fill('supermarket');fill('convenience');
  return picked.sort(distanceOrder);
 }
 return ranked.slice(0,CATEGORY_RESULTS_LIMIT);
}
// Reuse the existing low-volume Photon provider when OpenStreetMap's query
// service is unavailable. Only exact OSM tag matches may become map pins.
let lastPhotonRequest=0;
async function photonExplore(point: MapPoint,radius: number,category: unknown,fetcher: typeof fetch,headers: HeadersInit){
 if(!isKnownCategory(category))return [];
 if(process.env.PHOTON_DISABLED==='true')return [];
 const now=Date.now();if(now-lastPhotonRequest<1000)return [];
 lastPhotonRequest=now;
 const params=new URLSearchParams({lat:String(point.lat),lon:String(point.lng),radius:String(radius),limit:String(PHOTON_RESULTS_LIMIT),dedupe:'0'});
 for(const [key,values] of TAGS[category])for(const value of values.split('|'))params.append('osm_tag',key+':'+value);
 const data=await providerJson<{features?: PhotonFeature[]} | null>('https://photon.komoot.io/reverse?'+params,
  {headers}, {fetchImpl:fetcher, timeoutMs:4500});
 const features=data?.features;
 if(!Array.isArray(features))return [];
 const elements=features.flatMap(f=>{
  const p=f.properties||{},g=f.geometry;
  const type=osmTypes[p.osm_type??''];
  if(g?.type!=='Point'||!Array.isArray(g.coordinates)||!type||!Number.isFinite(Number(p.osm_id)))return [];
  const [lon,lat]=g.coordinates;
  return [{type,id:p.osm_id,lat,lon,tags:{[String(p.osm_key)]:p.osm_value,name:p.name,'addr:housenumber':p.housenumber,'addr:street':p.street,'addr:city':p.city}}];
 });
 return normalizeExplore({elements},point,radius,category).map(p=>({...p,source:'OpenStreetMap · Photon search'}));
}

export async function searchExploreCategory(point: MapPoint,radius: number,category: unknown,fetcher: typeof fetch=fetch){
 const query=exploreQuery(point,radius,category);
 const headers={'User-Agent':'WanderWhiz/1.0 (low-volume travel search; https://wander-liard.vercel.app)'};
 try{
  const data=await providerJson<OsmResponse>('https://overpass.private.coffee/api/interpreter?'+new URLSearchParams({data:query}),
   {headers}, {fetchImpl:fetcher});
  return normalizeExplore(data,point,radius,category);
 }catch{}
 try{
  const places=await photonExplore(point,radius,category,fetcher,headers);
  if(places.length)return places;
 }catch{}
 throw Object.assign(Error('This map category is temporarily unavailable. Try again shortly.'),{status:503});
}
