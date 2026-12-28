import {australiaReviewedBatch,australiaReviewedName} from './australia-reviewed.mts';
import {southTyrolEvents,southTyrolEventsName} from './south-tyrol.mts';
import {quebecTourismProvider} from './quebec-tourism.mts';
import {reviewedVisitScheduleProvider} from './reviewed-visit-schedules.mts';
import type {VerifiedSchedule} from '../../src/utils/eventHours.ts';
import {verifiedSchedule} from '../../src/utils/eventHours.ts';
import {taiwanCultureBatch,taiwanCultureName} from './taiwan-culture.mts';
import {municipalEventBatch,municipalEventSourceName} from './municipal-snapshots.mts';
import {franceTourismBatch,franceTourismName} from './france-tourism.mts';
import {localAgendaBatch,reviewedLocalAgendaName} from './reviewed-local-agendas.mts';
import {createTicketmasterAdmission} from './ticketmaster-admission.mts';
import {providerJson} from '../provider-reliability.mjs';
import {routeEventProviders} from './regions.mts';
import type {ProviderId} from './regions.mts';
import {brisbaneCouncilEvents,brisbaneCouncilName,isBrisbaneEventRange} from './brisbane.mts';
import {isJakartaSnapshotRange,jakartaSnapshot,jakartaSnapshotName} from './jakarta.mts';
import {isThimphuSnapshotRange,thimphuSnapshot,thimphuSnapshotName} from './thimphu.mts';
import {isKupangSnapshotRange,kupangSnapshot,kupangSnapshotName} from './kupang.mts';
import {isEstoniaOpenRange,estoniaOpenEvents,estoniaOpenName} from './estonia-open.mts';
import {createCatalogueCache} from '../catalogue-cache.mts';
import {coordinate,safeLink} from '../../src/utils/mapData.mjs';
import {distanceKm} from '../../src/utils/discovery.mjs';
import {addDays} from '../../src/utils/eventCities.mjs';
import {eventImageUrl} from '../../src/utils/eventArt.mjs';
import type {MapPoint} from '../../src/utils/discovery.mjs';

type Query = Record<string,unknown>;
const fail=(message:string,status=400)=>Object.assign(Error(message),{status});
export type EventRange = {point: MapPoint; city: string; country: string; zone: string; from: string; to: string; admin?:string};
export type FoundEvent = {
 id: string; title: string; start: string; end: string; venue: string; category: string;
 cost: 'free' | 'paid' | 'unknown'; price: string; listedDates?: string[]; verifiedSchedule?:VerifiedSchedule; scheduleUnverified?: true; url: string; source: string; image: string | null; imageCredit: string; caution: string;
 localStartTime?:string; localEndTime?:string; address?: string; latitude?: number; longitude?: number; venueWebsite?: string | null; publisherWebsite?: string; venuePhoto?: ReturnType<typeof liveMusicVenuePhoto>;
};
export type EventBatch = {events: FoundEvent[]; partial: boolean; truncated?: boolean; limitedScope?: boolean};
export type EventsResult = EventBatch & {total: number; truncated: boolean; sources: string[]; sourceCounts: Record<string,number>; retrievedAt: string; stale?: boolean; staleSources?: string[]; coverage?: 'single-source'; quotaLimited?: boolean; timedOut?: boolean; sourceThrottled?: boolean; sourceUnavailable?: boolean};
type EventVenue = {name?: string; address?: string; city?: string; country?: string; latitude?: unknown; longitude?: unknown; lat?: unknown; lng?: unknown; website?: string};
type JoinoRow = {id?: unknown; start_date?: unknown; end_date?: unknown; joino_url_en?: unknown; official_url?: unknown; source_url?: unknown; title?: string; translations?: {en?: {title?: string; location_name?: string}}; event_dates?: unknown[]; caution?: unknown; has_source_link?: unknown; schedule_certainty?: string; location_name?: string; address?: string; latitude?: unknown; longitude?: unknown; category?: string; is_free?: boolean; price?: unknown; image_url?: unknown; image_source_type?: string; source_platform?: string};
type FairyRow = {venue?: EventVenue; startDate?: unknown; endDate?: unknown; url?: unknown; displayName?: string; startingPrice?: {amount?: unknown; currency?: string}; image?: {url?: string} | string; imageUrl?: string};
type TicketmasterRow = {id?: unknown; name?: string; url?: unknown; _embedded?: {venues?: {name?:string;city?:{name?:string};location?:{latitude?:unknown;longitude?:unknown};country?:{countryCode?:string}}[]}; dates?: {start?: {localDate?: unknown;localTime?: unknown;dateTime?:unknown;dateTBD?:boolean;dateTBA?:boolean;timeTBA?:boolean;noSpecificTime?:boolean};end?:{localDate?:unknown;localTime?:unknown;dateTime?:unknown}; status?: {code?: string}}; priceRanges?: {min?: number; currency?: string}[]; classifications?: {segment?: {name?: string};genre?:{name?:string};subGenre?:{name?:string}}[]; images?: {url?: string; width?: number; fallback?: boolean}[]};
type HeadlinerRow = {id?: unknown; title?: string; starts_on?: unknown; ends_on?: unknown; url?: unknown; venue?: EventVenue; status?: string; price_text?: unknown; types?: string[]; genre?: string; image?: {url?: unknown; credit?: string}};
type MusicRow = {id?: unknown; name?: string; status?: string; date?: unknown; venue?: EventVenue; short_url?: unknown; ticketing_url?: unknown; prices?: {amount?: unknown}[]; information_tags?: unknown[]; image_url?: unknown};

const dateOk=(s: unknown): s is string=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function validateEvents(q: Query): EventRange {const point=coordinate(q.lat,q.lng),city=typeof q.city==='string'?q.city.trim():'',country=q.country||'',zone=q.zone||'UTC';if(!point||!city||city.length>180||!dateOk(q.from)||!dateOk(q.to)||q.from>q.to||q.to>addDays(q.from,90)||typeof country!=='string'||!/^([A-Z]{2})?$/.test(country))throw fail('Invalid event search.');try{if(typeof zone!=='string')throw Error();new Intl.DateTimeFormat('en',{timeZone:zone}).format();}catch{throw fail('Invalid city time zone.');}const admin=typeof q.eventSubdivision==='string'&&/^[A-Z]{2}-[A-Z0-9]{1,4}$/.test(q.eventSubdivision)&&q.eventSubdivision.startsWith(country+'-')?q.eventSubdivision:undefined;return {point,city,country,zone,from:q.from,to:q.to,...(admin?{admin}:{})};}
const short=(s: unknown)=>typeof s==='string'?s.slice(0,240):'';
const eventDay=(s: unknown,zone: string)=>{
 if(dateOk(s))return s;
 if(typeof s!=='string')return '';
 const parts=/^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,9})?)?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(s);
 if(!parts||!dateOk(parts[1])||parts[5]==='-00:00'||/^[+-]14:(?!00$)/.test(parts[5]))return '';
 const d=new Date(s);
 return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(d):'';
};
const eventWithdrawn=(row:object)=>{
 const e=row as Record<string,unknown>;
 return [e.status,e.event_status,e.eventStatus].some(value=>typeof value==='string'&&
  /^(?:event)?(?:cancelled|canceled|postponed|rescheduled|tentative|withdrawn)$/i.test(value.trim().replace(/^https?:\/\/schema\.org\//i,'')));
};
export function normalizeJoino(input: unknown,range: EventRange): FoundEvent[] {
 const data=input as {events?: (JoinoRow|null)[]} | null | undefined;
 if(!Array.isArray(data?.events))throw Error('Invalid Joino response');
 // A local civil date stays local. Only explicit offsets may convert instants;
 // a missing offset, malformed date or reversed span must not be guessed.
 const sourceDay=(input:unknown)=>eventDay(input,range.zone);
 return data.events.flatMap(e=>{
  if(!e||typeof e!=='object'||eventWithdrawn(e)||!['string','number'].includes(typeof e.id)||!String(e.id).trim())return [];
  const start=sourceDay(e.start_date),end=e.end_date==null||e.end_date===''?start:sourceDay(e.end_date);
  const url=safeLink(e.joino_url_en)||safeLink(e.official_url)||safeLink(e.source_url);
  const title=short(e.translations?.en?.title||e.title).trim();
  if(!title||!url||!start||!end||end<start||end<range.from||start>range.to)return [];
  const listedDates=Array.isArray(e.event_dates)?[...new Set(e.event_dates.slice(0,366).map(sourceDay).filter(d=>d&&d>=start&&d<=end))].sort():[];
  if(listedDates.length&&!listedDates.some(d=>d>=range.from&&d<=range.to))return [];
  const address=short(e.address).trim(),venue=short(e.translations?.en?.location_name||e.location_name||address).trim();
  const point=coordinate(e.latitude,e.longitude);
  if(point&&distanceKm(range.point,point)>15)return [];
  const scheduleUnverified=!venue||!listedDates.length&&(start!==end||e.schedule_certainty==='listed_dates'||
   Array.isArray(e.event_dates)&&e.event_dates.length>0);
  const caution=scheduleUnverified?'Exact dates or a venue could not be verified. Check the original listing.':
   e.caution||!e.has_source_link||end!==start?'Check exact opening times with the organiser.':'';
  return [{id:'joino:'+e.id,title,start,end,venue,address,category:short(e.category),cost:e.is_free===true?'free':e.is_free===false?'paid':'unknown',
   price:short(e.price),url,source:'joino',...(listedDates.length?{listedDates}:{}),
   ...(scheduleUnverified?{scheduleUnverified:true as const}:{}),...(point?{latitude:point.lat,longitude:point.lng}:{}),
   image:eventImageUrl(e.image_url),imageCredit:short(e.image_source_type||e.source_platform||'joino'),caution}];
 });
}
export function normalizeTicketFairy(input: unknown,range: EventRange): FoundEvent[] {
 const data=input as {data?: {events?: (FairyRow|null)[]}} | null | undefined;
 const events=data?.data?.events;
 if(!Array.isArray(events))throw Error('Invalid Ticket Fairy response');
 const city=range.city.split(',')[0].toLowerCase().trim();
 return events.flatMap(e=>{
  if(!e||typeof e!=='object'||eventWithdrawn(e))return [];
  const v=e.venue||{},p=coordinate(v.latitude,v.longitude),cityMatch=String(v.city||'').toLowerCase().trim()===city;
  if(range.country&&typeof v.country==='string'&&v.country&&v.country.trim().toUpperCase()!==range.country)return [];
  // Name-only matches can refer to another country (or an unknown country).
  // A geocoded venue still has to pass the distance check and any country evidence.
  if(p?distanceKm(range.point,p)>30:!cityMatch||!range.country||typeof v.country!=='string'||v.country.trim().toUpperCase()!==range.country)return [];
  const start=eventDay(e.startDate,range.zone),rawEnd=e.endDate==null||e.endDate===''?start:eventDay(e.endDate,range.zone),url=safeLink(e.url);
  // Ticket Fairy has returned one-night shows with an end year one year later.
  // Do not paint unsupported daily occurrences from abnormally long ranges.
  const end=rawEnd>start&&start&&rawEnd>addDays(start,31)?start:rawEnd;
  if(!start||!end||end<start||end<range.from||start>range.to||!url||!short(e.displayName).trim())return [];
  // Listings can span weeks of ticket sales or non-daily sessions. Without
  // independent session dates, show the published start, not every gap day.
  const unknownSessions=end>addDays(start,1);
  if(unknownSessions&&start<range.from)return [];
  const raw=e.startingPrice?.amount,amount=raw!==undefined&&raw!==null&&String(raw).trim()!==''?Number(raw):NaN;
  return [{id:'tf:'+url,title:short(e.displayName),start,end,venue:short(v.name||v.city),address:short(v.address),
   ...(p?{latitude:p.lat,longitude:p.lng}:{}),venueWebsite:safeLink(v.website),category:'Event',
   cost:Number.isFinite(amount)?amount>0?'paid':amount===0?'free':'unknown':'unknown',price:amount>0?short(String(raw)+' '+(e.startingPrice?.currency||'')):'',
   ...(unknownSessions?{listedDates:[start]}:{}),url,source:'Ticket Fairy',image:eventImageUrl((typeof e.image==='object'?e.image?.url:undefined)||e.imageUrl||e.image),imageCredit:'Ticket Fairy',caution:unknownSessions?'Only the listed start date is shown. Check other sessions with the organiser.':'Confirm admission and exact times with the organiser.'}];
 });
}
const eventJson=<T,>(url:string)=>providerJson<T>(url,{}, {timeoutMs:7000,retryGet:true,retryNetwork:true});
export function eventProviderCapped(value:unknown,requested:number,total?:unknown){
 const n=Number(total);
 return Array.isArray(value)&&(value.length>=requested||Number.isFinite(n)&&n>value.length);
}
async function ticketFairy(r:EventRange):Promise<EventBatch>{
 const size=50,p=new URLSearchParams({search:r.city.split(',')[0],section_type:'upcoming',from:r.from,to:r.to,timezone:r.zone,sort:'start_date',order:'asc',size:String(size)});
 if(r.country)p.set('country',r.country);
 type FairyPagination={total?:number;totalCount?:number;totalPages?:number;nextCursor?:unknown};
 const payload=await eventJson<{data?:{events?:unknown[];pagination?:FairyPagination};pagination?:FairyPagination}>('https://www.ticketfairy.com/api/v1/events/listing?'+p);
 const pagination=payload?.data?.pagination??payload?.pagination;
 // The current v1 contract exposes totalCount and nextCursor. Retain the
 // legacy total field, but never request another page or increase the cap.
 const hasNext=typeof pagination?.nextCursor==='string'&&pagination.nextCursor.trim().length>0;
 const morePages=typeof pagination?.totalPages==="number"&&Number.isSafeInteger(pagination.totalPages)&&pagination.totalPages>1;
 return {events:normalizeTicketFairy(payload,r),partial:false,truncated:hasNext||morePages||eventProviderCapped(payload?.data?.events,size,pagination?.totalCount??pagination?.total??payload?.pagination?.total)};
}
async function joino(r:EventRange):Promise<EventBatch>{
 const limit=30,p=new URLSearchParams({lat:String(r.point.lat),lng:String(r.point.lng),radius_km:'15',date_from:r.from,date_to:r.to,limit:String(limit)});
 const payload=await eventJson<{events?:unknown[]}>('https://joino.me/api/events/nearby?'+p);
 return {events:normalizeJoino(payload,r),partial:false,truncated:eventProviderCapped(payload?.events,limit)};
}
const comeAloneSource='Come Alone / Meet & Mint';
type ComeAloneCity={slug:string;country:string;zone:string;name:string;lat:number;lng:number;price:RegExp;aliases?:readonly string[];organiserRoutes?:Readonly<Record<string,readonly string[]>>};
const comeAloneCities:readonly ComeAloneCity[]=[
 {slug:'singapore',country:'SG',zone:'Asia/Singapore',name:'Singapore',lat:1.3521,lng:103.8198,price:/^(?:from\s+)?(?:S\$|SGD\s*|\$)\s*[1-9]/i},
 {slug:'kuala-lumpur',country:'MY',zone:'Asia/Kuala_Lumpur',name:'Kuala Lumpur',lat:3.139,lng:101.6869,price:/^(?:from\s+)?(?:RM|MYR)\s*[1-9]/i},
 {slug:'seoul',country:'KR',zone:'Asia/Seoul',name:'Seoul',lat:37.5665,lng:126.978,price:/^(?:from\s+)?(?:₩|KRW)\s*[1-9]/i},
 // Deliberately narrow pilot: reviewed organisers only, not city-wide coverage.
 {slug:'cape-town',country:'ZA',zone:'Africa/Johannesburg',name:'Cape Town',aliases:['Kaapstad','iKapa'],lat:-33.9249,lng:18.4241,price:/^(?:from\s+)?(?:R|ZAR)\s*[1-9]/i,
  organiserRoutes:{'almacafe.co.za':['/alma-event/'],'thegalileo.co.za':['/movie/'],'norvalfoundation.org':['/event/']}},
 {slug:'cairo',country:'EG',zone:'Africa/Cairo',name:'Cairo',aliases:['Al Qahirah','El Qahira','القاهرة'],lat:30.0444,lng:31.2357,price:/^(?:from\s+)?(?:EGP|E£)\s*[1-9]/i,
  organiserRoutes:{'cairoopera.org':['/en/calendar/']}},
 {slug:'lagos',country:'NG',zone:'Africa/Lagos',name:'Lagos',aliases:['Lagos City','Eko','Èkó'],lat:6.5244,lng:3.3792,price:/^(?:from\s+)?(?:₦|NGN)\s*[1-9]/i,
  organiserRoutes:{'dmwhq.com':['/event-details/']}},
 {slug:'nairobi',country:'KE',zone:'Africa/Nairobi',name:'Nairobi',aliases:['Nairobi City'],lat:-1.2921,lng:36.8219,price:/^(?:from\s+)?(?:KES|KSh)\s*[1-9]/i,
  organiserRoutes:{'ticketsasa.com':['/events/']}},
];
type ComeAloneRow={id?:unknown;title?:unknown;start?:unknown;timezone?:unknown;city_slug?:unknown;country_code?:unknown;category?:unknown;venue?:unknown;is_free?:unknown;price?:unknown;source_url?:unknown};
type ComeAloneFeed={meta?:{slug?:unknown;country_code?:unknown;timezone?:unknown;generated_at?:unknown};events?:unknown[];stale?:boolean};
const comeAloneCache=createCatalogueCache<ComeAloneFeed>();
const localCityKey=(name:string)=>name.split(',')[0].normalize('NFKD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toLowerCase();
const comeAloneCity=(r:EventRange)=>comeAloneCities.find(c=>r.country===c.country&&r.zone===c.zone&&
 [c.name,...(c.aliases??[])].some(name=>localCityKey(r.city)===localCityKey(name))&&distanceKm(r.point,c)<=45);
function approvedComeAloneLink(value:string,city:ComeAloneCity){
 if(!city.organiserRoutes)return true;
 const url=new URL(value),hostname=url.hostname.replace(/^www\./,'');
 if(url.port||url.username||url.password||!Object.hasOwn(city.organiserRoutes,hostname))return false;
 return city.organiserRoutes[hostname].some(prefix=>url.pathname.startsWith(prefix)&&url.pathname.length>prefix.length);
}
function validComeAloneFeed(input:unknown,city:ComeAloneCity,now:number):ComeAloneFeed {
 const feed=input as ComeAloneFeed|null;
 const meta=feed?.meta;
 const generated=typeof meta?.generated_at==='string'?Date.parse(meta.generated_at):NaN;
 if(meta?.slug!==city.slug||meta.country_code!==city.country||meta.timezone!==city.zone||
    !Number.isFinite(generated)||generated>now+3600000||now-generated>3*86400000||
    !Array.isArray(feed?.events)||feed.events.length>500)throw fail('Local listings feed is unavailable.',503);
 return feed;
}
export function normalizeComeAloneEvents(input:unknown,r:EventRange,now=Date.now()):FoundEvent[]{
 const city=comeAloneCity(r);
 if(!city)return [];
 const feed=validComeAloneFeed(input,city,now);
 const today=eventDay(new Date(now).toISOString(),city.zone);
 return feed.events!.flatMap((entry)=>{
  if(!entry||typeof entry!=='object')return [];
  const row=entry as ComeAloneRow;
  const title=short(row.title).trim(),venue=short(row.venue).trim(),id=short(row.id).trim();
  const url=safeLink(row.source_url);
  if(eventWithdrawn(row)||row.city_slug!==city.slug||row.country_code!==city.country||row.timezone!==city.zone||!id||!title||!venue||
    !url||!url.startsWith('https://')||!approvedComeAloneLink(url,city)||typeof row.start!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(row.start))return [];
  const start=eventDay(row.start,city.zone);
  if(!dateOk(row.start.slice(0,10))||!start||start<today||start<r.from||start>r.to)return [];
  const price=short(row.price).trim(),paid=!city.organiserRoutes&&row.is_free===false&&city.price.test(price);
  const free=!city.organiserRoutes&&row.is_free===true;
  // The feed may estimate end times. Import only the advertised start day, and
  // let the organiser confirm times, any repeat dates and ticket availability.
  return [{id:'comealone:'+id,title,start,end:start,venue,category:short(row.category)||'Event',
   cost:free?'free':paid?'paid':'unknown',price:paid?price:'',url,source:comeAloneSource,
   image:null,imageCredit:'',caution:'Check times, other dates and ticket availability with the organiser.'}];
 });
}
async function comeAloneEvents(r:EventRange,city:ComeAloneCity):Promise<EventBatch>{
 // Keyless per-city snapshots, used in the documented non-commercial tier
 // with visible attribution and direct links to each organiser.
 const feed=await comeAloneCache.get(city.slug,{
  freshMs:30*60_000,staleMs:2*60*60_000,fallback:value=>({...value,stale:true}),
 },async()=>{
  try{return validComeAloneFeed(await eventJson('https://comealone.app/feed/v1/city/'+city.slug+'.json'),city,Date.now());}
  catch{throw fail('Local listings feed is unavailable.',503);}
 });
 return {events:normalizeComeAloneEvents(feed,r),partial:feed.stale===true,limitedScope:Boolean(city.organiserRoutes)};
}
export function eventProviderUtcBounds(from:string,to:string){
 // Provider filters use UTC, but the selected month belongs to the venue's local
 // calendar. Pad both UTC edges to avoid excluding opening/closing-day events;
 // the existing exact localDate filter below still enforces the chosen dates.
 const lo=from==='0001-01-01'?from:addDays(from,-1),hi=to==='9999-12-31'?to:addDays(to,1);
 return {startDateTime:lo+'T00:00:00Z',endDateTime:hi+'T23:59:59Z'};
}
// Discovery v2 takes a geohash; latlong is deprecated. Precision seven keeps
// the query centre within a single small cell without extra provider calls.
function discoveryGeoPoint({lat,lng}:MapPoint){
 const alphabet='0123456789bcdefghjkmnpqrstuvwxyz',bounds=[[-180,180],[-90,90]],values=[lng,lat];
 let hash='',bits=0,n=0;
 for(let i=0;i<35;i++){
  const axis=i%2,range=bounds[axis],mid=(range[0]+range[1])/2,upper=values[axis]>=mid;
  range[upper?0:1]=mid;n=n*2+Number(upper);
  if(++bits===5){hash+=alphabet[n];bits=0;n=0;}
 }
 return hash;
}
// Ticketmaster's documented country codes are a query-capability boundary,
// not proof of inventory in a country or city. Do not spend quota elsewhere.
const ticketmasterCountries=new Set('US AD AI AR AU AT AZ BS BH BB BE BM BR BG CA CL CN CO CR HR CY CZ DK DO EC EE FO FI FR GE DE GH GI GB GR HK HU IS IN IE IL IT JM JP KR LV LB LT LU MY MT MX MC ME MA NL AN NZ ND NO PE PL PT RO RU LC SA RS SG SK SI ZA ES SE CH TW TH TT TR UA AE UY VE'.split(' '));
export function ticketmasterCountrySupported(country:string){return ticketmasterCountries.has(country);}
const tmTime=(value:unknown)=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)?value.slice(0,5):undefined;
export function normalizeTicketmasterEvent(e:TicketmasterRow, r:EventRange):FoundEvent[]{
 if(!e||typeof e!=='object'||typeof e.id!=='string'||!e.id.trim())return [];
 const title=short(e.name).trim(),url=safeLink(e.url),v=e._embedded?.venues?.[0],begin=e.dates?.start,finish=e.dates?.end;
 const start=begin?.localDate;
 if(!title||!url||!dateOk(start)||begin?.dateTBA||begin?.dateTBD||['cancelled','canceled','postponed','rescheduled'].includes((e.dates?.status?.code||'').toLowerCase()))return [];
 if(begin?.dateTime!==undefined&&eventDay(begin.dateTime,r.zone)!==start)return [];
 const country=v?.country?.countryCode?.toUpperCase(),place=coordinate(v?.location?.latitude,v?.location?.longitude);
 const cityMatch=short(v?.city?.name).trim().normalize('NFKC').toLowerCase()===r.city.split(',')[0].trim().normalize('NFKC').toLowerCase();
 const venue=short(v?.name).trim();
 if(!r.country||country!==r.country||!venue|| (place?distanceKm(r.point,place)>30.25:!cityMatch))return [];
 const endDay=finish?.localDate===undefined?start:finish.localDate;
 if(!dateOk(endDay)||endDay<start||finish?.dateTime!==undefined&&eventDay(finish.dateTime,r.zone)!==endDay)return [];
 const localStartTime=begin?.timeTBA||begin?.noSpecificTime?undefined:tmTime(begin?.localTime),localEndTime=tmTime(finish?.localTime);
 // A genuine overnight session may occupy two civil dates. Longer or ambiguous
 // ranges do not create invented recurring sessions on every intervening day.
 const overnight=endDay===addDays(start,1)&&!!localStartTime&&!!localEndTime;
 const end=overnight?endDay:start;
 if(end<r.from||start>r.to)return [];
 const price=Array.isArray(e.priceRanges)?e.priceRanges[0]:undefined;
 const currency=/^[A-Z]{3}$/.test(price?.currency??'')?price!.currency:'';
 const min=typeof price?.min==='number'&&Number.isFinite(price.min)&&price.min>=0&&currency?price.min:null;
 const classifications=Array.isArray(e.classifications)?e.classifications[0]:undefined;
 const category=[classifications?.segment?.name,classifications?.genre?.name,classifications?.subGenre?.name].find(name=>typeof name==='string'&&name.trim()&&!/^(undefined|other|miscellaneous)$/i.test(name))||'Event';
 const images=Array.isArray(e.images)?e.images:[];
 return [{id:'tm:'+e.id,title,start,end,venue,...(place?{latitude:place.lat,longitude:place.lng}:{}),
   ...(localStartTime?{localStartTime}:{}),...(localEndTime&&end===endDay?{localEndTime}:{}),category:short(category),
   cost:min===null?'unknown':min>0?'paid':'free',price:min!==null&&min>0?String(min)+' '+currency:'',
   url,source:'Ticketmaster',image:eventImageUrl(images.filter(i=>i&&!i.fallback&&i.url).sort((a,b)=>Math.abs((a.width||0)-640)-Math.abs((b.width||0)-640))[0]?.url),
   imageCredit:'Ticketmaster',caution:'Confirm ticket availability, exact schedule and final price.'}];
}
async function ticketmaster(r:EventRange,key:string):Promise<EventBatch>{
 const radius=30,limit=100,p=new URLSearchParams({apikey:key,geoPoint:discoveryGeoPoint(r.point),radius:String(radius),unit:'km',size:String(limit),sort:'date,asc',...eventProviderUtcBounds(r.from,r.to)});
 if(r.country)p.set('countryCode',r.country);
 // One page and no retries: request more rows within the existing call budget.
 const d=await providerJson<{_embedded?:{events?:TicketmasterRow[]};page?:{totalElements?:number;totalPages?:number};_links?:{next?:unknown}}>(
  'https://app.ticketmaster.com/discovery/v2/events.json?'+p,{}, {timeoutMs:7000,retryGet:false,retryNetwork:false,quotaRemainingHeader:'Rate-Limit-Available'});
 // An absent embedded array is only a valid empty page when the provider
 // explicitly reports zero listings. Reject error-shaped or changed schemas.
 const rawRows=d?._embedded?.events;
 const rows=rawRows===undefined&&d?.page?.totalElements===0?[]:rawRows;
 if(!Array.isArray(rows))throw Error('Invalid Ticketmaster event page');
 const truncated=Boolean(d?._links?.next)||Number(d?.page?.totalPages)>1||
  (Number.isFinite(d?.page?.totalElements)?d.page!.totalElements!>rows.length:rows.length>=limit);
 const events=rows.slice(0,limit).flatMap(e=>normalizeTicketmasterEvent(e,r));
 return {events,partial:false,...(truncated?{truncated:true}:{})};
}
export function normalizeHeadliner(input: unknown,range: EventRange): FoundEvent[] {
 const data=input as {events?: HeadlinerRow[]} | null | undefined;
 const events=data?.events;
 if(!Array.isArray(events))throw Error('Invalid Headliner response');
 return events.flatMap(e=>{if(!e||typeof e!=='object')return [];const start=e.starts_on,end=e.ends_on||start,url=safeLink(e.url),v=e.venue||{},p=coordinate(v.lat,v.lng);
 if(!e.id||!e.title||!url||!dateOk(start)||!dateOk(end)||end<start||start<range.from||start>range.to||!p||distanceKm(range.point,p)>30||e.status!=='scheduled')return [];
 const price=short(e.price_text),free=/^(free|free entry|free admission)$/i.test(price.trim()),paid=!free&&/\d/.test(price)&&/[$£€¥]|\bAUD\b/i.test(price);
 return [{id:'headliner:'+e.id,title:short(e.title),start,end,venue:short([v.name,v.address].filter(Boolean).join(' · ')),address:short(v.address),latitude:p.lat,longitude:p.lng,venueWebsite:safeLink(v.website),category:short(e.types?.[0]||e.genre||'Event'),cost:free?'free':paid?'paid':'unknown',price,...(end>start?{listedDates:[start]}:{}),url,source:'Headliner',image:eventImageUrl(e.image?.url),imageCredit:short(e.image?.credit||'Headliner'),caution:'Check exact opening days, ticket availability and times with the organiser.'}];
 });
}
async function headliner(r: EventRange): Promise<EventBatch> {
 const limit=200,p=new URLSearchParams({from:r.from,to:r.to,limit:String(limit)});
 const data=await eventJson<{events?:unknown[];total?:number;next?:unknown;pagination?:{total?:number;totalCount?:number;nextCursor?:unknown}}>('https://headliner.guide/api/feeds/v1/headliner-melbourne/events.json?'+p);
 // A full or expressly paginated response is bounded, not proof of complete
 // coverage. Do not add another live call or cache it as a complete snapshot.
 const truncated=eventProviderCapped(data?.events,limit,data?.pagination?.totalCount??data?.pagination?.total??data?.total)||
  (typeof data?.next==='string'&&Boolean(data.next.trim()))||
  (typeof data?.pagination?.nextCursor==='string'&&Boolean(data.pagination.nextCursor.trim()));
 return {events:normalizeHeadliner(data,r),partial:false,truncated};
}

// Curated Commons photographs, matched by venue name and geographic proximity.
const melbourneVenuePhotos=[
  {
    "names": [
      "tote hotel",
      "the tote hotel",
      "the tote"
    ],
    "url": "https://upload.wikimedia.org/wikipedia/commons/7/78/The_Tote%2C_Collingwood.jpg",
    "source": "https://commons.wikimedia.org/wiki/File:The_Tote,_Collingwood.jpg",
    "author": "Cnwb",
    "license": "Public domain",
    "licenseUrl": "",
    "point": {
      "lat": -37.7994,
      "lng": 144.987
    }
  },
  {
    "names": [
      "corner hotel"
    ],
    "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4f/Corner_Hotel_Richmond_1a.jpg/960px-Corner_Hotel_Richmond_1a.jpg",
    "source": "https://commons.wikimedia.org/wiki/File:Corner_Hotel_Richmond_1a.jpg",
    "author": "Commander Keane",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "point": {
      "lat": -37.8249,
      "lng": 144.9924
    }
  },
  {
    "names": [
      "curtin house rooftop (rooftop bar)",
      "the toff in town"
    ],
    "url": "https://upload.wikimedia.org/wikipedia/commons/2/23/Curtin_House.jpg",
    "source": "https://commons.wikimedia.org/wiki/File:Curtin_House.jpg",
    "author": "Over-tired",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "point": {
      "lat": -37.812,
      "lng": 144.965
    }
  },
  {
    "names": [
      "the forum",
      "forum melbourne",
      "forum theatre"
    ],
    "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/eb/Forum_Theatre_Melbourne_Victoria_Australia.jpg/960px-Forum_Theatre_Melbourne_Victoria_Australia.jpg",
    "source": "https://commons.wikimedia.org/wiki/File:Forum_Theatre_Melbourne_Victoria_Australia.jpg",
    "author": "WANG.PC",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "point": {
      "lat": -37.8164,
      "lng": 144.969
    }
  }
];
export function liveMusicVenuePhoto(name: unknown,point: MapPoint | null | undefined){if(!point)return null;const match=melbourneVenuePhotos.find(p=>p.names.includes(String(name||'').trim().toLowerCase())&&distanceKm(p.point,point)<0.5);if(!match)return null;const {url,source,author,license,licenseUrl}=match;return {url,source,author,license,licenseUrl};}
export function normalizeLiveMusic(data: unknown,range: EventRange): FoundEvent[] {
 if(!Array.isArray(data))throw Error('Invalid Live Music Locator response');
 return (data as MusicRow[]).flatMap(e=>{if(!e||typeof e!=='object')return [];const v=e.venue||{},p=coordinate(v.latitude,v.longitude),start=e.date,url=safeLink(e.short_url)||safeLink(e.ticketing_url);
 if(!e.id||!e.name||!url||e.status!=='confirmed'||!dateOk(start)||start<range.from||start>range.to||!p||distanceKm(range.point,p)>30)return [];
 const prices=(Array.isArray(e.prices)?e.prices:[]).map(p=>String(p?.amount??'').trim()).filter(s=>/^\$?\d+(?:\.\d{1,2})?$/.test(s)).map(s=>Number(s.replace('$','')));
 const min=prices.length?Math.min(...prices):null,freeTag=(Array.isArray(e.information_tags)?e.information_tags:[]).some(t=>/^(free|free entry|free admission)$/i.test(String(t).trim()));
 const cost=min!==null?(min===0?'free':'paid'):(freeTag?'free':'unknown');
 return [{id:'lml:'+e.id,title:short(e.name),start,end:start,venue:short([v.name,v.address].filter(Boolean).join(' · ')),address:short(v.address),latitude:p.lat,longitude:p.lng,venueWebsite:safeLink(v.website),category:'Live music',cost,price:cost==='paid'&&min!==null?'AUD '+min.toFixed(2):'',url,source:'Live Music Locator',image:eventImageUrl(e.image_url)||'',imageCredit:'Live Music Locator',venuePhoto:liveMusicVenuePhoto(v.name,p),caution:'Confirm times, admission and availability with the organiser.'}];
 });
}
async function liveMusic(r: EventRange): Promise<EventBatch> {
 // Public API allows at most seven days per unauthenticated request.
 const requests: Promise<unknown>[]=[];for(let from=r.from;from<=r.to;from=addDays(from,7)){const to=addDays(from,6)<r.to?addDays(from,6):r.to;const p=new URLSearchParams({location:'melbourne',date_from:from,date_to:to});requests.push(eventJson('https://api.lml.live/gigs/query?'+p));}
 const results=await Promise.allSettled(requests);const good=results.filter((x): x is PromiseFulfilledResult<unknown>=>x.status==='fulfilled');if(!good.length)throw Error('Live Music Locator unavailable');
 const normalized=good.map(x=>{try{return normalizeLiveMusic(x.value,r);}catch{return null;}}).filter((x): x is FoundEvent[]=>x!==null);
 if(!normalized.length)throw Error('Live Music Locator returned invalid listings');
 return {events:normalized.flat(),partial:normalized.length!==requests.length};
}
// Retain listings throughout the requested date range, not only the earliest day.
export function collectEvents(rows: FoundEvent[],limit=1200){
 const seen=new Set<string>(),places=new Map<string,{venue:string;point:MapPoint|null}[]>();
 const order=(a: FoundEvent,b: FoundEvent)=>a.start.localeCompare(b.start)||a.title.localeCompare(b.title)||a.id.localeCompare(b.id);
 const keyText=(value: unknown)=>String(value||'').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
 function canonicalLink(value:unknown){
  const link=safeLink(value);
  if(!link)return null;
  const url=new URL(link);
  url.hash='';
  for(const key of [...url.searchParams.keys()]){
   if(/^(?:utm_.+|gclid|fbclid|msclkid)$/i.test(key))url.searchParams.delete(key);
  }
  url.searchParams.sort();return url.href;
 }
 const unique=rows.filter(e=>{
  // Some providers append the full street address to the same venue name.
  const title=keyText(e.title),venue=keyText(e.venue?.split(' · ')[0]||e.address),url=canonicalLink(e.url);
  const verified=verifiedSchedule(e.verifiedSchedule);
  const hours=verified?[verified.kind,verified.from,verified.to,verified.zone,
   verified.hours.map(h=>[...h.days].sort().join(',')+':'+h.opens+'-'+h.closes).sort(),
   Object.entries(verified.exceptions).sort(([a],[b])=>a.localeCompare(b))]:null;
  const schedule=JSON.stringify([e.start,e.end||e.start,[...new Set(e.listedDates??[])].sort(),e.scheduleUnverified===true,hours]);
  const idKey=JSON.stringify([e.id,schedule]),point=coordinate(e.latitude,e.longitude);
  const placeKeys=[...(venue?[JSON.stringify(['venue',title,schedule,venue])]:[]),
   ...(url?[JSON.stringify(['link',title,schedule,url])]:[])];
  // A matching label or shared calendar URL cannot override conflicting map pins.
  // With no precise coordinates the previous conservative text match remains.
  if(seen.has(idKey)||placeKeys.some(key=>places.get(key)?.some(other=>
   (!venue||!other.venue||venue===other.venue)&&(!point||!other.point||distanceKm(point,other.point)<=.5))))return false;
  seen.add(idKey);
  for(const key of placeKeys){
   const bucket=places.get(key);
   if(bucket)bucket.push({venue,point});else places.set(key,[{venue,point}]);
  }
  return true;
 }).sort(order);
 const total=unique.length;
 if(total<=limit)return {events:unique,total,truncated:false};
 // An unusually large response is bounded, with every available start date represented.
 const dates=new Map<string, FoundEvent[]>();for(const e of unique){if(!dates.has(e.start))dates.set(e.start,[]);dates.get(e.start)!.push(e);}
 const buckets=[...dates.values()],selected: FoundEvent[]=[];
 for(let i=0;selected.length<limit;i++){for(const bucket of buckets){if(bucket[i])selected.push(bucket[i]);if(selected.length===limit)break;}}
 return {events:selected.sort(order),total,truncated:true};
}

// Register providers here. The public API never takes an upstream URL or key.
type SourceJob=()=>Promise<FoundEvent[]|EventBatch>;
type SourceDefinition={name:string;plan:(range:EventRange,env:NodeJS.ProcessEnv,now:Date)=>SourceJob|null};
const melbourneOnly=(range:EventRange)=>range.country==='AU'&&distanceKm(range.point,{lat:-37.8136,lng:144.9631})<=30;
const registry:Record<ProviderId,SourceDefinition>={
 'ticket-fairy':{name:'Ticket Fairy',plan:range=>()=>ticketFairy(range)},
 headliner:{name:'Headliner',plan:range=>melbourneOnly(range)?()=>headliner(range):null},
 'live-music-locator':{name:'Live Music Locator',plan:range=>melbourneOnly(range)?()=>liveMusic(range):null},
 joino:{name:'joino',plan:range=>range.country==='JP'||(!range.country&&range.zone==='Asia/Tokyo')?()=>joino(range):null},
 'come-alone':{name:comeAloneSource,plan:range=>{const city=comeAloneCity(range);return city?()=>comeAloneEvents(range,city):null;}},
 'jakarta-snapshot':{name:jakartaSnapshotName,plan:range=>isJakartaSnapshotRange(range)?()=>jakartaSnapshot(range):null},
 'thimphu-snapshot':{name:thimphuSnapshotName,plan:range=>isThimphuSnapshotRange(range)?()=>thimphuSnapshot(range):null},
 'kupang-snapshot':{name:kupangSnapshotName,plan:range=>isKupangSnapshotRange(range)?()=>kupangSnapshot(range):null},
 'taiwan-culture':{name:taiwanCultureName,plan:(range,_env,now)=>{
  const batch=taiwanCultureBatch(range,now);return batch.events.length?async()=>batch:null;
 }},
 'municipal-open':{name:municipalEventSourceName,plan:(range,_env,now)=>{
  const batch=municipalEventBatch(range,now);return batch.events.length?async()=>batch:null;
 }},
 'france-tourism':{name:franceTourismName,plan:(range,_env,now)=>{
  const batch=franceTourismBatch(range,now);return batch.events.length?async()=>batch:null;
 }},
 'reviewed-local-agendas':{name:reviewedLocalAgendaName,plan:(range,_env,now)=>{
  const batch=localAgendaBatch(range,now);return batch.events.length?async()=>batch:null;
 }},
 'estonia-open':{name:estoniaOpenName,plan:(range,_env,now)=>isEstoniaOpenRange(range,now)?()=>estoniaOpenEvents(range,now):null},
 'brisbane-council':{name:brisbaneCouncilName,plan:range=>isBrisbaneEventRange(range)?()=>brisbaneCouncilEvents(range):null},
 ticketmaster:{name:'Ticketmaster',plan:(range,env)=>{const key=env.TICKETMASTER_API_KEY?.trim(),reserve=createTicketmasterAdmission(env);return key&&reserve&&ticketmasterCountrySupported(range.country)?async()=>{await reserve();return ticketmaster(range,key);}:null;}},
};
export function planEventSources(range:EventRange,env:NodeJS.ProcessEnv=process.env,now=new Date()){
 const jobs=routeEventProviders(range.country,range.zone).flatMap(id=>{
  const {name,plan}=registry[id], run=plan(range,env,now);
  return run?[{name,run}]:[];
 });
 const reviewed=reviewedVisitScheduleProvider(range,now);
 const quebec=quebecTourismProvider(range,now);
 const tyrol=southTyrolEvents(range,now);
 const australian=australiaReviewedBatch(range,now);
 return [...(tyrol.events.length?[{name:southTyrolEventsName,run:async()=>tyrol}]:[]),...(reviewed?[reviewed]:[]),...(quebec?[quebec]:[]),...jobs,...(australian.events.length?[{name:australiaReviewedName,run:async()=>australian}]:[])];
}
