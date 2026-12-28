import {coordinate} from './mapData.mjs';
import {COUNTRY_CODES,currencyForCountry} from './tripCurrency.mjs';

const regionNames=['en','zh'].map(language=>new Intl.DisplayNames([language],{type:'region'}));
export const normalizedCityText=(value:unknown)=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');

// Build the bounded catalogue once, retaining the previous first match in
// country order. Rendering a typed city must not perform hundreds of native
// Intl lookups for each of the several country checks per keystroke.
const countryNamesByText=new Map<string,string>();
for(const code of COUNTRY_CODES){
 for(const label of [code,...regionNames.map(names=>names.of(code))]){
  const key=normalizedCityText(label);
  if(key&&!countryNamesByText.has(key))countryNamesByText.set(key,code);
 }
}
export function countryCodeForName(value:unknown){
 const name=normalizedCityText(value);
 if(['turkey','turkiye','土耳其'].includes(name))return 'TR';
 if(name==='usa'||name==='united states of america')return 'US';
 if(name==='uk'||name==='great britain')return 'GB';
 return countryNamesByText.get(name)||null;
}
export function cityQueryParts(query:string){
 const [name,...qualifiers]=query.replace(/，/g,',').split(',').map(s=>s.trim()).filter(Boolean);
 const country=qualifiers.length?countryCodeForName(qualifiers.at(-1)):null;
 const regions=country?qualifiers.slice(0,-1):qualifiers;
 return {name:name||'',country,regions};
}
export type CityProviderRow={id?:number;name:string;admin1?:string;admin2?:string;admin3?:string;admin4?:string;country?:string;country_code?:string;latitude:number;longitude:number;timezone?:string};
const optionalText=(v:unknown)=>typeof v==='string'&&v.trim()&&v.length<=180?v.trim():undefined;
function validZone(zone:unknown){
 const value=optionalText(zone);
 if(!value)return undefined;
 try{new Intl.DateTimeFormat('en',{timeZone:value});return value;}catch{return undefined;}
}
// Do not infer national boundaries or time zones from an unrelated city's label.
export function normalizePublicCityRows(payload:unknown):CityProviderRow[]{
 if(!payload||typeof payload!=='object')throw Error('Invalid city lookup data.');
 const body=payload as {results?:unknown;error?:unknown};
 if(body.error===true||body.results!==undefined&&!Array.isArray(body.results))throw Error('Invalid city lookup data.');
 if(!Array.isArray(body.results))return [];
 return body.results.flatMap(value=>{
  if(!value||typeof value!=='object')return [];
  const row=value as Record<string,unknown>,point=coordinate(row.latitude,row.longitude),name=optionalText(row.name);
  if(!point||!name)return [];
  const country_code=typeof row.country_code==='string'&&/^[A-Z]{2}$/.test(row.country_code)?row.country_code:countryCodeForName(row.country)??undefined;
  return [{name,latitude:point.lat,longitude:point.lng,admin1:optionalText(row.admin1),admin2:optionalText(row.admin2),admin3:optionalText(row.admin3),admin4:optionalText(row.admin4),country:optionalText(row.country),country_code,timezone:validZone(row.timezone),id:typeof row.id==='number'&&Number.isSafeInteger(row.id)&&row.id>0?row.id:undefined}];
 }).slice(0,8);
}
export function matchingCityRows(rows:readonly CityProviderRow[],country:string|null,regions:readonly string[]){
 return rows.filter(row=>(!country||row.country_code===country)&&regions.every(region=>
  [row.admin1,row.admin2,row.admin3,row.admin4].some(value=>normalizedCityText(value)===normalizedCityText(region))));
}

// Canonical metadata for verified provider cities. Existing persisted journeys
// remain independent; this is a lookup result, not a global active-trip store.
export function publicCityIdentity(row:CityProviderRow){
 const country=row.country_code||null;
 return {id:row.id?'geonames:'+row.id:[country||'unknown',row.latitude,row.longitude].join(':'),name:row.name,
  lat:row.latitude,lng:row.longitude,country,region:row.admin1??null,zone:row.timezone??null,
  currency:country?currencyForCountry(country):null};
}

type Entry={controller:AbortController;pending:Promise<CityProviderRow[]>;readers:number};
type Cache={active:Map<string,Entry>;settled:Map<string,{until:number;rows:CityProviderRow[]}>};
const caches=new WeakMap<typeof fetch,Cache>();
const ttl=5*60_000;
const maxCache=50,maxActive=24;
export async function lookupPublicCityRows(name:string,country:string|null,signal?:AbortSignal,fetchImpl:typeof fetch=fetch,language='en'){
 signal?.throwIfAborted();
 const term=name.trim();
 if(!term||term.length>100)return [];
 const p=new URLSearchParams({name:term,count:'8',language,format:'json'});
 if(country)p.set('countryCode',country);
 const url='https://geocoding-api.open-meteo.com/v1/search?'+p;
 // Query state is temporary, memory-only, and never shared with private trip storage.
 const key=JSON.stringify([term.normalize('NFC').toLowerCase(),country,language]);
 const cache=caches.get(fetchImpl)??{active:new Map(),settled:new Map()};
 caches.set(fetchImpl,cache);
 const cached=cache.settled.get(key);
 if(cached&&cached.until>Date.now())return cached.rows;
 if(cached)cache.settled.delete(key);
 let entry=cache.active.get(key);
 if(!entry){
  if(cache.active.size>=maxActive)throw Error('City lookup is busy. Please try again.');
  const controller=new AbortController(),deadline=setTimeout(()=>controller.abort('timeout'),8_000);
  const current:Entry={controller,readers:0,pending:Promise.resolve().then(async()=>{
   controller.signal.throwIfAborted();
   const response=await fetchImpl(url,{signal:controller.signal});
   if(!response.ok)throw Error('City lookup unavailable.');
   const rows=normalizePublicCityRows(await response.json());
   controller.signal.throwIfAborted();
   // Never treat an empty/error response as long-lived evidence of no city.
   if(rows.length){
    if(cache.settled.size>=maxCache)cache.settled.delete(cache.settled.keys().next().value!);
    cache.settled.set(key,{until:Date.now()+ttl,rows});
   }
   return rows;
  })};
  cache.active.set(key,current);entry=current;
  const forget=()=>{clearTimeout(deadline);if(cache.active.get(key)===current)cache.active.delete(key);};
  void current.pending.then(forget,forget);
 }
 const current=entry;
 current.readers++;
 let onAbort:(()=>void)|undefined;
 try{
  const cancelled=signal?new Promise<never>((_,reject)=>{
   onAbort=()=>reject(signal.reason);
   signal.addEventListener('abort',onAbort,{once:true});
  }):undefined;
  const rows=await (cancelled?Promise.race([current.pending,cancelled]):current.pending);
  signal?.throwIfAborted();
  return rows;
 }finally{
  if(onAbort)signal?.removeEventListener('abort',onAbort);
  if(--current.readers===0&&cache.active.get(key)===current){
   cache.active.delete(key);current.controller.abort();
  }
 }
}

// Do not let a starter-catalog match suppress a real same-name candidate.
// Preserve verified provider metadata when local and remote represent the same
// place; both country and a small coordinate tolerance prevent name-only merges.
export function mergeCityChoices<T extends {lat:number;lng:number}>(remote:readonly T[],local:readonly T[],label:(row:T)=>string,country:(row:T)=>string|undefined,query:string){
 // An exact known local name warrants a same-name search, never unrelated
 // fuzzy results. This also prevents provider response mixups from becoming
 // another city's selection. Unknown names can still use provider suggestions.
 const term=normalizedCityText(query),exact=local.some(row=>normalizedCityText(label(row).split(',')[0])===term);
 const eligible=exact?remote.filter(row=>normalizedCityText(label(row).split(',')[0])===term):remote;
 const same=(a:T,b:T)=>normalizedCityText(label(a).split(',')[0])===normalizedCityText(label(b).split(',')[0])&&
  (!country(a)||!country(b)||country(a)===country(b))&&Math.abs(a.lat-b.lat)<.04&&
  Math.min(Math.abs(a.lng-b.lng),360-Math.abs(a.lng-b.lng))<.04;
 return [...eligible,...local.filter(row=>!eligible.some(other=>same(other,row)))].slice(0,8);
}

// Country metadata for the built-in catalog only. Explicit geocoder country codes
// take precedence, particularly for territories that use somebody else's time zone.
const catalogZoneCountry:Record<string,string>={
 'Europe/Tallinn':'EE',
 'Europe/Zurich':'CH',
 'Asia/Thimphu':'BT','Asia/Dili':'TL','Asia/Makassar':'ID',
 'Asia/Tokyo':'JP','Europe/Berlin':'DE','Europe/Rome':'IT','Europe/London':'GB','Europe/Paris':'FR','Europe/Moscow':'RU','Europe/Madrid':'ES',
 'Asia/Hong_Kong':'HK','Asia/Taipei':'TW','Asia/Bangkok':'TH','America/Mexico_City':'MX','Asia/Shanghai':'CN','Asia/Seoul':'KR','Asia/Singapore':'SG','Asia/Kuala_Lumpur':'MY','Pacific/Auckland':'NZ','Pacific/Chatham':'NZ',
 'Asia/Kolkata':'IN','Asia/Calcutta':'IN','Asia/Dubai':'AE','Africa/Cairo':'EG','Africa/Johannesburg':'ZA','Africa/Nairobi':'KE','Africa/Lagos':'NG','America/Sao_Paulo':'BR',
 'America/Toronto':'CA','America/Vancouver':'CA','America/New_York':'US','America/Chicago':'US','America/Los_Angeles':'US','Pacific/Honolulu':'US',
};
export const starterCatalogueCountryForZone=(zone:string)=>zone.startsWith('Australia/')?'AU':catalogZoneCountry[zone]||'';
