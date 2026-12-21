import {accommodationTypes} from './accommodationTypes.ts';
import {coordinate} from './mapData.mjs';
import {distanceKm,type MapPoint} from './discovery.mjs';
import type {EventCity} from './eventCities.mjs';
import {countryCodeForName} from './eventCities.mjs';
import {COUNTRY_CODES} from './tripCurrency.mjs';

export type StayLocationMode='hotel'|'address';
export type StaySearchScope=Pick<EventCity,'name'|'country'|'lat'|'lng'>;
/** Search scope is a bias and filter, never a confirmed hotel coordinate. */
export function validatedStaySearchScope(input:unknown):StaySearchScope|null{
 const row=input as Partial<StaySearchScope>|null;
 if(!row||typeof row.name!=='string'||!/^\p{L}/u.test(row.name.trim())||row.name.length>100||/^(?:choose a city|current location|selected location|nearby(?: places)?|(?:selected )?map area|coordinates|unknown|other)$/i.test(row.name.trim())||typeof row.country!=='string'||!COUNTRY_CODES.includes(row.country)||typeof row.lat!=='number'||typeof row.lng!=='number')return null;
 const point=coordinate(row.lat,row.lng),parts=row.name.split(',').map(piece=>piece.trim());
 const namedCountry=parts.length>1?countryCodeForName(parts.at(-1)):null;
 return point&&(!namedCountry||namedCountry===row.country)?{name:row.name.trim(),country:row.country,...point}:null;
}
export function staySearchScopeLabel(scope:StaySearchScope){
 const parts=scope.name.split(',').map(piece=>piece.trim());
 const country=countryCodeForName(parts.at(-1));
 return country===scope.country?scope.name:scope.name+', '+new Intl.DisplayNames(['en'],{type:'region'}).of(scope.country);
}
export type StayLocationCandidate={id:string;name?:string;address:string;point:MapPoint;kind:StayLocationMode;distanceKm:number};
const types=new Set<string>(accommodationTypes.map(([value])=>value));
const field=(v:unknown,max=120)=>typeof v==='string'?v.trim().slice(0,max):'';
const key=(v:string)=>v.normalize('NFKC').trim().toLowerCase();
export const staySearchRadiusKm=40;
const recent=new Map<string,{expires:number;rows:StayLocationCandidate[]}>();
type Feature={geometry?:{type?:unknown;coordinates?:unknown[]};properties?:Record<string,unknown>};

/** Use only an explicitly identified lodging or a precise, provider-reported address. A city/street centroid cannot confirm a hotel. */
export function stayLocationResults(body:unknown,city:StaySearchScope,mode:StayLocationMode):StayLocationCandidate[]{
 const features=(body as {features?:unknown}|null)?.features;
 if(!Array.isArray(features))throw Error('Place lookup returned invalid data.');
 const result:StayLocationCandidate[]=[],seen=new Set<string>();
 for(const item of features.slice(0,30) as (Feature|null)[]){
  const p=item?.properties,g=item?.geometry;
  if(!p||g?.type!=='Point'||!Array.isArray(g.coordinates)||g.coordinates.length<2||typeof g.coordinates[0]!=='number'||typeof g.coordinates[1]!=='number')continue;
  const point=coordinate(g.coordinates[1],g.coordinates[0]);
  if(!point||distanceKm(city,point)>staySearchRadiusKm)continue;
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
export async function searchStayLocations(query:string,city:StaySearchScope,mode:StayLocationMode,signal:AbortSignal,fetchImpl:typeof fetch=fetch){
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
