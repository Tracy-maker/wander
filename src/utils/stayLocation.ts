import {accommodationTypes} from './accommodationTypes.ts';
import {coordinate} from './mapData.mjs';
import {distanceKm,type MapPoint} from './discovery.mjs';
import type {EventCity} from './eventCities.mjs';

export type StayLocationMode='hotel'|'address';
export type StayLocationCandidate={id:string;name?:string;address:string;point:MapPoint;kind:StayLocationMode;distanceKm:number};
const types=new Set<string>(accommodationTypes.map(([value])=>value));
const field=(v:unknown,max=120)=>typeof v==='string'?v.trim().slice(0,max):'';
const key=(v:string)=>v.normalize('NFKC').trim().toLowerCase();
const searchRadiusKm=40;
const recent=new Map<string,{expires:number;rows:StayLocationCandidate[]}>();
type Feature={geometry?:{type?:unknown;coordinates?:unknown[]};properties?:Record<string,unknown>};

/** Use only an explicitly identified lodging or a precise, provider-reported address. A city/street centroid cannot confirm a hotel. */
export function stayLocationResults(body:unknown,city:EventCity,mode:StayLocationMode):StayLocationCandidate[]{
 const features=(body as {features?:unknown}|null)?.features;
 if(!Array.isArray(features))throw Error('Place lookup returned invalid data.');
 const result:StayLocationCandidate[]=[],seen=new Set<string>();
 for(const item of features.slice(0,30) as (Feature|null)[]){
  const p=item?.properties,g=item?.geometry;
  if(!p||g?.type!=='Point'||!Array.isArray(g.coordinates)||g.coordinates.length<2||typeof g.coordinates[0]!=='number'||typeof g.coordinates[1]!=='number')continue;
  const point=coordinate(g.coordinates[1],g.coordinates[0]);
  if(!point||distanceKm(city,point)>searchRadiusKm)continue;
  const cc=field(p.countrycode,2).toUpperCase();
  if(cc!==city.country.toUpperCase())continue; // Never silently choose a same-name result from another country or an unidentified country.
  const id=field(p.osm_type,1)+':'+(typeof p.osm_id==='number'||typeof p.osm_id==='string'?String(p.osm_id):'');
  if(!/^[NWR]:[1-9][0-9]{0,19}$/.test(id)||seen.has(id))continue;
  const name=field(p.name,160),street=field(p.street),number=field(p.housenumber,30);
  const lodging=p.osm_key==='tourism'&&types.has(field(p.osm_value,40));
  // A specific house/building/POI point with an actual street number is usable as an address candidate; a neighborhood, post code or road is not.
  if(mode==='hotel'?(!lodging||!name):(!street||!number))continue;
  const components=[`${number} ${street}`.trim(),field(p.district),field(p.city),field(p.state),field(p.postcode,40),field(p.country)];
  const address=[...new Set(components.filter(Boolean))].join(', ').slice(0,320);
  const label=lodging&&name?name:undefined;
  // Duplicate features for the same lodging/site should not crowd out other branches with the same name.
  if(result.some(r=>key(r.name??'')===key(label??'')&&key(r.address)===key(address)&&distanceKm(r.point,point)<0.015))continue;
  seen.add(id);result.push({id:'stay-photon:'+id,...(label?{name:label}:{}),address,point,kind:mode,distanceKm:distanceKm(city,point)});
 }
 return result.slice(0,8);
}

/** Low-volume, explicit lookup using the existing key-free place provider. No paid route or AI request, retries, or device persistence. */
export async function searchStayLocations(query:string,city:EventCity,mode:StayLocationMode,signal:AbortSignal,fetchImpl:typeof fetch=fetch){
 const q=query.trim().slice(0,180);
 if(q.length<3||!coordinate(city.lat,city.lng)||!city.country)return [];
 if(signal.aborted)throw signal.reason;
 const cacheKey=JSON.stringify([query.trim().normalize('NFKC').toLowerCase(),city.name,city.country,city.lat,city.lng,mode]);
 const hit=fetchImpl===fetch?recent.get(cacheKey):undefined;if(hit&&hit.expires>Date.now())return hit.rows;
 const params=new URLSearchParams({q:q+' '+city.name.split(',')[0],lat:String(city.lat),lon:String(city.lng),limit:'15'});
 const response=await fetchImpl('https://photon.komoot.io/api/?'+params,{signal});
 if(!response.ok)throw Error('Accommodation location lookup unavailable.');
 const rows=stayLocationResults(await response.json(),city,mode);
 if(fetchImpl===fetch&&!signal.aborted){if(recent.size>=20)recent.delete(recent.keys().next().value!);recent.set(cacheKey,{expires:Date.now()+120_000,rows});}
 return rows;
}
