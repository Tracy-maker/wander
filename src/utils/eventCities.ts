import type {Holiday} from './holidays/types.ts';
import type {VerifiedSchedule} from './eventHours.ts';
import {WORLD_CITIES} from './worldTime.mjs';
import {validCity} from './cityPreferences.mjs';
import {distanceKm} from './discovery.mjs';
import {countryCodeForName,cityQueryParts,lookupPublicCityRows,matchingCityRows,mergeCityChoices,starterCatalogueCountryForZone} from './globalCityLookup.ts';
export {countryCodeForName} from './globalCityLookup.ts';
import {coordinate} from './mapData.mjs';
import type {ClockCity} from './cityPreferences.mjs';
export type EventCity = ClockCity & {country: string; holidaySubdivision?: string; providerId?:string; region?:string};
export interface EventListing {
 id: string; title: string; start: string; end?: string; category?: string; cost?: string;
 venue?: string; address?: string; localStartTime?:string; localEndTime?:string; price?: string; latitude?: number; longitude?: number;
 url?: string; venueWebsite?: string; publisherWebsite?: string; caution?: string; listedDates?: string[]; verifiedSchedule?:VerifiedSchedule; scheduleUnverified?: true; source?: string;
}
export interface EventFeed {events: EventListing[]; holidays?:Holiday[];holidayEstimates?:Holiday[];total?:number;sourceCounts?:Record<string,number>; partial?: boolean; stale?: boolean; staleSources?: string[]; truncated?: boolean; limitedScope?: boolean; sources?: string[]; retrievedAt?: string; coverage?: 'single-source'; quotaLimited?: boolean; timedOut?:boolean; sourceThrottled?:boolean; sourceUnavailable?:boolean}
export interface GuidePlace {
 id: string; name: string; address?: string; kind?: string; admission?: string; source?: string; latitude?: number; longitude?: number;
 website?: string | null; officialWebsite?: string; guideUrl?: string; description?: string; summary?: string; recentViews?: number | null;
 hours?: string; cuisine?: string | (string | {name: string})[]; wikidata?: string; commonsFile?: string | null; landmark?: boolean; dissolved?: boolean; guideListing?: boolean; rating?: number | null; curated?: boolean;
 guidePhoto?: {url?: string; source?: string; author?: string; license?: string; licenseUrl?: string | null};
}
type NearbyPoint = {lat: number; lng: number};
const extraCityRows: [string,string,number,number][]=[
 ['Taipei','Asia/Taipei',25.033,121.5654],['Taichung','Asia/Taipei',24.1477,120.6736],['Kaohsiung','Asia/Taipei',22.6273,120.3014],
 ['Geneva','Europe/Zurich',46.2044,6.1432],
 ['Bordeaux','Europe/Paris',44.8378,-0.5792],['Roubaix','Europe/Paris',50.6927,3.1746],['Orléans','Europe/Paris',47.9029,1.9093],['Châtellerault','Europe/Paris',46.817,0.546],
 ['Rennes','Europe/Paris',48.1147,-1.6794],['Pacé','Europe/Paris',48.148,-1.774],['Lanester','Europe/Paris',47.7649,-3.3426],
 ['Tallinn','Europe/Tallinn',59.4370,24.7536],['Tartu','Europe/Tallinn',58.3780,26.7290],
 ['Thimphu','Asia/Thimphu',27.4728,89.6393],
 ['Kupang','Asia/Makassar',-10.1772,123.6070],['Dili','Asia/Dili',-8.5569,125.5603],
 ['Yokohama','Asia/Tokyo',35.4437,139.6380],['Kamakura','Asia/Tokyo',35.3192,139.5467],['Osaka','Asia/Tokyo',34.6937,135.5023],['Kyoto','Asia/Tokyo',35.0116,135.7681],['Nara','Asia/Tokyo',34.6851,135.8048],['Kobe','Asia/Tokyo',34.6901,135.1956],['Nagoya','Asia/Tokyo',35.1815,136.9066],['Fukuoka','Asia/Tokyo',33.5904,130.4017],['Sapporo','Asia/Tokyo',43.0618,141.3545],
 ['Geelong','Australia/Melbourne',-38.1499,144.3617],['Bendigo','Australia/Melbourne',-36.757,144.279],['Torquay','Australia/Melbourne',-38.333,144.322],['Daylesford','Australia/Melbourne',-37.341,144.142],['Mornington','Australia/Melbourne',-38.217,145.038],['Healesville','Australia/Melbourne',-37.654,145.514],['Castlemaine','Australia/Melbourne',-37.065,144.218],['Ballarat','Australia/Melbourne',-37.5622,143.8503],['Wollongong','Australia/Sydney',-34.4278,150.8931],['Newcastle','Australia/Sydney',-32.9283,151.7817],['Brisbane','Australia/Brisbane',-27.4698,153.0251],['Gold Coast','Australia/Brisbane',-28.0167,153.4000],['Perth','Australia/Perth',-31.9523,115.8613],['Fremantle','Australia/Perth',-32.0569,115.7439],['Adelaide','Australia/Adelaide',-34.9285,138.6007],['Hobart','Australia/Hobart',-42.8821,147.3272],['Darwin','Australia/Darwin',-12.4634,130.8456],['Canberra','Australia/Sydney',-35.2809,149.1300],
 ['Berlin','Europe/Berlin',52.5200,13.4050],['Potsdam','Europe/Berlin',52.3906,13.0645],['Munich','Europe/Berlin',48.1351,11.5820],['Hamburg','Europe/Berlin',53.5511,9.9937],['Rome','Europe/Rome',41.9028,12.4964],['Tivoli','Europe/Rome',41.9609,12.7988],['Florence','Europe/Rome',43.7696,11.2558],['Milan','Europe/Rome',45.4642,9.1900],['Monza','Europe/Rome',45.5845,9.2744],['Venice','Europe/Rome',45.4408,12.3155],['Oxford','Europe/London',51.752, -1.2577],['Windsor','Europe/London',51.4816,-.6130],['Versailles','Europe/Paris',48.8049,2.1204],['Jersey City','America/New_York',40.7178,-74.0431],['Boston','America/New_York',42.3601,-71.0589],['Washington DC','America/New_York',38.9072,-77.0369],['San Francisco','America/Los_Angeles',37.7749,-122.4194],['Oakland','America/Los_Angeles',37.8044,-122.2712],['Long Beach','America/Los_Angeles',33.7701,-118.1937],['Chicago','America/Chicago',41.8781,-87.6298],['Evanston','America/Chicago',42.0451,-87.6877],['Seattle','America/Los_Angeles',47.6062,-122.3321],['Bellevue','America/Los_Angeles',47.6101,-122.2015],['Toronto','America/Toronto',43.6532,-79.3832],['Vancouver','America/Vancouver',49.2827,-123.1207],['Shenzhen','Asia/Shanghai',22.5431,114.0579],['Guangzhou','Asia/Shanghai',23.1291,113.2644],['Hangzhou','Asia/Shanghai',30.2741,120.1551],['Suzhou','Asia/Shanghai',31.2989,120.5853],['Beijing','Asia/Shanghai',39.9042,116.4074],['Tianjin','Asia/Shanghai',39.3434,117.3616],['Dalian','Asia/Shanghai',38.914,121.6147],['Seoul','Asia/Seoul',37.5665,126.978],['Incheon','Asia/Seoul',37.4563,126.7052],['Busan','Asia/Seoul',35.1028,129.0403],['Wellington','Pacific/Auckland',-41.2866,174.7756],
 ['Christchurch','Pacific/Auckland',-43.5333,172.6333],['Dunedin','Pacific/Auckland',-45.8742,170.5036],['Queenstown','Pacific/Auckland',-45.0302,168.6627],['Hamilton','Pacific/Auckland',-37.7833,175.2833],['Tauranga','Pacific/Auckland',-37.6861,176.1667],['Rotorua','Pacific/Auckland',-38.1387,176.2452],['Nelson','Pacific/Auckland',-41.2708,173.2840],['Napier','Pacific/Auckland',-39.4926,176.9123],['Invercargill','Pacific/Auckland',-46.4000,168.3500],['Whangarei','Pacific/Auckland',-35.7317,174.3239],['Gisborne','Pacific/Auckland',-38.6533,178.0042],['Palmerston North','Pacific/Auckland',-40.3564,175.6111],['New Plymouth','Pacific/Auckland',-39.0667,174.0833],
 ['Mumbai','Asia/Kolkata',19.076,72.8777],['Bengaluru','Asia/Kolkata',12.9716,77.5946],['Panaji','Asia/Kolkata',15.4909,73.8278],['Kolkata','Asia/Kolkata',22.5726,88.3639],['Chennai','Asia/Kolkata',13.0827,80.2707],
 ['Hong Kong','Asia/Hong_Kong',22.3193,114.1694],['Johannesburg','Africa/Johannesburg',-26.2041,28.0473],['Nairobi','Africa/Nairobi',-1.2921,36.8219],['Lagos','Africa/Lagos',6.5244,3.3792],
 ['Stellenbosch','Africa/Johannesburg',-33.9321,18.8602],['Paarl','Africa/Johannesburg',-33.7342,18.9621],
 ['Pretoria','Africa/Johannesburg',-25.7479,28.2293],['Newark','America/New_York',40.7357,-74.1724],
 ['Toluca','America/Mexico_City',19.2826,-99.6557],['Nonthaburi','Asia/Bangkok',13.8591,100.5217],
 ['Madrid','Europe/Madrid',40.4168,-3.7038],['Moscow','Europe/Moscow',55.7558,37.6176],['Saint Petersburg','Europe/Moscow',59.9343,30.3351]
];
const extra=extraCityRows.map(([name,zone,lat,lng])=>({name,zone,lat,lng,...(name==='Kupang'?{country:'ID'}:name==='Dili'?{country:'TL'}:name==='Geneva'?{country:'CH'}:zone==='Asia/Taipei'?{country:'TW'}:{})}));
export const EVENT_CITIES=[...WORLD_CITIES,...extra];
export const EVENT_STORAGE='wanderwhiz.event.destination.v1';
export const countryForZone=starterCatalogueCountryForZone;

export function cityNearPoint(point: NearbyPoint){const found=[...EVENT_CITIES].sort((a,b)=>distanceKm(point,a)-distanceKm(point,b))[0];return found&&distanceKm(point,found)<=40?found:null;}
export function nearbyCities(city: (ClockCity & {country?: string}) | null){if(!city)return [];const country=city.country||countryForZone(city.zone);return EVENT_CITIES.filter(c=>c.name!==city.name&&distanceKm(city,c)>8&&distanceKm(city,c)<=180&&(country?countryForZone(c.zone)===country:c.zone===city.zone)).sort((a,b)=>distanceKm(city,a)-distanceKm(city,b)).map(normalizeEventCity).filter((c): c is EventCity => c !== null);}
export function nearbyCity(city: (ClockCity & {country?: string}) | null){return nearbyCities(city)[0]||null;}
export function initialEventCity(zone: string){return EVENT_CITIES.find(c=>c.zone===zone)||null;}
function distinctCityLabel(label:string){
 const seen=new Set<string>();
 return label.split(',').map(part=>part.trim()).filter(part=>{
  const key=part.normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
  if(!key||seen.has(key))return false;
  seen.add(key);return true;
 }).join(', ');
}
export function normalizeEventCity(city: unknown): EventCity | null {const c=validCity(city);if(!c)return null;const fields: {country?: unknown;holidaySubdivision?:unknown;providerId?:unknown;region?:unknown} = city && typeof city==='object' ? city : {};const country=fields.country;const name=distinctCityLabel(c.name);if(!name)return null;const explicitCountry=typeof country==='string'&&/^[A-Z]{2}$/.test(country)?country:'';
 // The island crosses a national/timezone boundary. Correct only Indonesian
 // Timor entries; never infer the country of an ambiguous island from Asia/Dili.
 const indonesianTimor=explicitCountry==='ID'&&/^(?:Timor|West Timor|Timor Barat|Kupang|Kota Kupang)(?:,|$)/iu.test(name);
 const zone=indonesianTimor&&c.zone==='Asia/Dili'?'Asia/Makassar':c.zone;
 const subdivision=fields.holidaySubdivision;
 const holidaySubdivision=explicitCountry&&typeof subdivision==='string'&&subdivision.startsWith(explicitCountry+'-')&&/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(subdivision)?subdivision:undefined;
 const providerId=typeof fields.providerId==='string'&&/^geonames:[1-9]\d{0,15}$/.test(fields.providerId)?fields.providerId:undefined;
 const region=typeof fields.region==='string'&&fields.region.trim()&&fields.region.length<=100?fields.region.trim():undefined;
 return {...c,name,zone,country:explicitCountry||countryForZone(zone),...(holidaySubdivision?{holidaySubdivision}:{}),...(providerId?{providerId}:{}),...(region?{region}:{})};}
export async function searchEventCities(query: string,signal: AbortSignal | undefined,fetchImpl: typeof fetch=fetch): Promise<EventCity[]> {
 const typed=query.trim();
 const raw=typed.replace(/^香港(?=,|$)/u,'Hong Kong').replace(/^Nukualofa(?=,|$)/i,"Nuku'alofa").replace(/^Bangalore(?=,|$)/i,'Bengaluru')
  .replace(/^(?:Pusan|부산(?:광역시)?|釜山)(?=,|$)/iu,'Busan')
  .replace(/^塔林(?=,|$)/u,"Tallinn").replace(/^塔尔图(?=,|$)/u,"Tartu")
  .replace(/^(?:古邦)(?=,|$)/u,'Kupang').replace(/^帝力(?=,|$)/u,'Dili')
  .replace(/^(?:廷布|ཐིམ་ཕུག)(?=,|$)/u,'Thimphu')
  .replace(/^(?:Moskva|Москва|莫斯科)(?=,|$)/iu,'Moscow')
  .replace(/^(?:St[.]? Petersburg|Санкт-Петербург|Санкт‑Петербург|圣彼得堡|聖彼得堡)(?=,|$)/iu,'Saint Petersburg');
 const key=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const q=key(raw);if(!q)return [];
 const timorQuery=q.replace(/[–—]/g,'-').replace(/\s*,\s*/g,',');
 const timorChoices=timorQuery==='timor'?['Kupang','Dili']:
  /^(?:west timor|timor barat|timor,indonesia|timor,east nusa tenggara,indonesia)$/.test(timorQuery)?['Kupang']:
  /^(?:east timor|timor[- ]leste|timor,timor[- ]leste)$/.test(timorQuery)?['Dili']:[];
 if(timorChoices.length)return timorChoices.flatMap(name=>{
  const c=normalizeEventCity(EVENT_CITIES.find(city=>city.name===name));
  return c?[{...c,name:name==='Kupang'?'Kupang, West Timor, Indonesia':'Dili, Timor-Leste'}]:[];
 });
 const country=countryCodeForName(raw),parts=cityQueryParts(raw);
 const local=EVENT_CITIES.filter(c=>country?countryForZone(c.zone)===country:
  !parts.regions.length&&(!parts.country||countryForZone(c.zone)===parts.country)&&
  (parts.country?key(c.name)===key(parts.name):key(c.name).includes(q)))
  .map(normalizeEventCity).filter((c):c is EventCity=>c!==null);
 // Country-only searches may retain the built-in choice list; a city search
 // must check the provider rather than silently hiding same-name destinations.
 if(country&&local.length)return local;
 let name=parts.name,countryCode=country||parts.country;
 if(country){
  const r=await fetchImpl('https://restcountries.com/v3.1/alpha/'+country+'?fields=capital',{signal});
  if(!r.ok)throw Error('Country lookup unavailable');
  const d=await r.json();name=(Array.isArray(d)?d[0]:d)?.capital?.[0];if(!name)return [];
 }
 try{
  const [rows,subdivisions]=await Promise.all([
   lookupPublicCityRows(name,countryCode,signal,fetchImpl),
   import('./holidays/holidaySubdivision.ts').catch(()=>undefined),
  ]);
  const remote=matchingCityRows(rows,countryCode,country?[]:parts.regions).filter(r=>!!r.country_code).map(r=>normalizeEventCity({name:[r.name,r.admin1,r.country].filter(Boolean).join(', '),lat:r.latitude,lng:r.longitude,zone:r.timezone,country:r.country_code,providerId:r.id?'geonames:'+r.id:undefined,region:r.admin1,holidaySubdivision:subdivisions?.holidaySubdivisionForAdmin1(r.country_code,r.admin1)})).filter((c):c is EventCity=>c!==null);
  return mergeCityChoices(remote,local,c=>c.name,c=>c.country,name);
 }catch(error){signal?.throwIfAborted();if(local.length)return local;throw error;}

}
export function localDate(zone: string,now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
export function addDays(date: string,days: number){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export const eventSearchUrl=(city: EventCity,from: string,to: string)=>'https://www.google.com/search?q='+encodeURIComponent(city.name+' events '+from+' to '+to);
// Public, non-personal listing data only. All callers use this bounded short
// cache. Each subscriber can cancel without cancelling another subscriber.
type CachedEventFeed={key:string;scope:string;from:string;to:string;feed:EventFeed;at:number};
type EventFlight={controller:AbortController;waiters:number;promise:Promise<EventFeed>};
const listingCache=new Map<string,CachedEventFeed>(),listingFlights=new Map<string,EventFlight>();
const eventFreshMs=300_000;
function completeFeed(feed:EventFeed){return !feed.partial&&!feed.stale&&!feed.truncated&&!feed.quotaLimited&&!feed.sourceThrottled&&!(feed.coverage==='single-source'&&!feed.events.length);}
function cloneFeed(feed:EventFeed):EventFeed{return structuredClone(feed);}
function sliceFeed(feed:EventFeed,from:string,to:string):EventFeed{
 // Keep original published dates, not artificial shortened event durations.
 const events=feed.events.filter(row=>row.start<=to&&(row.end||row.start)>=from&&(!row.listedDates?.length||row.listedDates.some(date=>date>=from&&date<=to)));
 const sourceCounts:Record<string,number>={};
 for(const row of events)if(row.source)sourceCounts[row.source]=(sourceCounts[row.source]||0)+1;
 return {...feed,events,total:events.length,sourceCounts,
  ...(Array.isArray(feed.holidays)?{holidays:feed.holidays.filter(row=>row.day>=from&&row.day<=to)}:{}),
  ...(Array.isArray(feed.holidayEstimates)?{holidayEstimates:feed.holidayEstimates.filter(row=>row.day>=from&&row.day<=to)}:{})};
}
function subscribeListing(flight:EventFlight,key:string,signal:AbortSignal):Promise<EventFeed>{
 flight.waiters++;
 return new Promise((resolve,reject)=>{
  let finished=false;
  const done=()=>{if(finished)return false;finished=true;signal.removeEventListener('abort',cancel);flight.waiters--;return true;};
  const cancel=()=>{
   if(!done())return;
   reject(signal.reason);
   if(!flight.waiters&&listingFlights.get(key)===flight){listingFlights.delete(key);flight.controller.abort();}
  };
  signal.addEventListener('abort',cancel,{once:true});
  if(signal.aborted){cancel();return;}
  flight.promise.then(feed=>{if(done())resolve(cloneFeed(feed));},error=>{if(done())reject(error);});
 });
}
export async function fetchEvents(city: EventCity,from: string,to: string,signal: AbortSignal,refresh=false): Promise<EventFeed> {
 signal.throwIfAborted();
 const params=new URLSearchParams({city:city.name,lat:String(city.lat),lng:String(city.lng),zone:city.zone,country:city.country||countryForZone(city.zone),from,to});
 if(city.holidaySubdivision){params.set('holidaySubdivision',city.holidaySubdivision);params.set('eventSubdivision',city.holidaySubdivision);}
 const scope=JSON.stringify([localDate(city.zone),city.name,city.country||countryForZone(city.zone),city.zone,city.lat,city.lng,city.holidaySubdivision??null]),key=JSON.stringify([scope,from,to]);
 const now=Date.now();
 for(const [id,entry] of listingCache)if(now-entry.at>=eventFreshMs||now<entry.at)listingCache.delete(id);
 const pending=listingFlights.get(key);
 if(pending)return subscribeListing(pending,key,signal);
 if(!refresh){
  const cached=listingCache.get(key);if(cached)return cloneFeed(cached.feed);
  // Only complete, untruncated, sufficiently scoped results can answer a
  // contained calendar range. Never infer a day from degraded evidence.
  for(const entry of listingCache.values())if(entry.scope===scope&&entry.from<=from&&entry.to>=to&&!entry.feed.limitedScope&&entry.feed.coverage!=='single-source'){
   return cloneFeed(sliceFeed(entry.feed,from,to));
  }
 }
 if(refresh)for(const [id,entry] of listingCache)if(entry.scope===scope&&entry.from<=to&&entry.to>=from)listingCache.delete(id);
 if(listingFlights.size>=32)throw Error('Event listings could not be loaded. Try again.');
 if(refresh)params.set('refresh','1');
 const controller=new AbortController();
 const flight:EventFlight={controller,waiters:0,promise:Promise.resolve().then(async()=>{
  const response=await fetch('/api/events?'+params,{signal:controller.signal});
  if(!response.ok){
   const body=await response.json().catch(()=>null);
   const failure=response.status===504||response.status===503&&body?.message==='Event sources timed out.'?'timeout':response.status===429?(body?.message==='Event sources are temporarily rate limited.'?'source-throttled':'throttled'):'unavailable';
   throw Object.assign(Error('Event listings could not be loaded. Try again.'),{eventFailure:failure});
  }
  const feed=await response.json() as EventFeed;
  if(!Array.isArray(feed?.events))throw Error('Invalid event data.');
  controller.signal.throwIfAborted();
  if(completeFeed(feed)&&listingFlights.get(key)===flight){
   while(listingCache.size>=64)listingCache.delete(listingCache.keys().next().value!);
   listingCache.set(key,{key,scope,from,to,feed:cloneFeed(feed),at:Date.now()});
  }
  return feed;
 }).finally(()=>{if(listingFlights.get(key)===flight)listingFlights.delete(key);})};
 listingFlights.set(key,flight);
 return subscribeListing(flight,key,signal);
}

// Only surface verified same-country destinations. The near endpoint uses an
// explicit national boundary; a timezone inferred from a raw place is not proof.
const omitNearby=new Set(['SG','HK','MO','MC','VA']);
export function nearbyGuideAllowed(city:EventCity|null){
 const country=city&&(city.country||countryForZone(city.zone));
 return Boolean(country&&!omitNearby.has(country));
}
const nearbyName=(name:string)=>name.split(',')[0].trim().normalize('NFKC').toLowerCase();
export function mergeNearbyCities(city:EventCity|null,remote:unknown[]=[]){
 if(!city||!nearbyGuideAllowed(city))return [];
 const country=city.country||countryForZone(city.zone),known=nearbyCities(city);
 const seen=new Set([nearbyName(city.name),...known.map(c=>nearbyName(c.name))]);
 const other=remote.flatMap(value=>{
  if(!value||typeof value!=='object'||!('country' in value)||value.country!==country)return [];
  const c=normalizeEventCity(value);
  if(!c||distanceKm(city,c)<=8||distanceKm(city,c)>180||seen.has(nearbyName(c.name)))return [];
  seen.add(nearbyName(c.name));
  return [c];
 }).sort((a,b)=>distanceKm(city,a)-distanceKm(city,b));
 return [...known,...other].slice(0,16);
}
export async function fetchNearbyCities(city:EventCity,signal:AbortSignal):Promise<unknown[]>{
 if(!nearbyGuideAllowed(city))return [];
 const p=new URLSearchParams({mode:'nearby',lat:String(city.lat),lng:String(city.lng),zone:city.zone,country:city.country||countryForZone(city.zone)});
 const r=await fetch('/api/city-guide?'+p,{signal});
 if(!r.ok)throw Error('City suggestions unavailable');
 const data=await r.json();
 return Array.isArray(data.cities)?data.cities:[];
}
export async function fetchCityAttractions(city: EventCity,signal: AbortSignal): Promise<GuidePlace[]> {const p=new URLSearchParams({mode:'attractions',lat:String(city.lat),lng:String(city.lng),city:city.name});const r=await fetch('/api/city-guide?'+p,{signal});if(!r.ok)throw Error('Attractions unavailable');const data=await r.json();if(!Array.isArray(data.places))throw Error('Invalid attraction data');return data.places;}

export async function fetchLocalEventCity(position: {latitude: number; longitude: number} | null | undefined,signal?: AbortSignal,fetchImpl=fetch){
 const point=coordinate(position?.latitude,position?.longitude);if(!point)return null;
 const params=new URLSearchParams({mode:'local',lat:point.lat.toFixed(2),lng:point.lng.toFixed(2)});
 const res=await fetchImpl('/api/city-guide?'+params,{signal});if(!res.ok)throw Error('City lookup unavailable.');
 return normalizeEventCity((await res.json()).city);
}
