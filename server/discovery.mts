import {providerJson} from './provider-reliability.mjs';
import {createCatalogueCache} from './catalogue-cache.mts';
import {isExploreCategory} from '../src/utils/exploreCategories.mjs';
import {searchExploreCategory} from './exploreCategories.mjs';
import {areaFor,coordinate,normalizePlaces,normalizeOsm,osmQuery,safeLink} from '../src/utils/mapData.mjs';
import {CUISINES,matchesCuisine,distanceKm,dedupeNearbyPlaces} from '../src/utils/discovery.mjs';
import {enrichAttractions} from './attractionDetails.mjs';
import {normalizeWikiAttractions,cityGuide} from './cityGuide.mjs';
import {attractionPriority,compareAttractionQuality} from '../src/utils/attractionGuide.mjs';
import {officialNearbyAttractions} from '../src/utils/officialNearbyAttractions.mjs';
import {attractionKey,formerAttraction} from '../src/utils/curatedCityGuide.mjs';
import {addDays} from '../src/utils/eventCities.mjs';
import {eventImageUrl} from '../src/utils/eventArt.mjs';
import type {GuidePlace} from '../src/utils/eventCities.mjs';
import type {MappedPlace, MapPoint} from '../src/utils/discovery.mjs';
type Query = Record<string, unknown>;
type SearchArea = ReturnType<typeof areaFor>;
type EventRange = {point: MapPoint; city: string; country: string; zone: string; from: string; to: string};
type FoundPlace = GuidePlace & Partial<Omit<MappedPlace, keyof GuidePlace>>;
type DiscoveryResult = {places: FoundPlace[]; source?: string; retrievedAt?: string; stale?: boolean};
type FoundEvent = {
 id: string; title: string; start: string; end: string; venue: string; category: string;
 cost: 'free' | 'paid' | 'unknown'; price: string; listedDates?: string[]; url: string; source: string; image: string | null; imageCredit: string; caution: string;
 address?: string; latitude?: number; longitude?: number; venueWebsite?: string | null; venuePhoto?: ReturnType<typeof liveMusicVenuePhoto>;
};
type EventBatch = {events: FoundEvent[]; partial: boolean; truncated?: boolean};
type EventsResult = EventBatch & {total: number; truncated: boolean; sources: string[]; sourceCounts: Record<string,number>; retrievedAt: string; stale?: boolean; coverage?: 'single-source'};
type EventVenue = {name?: string; address?: string; city?: string; country?: string; latitude?: unknown; longitude?: unknown; lat?: unknown; lng?: unknown; website?: string};
type JoinoRow = {id?: unknown; start_date?: unknown; end_date?: unknown; joino_url_en?: unknown; official_url?: unknown; source_url?: unknown; title?: string; translations?: {en?: {title?: string; location_name?: string}}; event_dates?: unknown[]; caution?: unknown; has_source_link?: unknown; schedule_certainty?: string; location_name?: string; address?: string; category?: string; is_free?: boolean; price?: unknown; image_url?: unknown; image_source_type?: string; source_platform?: string};
type FairyRow = {venue?: EventVenue; startDate?: unknown; endDate?: unknown; url?: unknown; displayName?: string; startingPrice?: {amount?: unknown; currency?: string}; image?: {url?: string} | string; imageUrl?: string};
type TicketmasterRow = {id?: unknown; name?: string; url?: unknown; _embedded?: {venues?: EventVenue[]}; dates?: {start?: {localDate?: unknown}; status?: {code?: string}}; priceRanges?: {min?: number; currency?: string}[]; classifications?: {segment?: {name?: string}}[]; images?: {url?: string; width?: number; fallback?: boolean}[]};
type HeadlinerRow = {id?: unknown; title?: string; starts_on?: unknown; ends_on?: unknown; url?: unknown; venue?: EventVenue; status?: string; price_text?: unknown; types?: string[]; genre?: string; image?: {url?: unknown; credit?: string}};
type MusicRow = {id?: unknown; name?: string; status?: string; date?: unknown; venue?: EventVenue; short_url?: unknown; ticketing_url?: unknown; prices?: {amount?: unknown}[]; information_tags?: unknown[]; image_url?: unknown};
type PhotonFeature = {geometry?: {type?: string; coordinates?: unknown[]}; properties?: {name?: string; osm_key?: string; osm_value?: string; osm_type?: string; osm_id?: string | number; housenumber?: string; street?: string; city?: string; country?: string; cuisine?: string}};
type ArticleResponse = {query?: {redirects?: {from: string; to: string}[]; normalized?: {from: string; to: string}[]; pages?: Record<string,{ns: number; title?: string; pageprops?: {disambiguation?: unknown; wikibase_item?: string}; coordinates?: {lat: number; lon: number}[]; fullurl?: string}>}};
const cache=createCatalogueCache<DiscoveryResult | EventsResult>();
const allowed=new Set(CUISINES.map(c=>c[0]));
const fail=(message: string,status=400)=>Object.assign(Error(message),{status});
// Validated search arguments define distinct route/scope namespaces. A stale
// result keeps its original retrieval timestamp and is marked degraded.
async function cached<T extends DiscoveryResult | EventsResult>(key: string,freshMs: number,fn: () => Promise<T>,refreshDegraded=false): Promise<T> {
 return await cache.get(key,{
  freshMs,staleMs:freshMs+300_000,degradedMs:30_000,refreshDegradedCooldownMs:refreshDegraded?5_000:undefined,
  canStore:value=>!('events' in value && value.partial) && !('places' in value && !value.places.length),
  fallback:value=>('events' in value ? {...value,partial:true,stale:true} : {...value,stale:true}),
 },async()=>{
  const value=await fn();
  return {...value,retrievedAt:value.retrievedAt ?? new Date().toISOString()};
 }) as T;
}
export function discoveryProviderJson<T>(url: string, options: RequestInit = {}, fetchImpl: typeof fetch = fetch): Promise<T> {
 return providerJson<T>(url, options, {fetchImpl, timeoutMs: 7000, retryGet: true});
}
const json=discoveryProviderJson;
export function validatePlaces(q: Query){const point=coordinate(q.lat,q.lng),type=q.type,cuisine=q.cuisine||'';if(!point||(type!=='restaurants'&&type!=='attractions')||typeof cuisine!=='string'||!allowed.has(cuisine)||(type==='attractions'&&cuisine))throw fail('Invalid place search.');const radius=q.radius==null||q.radius===''?10:Number(q.radius);if(type==='attractions'&&(!Number.isInteger(radius)||radius<1||radius>50))throw fail('Invalid search distance.');return {point,type,cuisine,radius:type==='attractions'?radius:10};}
const tags: Record<string,string>={korean:'korean|korean_bbq',pizza:'pizza',italian:'italian',japanese:'japanese|sushi|ramen|udon|yakitori',chinese:'chinese|dim_sum|sichuan|cantonese|hot_pot',thai:'thai',indian:'indian',vietnamese:'vietnamese|pho|banh_mi',mexican:'mexican',french:'french',mediterranean:'mediterranean|greek|lebanese|turkish|middle_eastern',burger:'burger',coffee:'coffee_shop|coffee|cafe',vegetarian:'vegetarian|vegan'};
export function foodQuery(type: string,area: SearchArea,cuisine: string){const q=osmQuery(type,area);if(type==='restaurants'&&cuisine==='coffee')return q.replace('["amenity"~"^(restaurant|cafe|fast_food|food_court)$"]','["amenity"="cafe"]');return cuisine&&tags[cuisine]?q.replace('["name"]','["name"]["cuisine"~"'+tags[cuisine]+'",i]'):q;}
async function rapidPlaces(point: MapPoint,type: string,cuisine: string){const key=process.env.MAP_RAPIDAPI_KEY;if(!key)return null;const a=areaFor(point),host=process.env.MAP_RAPIDAPI_HOST||'travel-advisor.p.rapidapi.com';if(host!=='travel-advisor.p.rapidapi.com')return null;const p=new URLSearchParams({bl_latitude:String(a.sw.lat),bl_longitude:String(a.sw.lng),tr_latitude:String(a.ne.lat),tr_longitude:String(a.ne.lng),limit:'30'});const d=await json<{data?: unknown[]}>('https://travel-advisor.p.rapidapi.com/'+type+'/list-in-boundary?'+p,{headers:{'x-rapidapi-key':key,'x-rapidapi-host':host}});return normalizePlaces(d.data||[]).map(p=>({...p,source:'Tripadvisor'})).filter(p=>matchesCuisine(p,cuisine));}
export function attractionRadiusQuery(point: MapPoint,radius: number){if(!coordinate(point?.lat,point?.lng)||!Number.isInteger(radius)||radius<1||radius>50)throw fail('Invalid search distance.');const near='(around:'+radius*1000+','+point.lat+','+point.lng+');',named='["name"]["access"!="private"]["disused"!="yes"]["abandoned"!="yes"]';return '[out:json][timeout:8];('+ 'nwr["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park|aquarium)$"]'+named+near+'nwr["historic"~"^(castle|fort|palace|monument|archaeological_site)$"]'+named+near+'nwr["leisure"~"^(park|garden|nature_reserve)$"]["wikidata"]'+named+near+');out center 150;';}
export function radiusCandidates(rows: unknown,point: MapPoint,radius: number){const valid=dedupeNearbyPlaces(rows).filter(p=>distanceKm(point,p)<=radius);const ordered=valid.sort((a,b)=>Number(Boolean(b.landmark))-Number(Boolean(a.landmark))||distanceKm(point,a)-distanceKm(point,b));if(radius<=10)return ordered.slice(0,30);const buckets: MappedPlace[][]=[[],[],[],[],[]];for(const p of ordered)buckets[Math.min(4,Math.floor(distanceKm(point,p)/(radius/5)))].push(p);const picked: MappedPlace[]=[];while(picked.length<30&&buckets.some(b=>b.length)){for(const b of buckets)if(b.length&&picked.length<30)picked.push(b.shift()!);}return picked;}
export function combineRadiusResults(near: unknown[],extra: unknown[],point: MapPoint,radius: number){return dedupeNearbyPlaces([...near,...extra]).filter(p=>distanceKm(point,p)<=radius).slice(0,45);}
async function openPlaces(point: MapPoint,type: string,cuisine: string,radius=10,endpointLimit=2){const area=areaFor(point),query=type==='attractions'?attractionRadiusQuery(point,radius):foodQuery(type,area,cuisine).replace('[timeout:15]','[timeout:8]');const endpoints=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'];for(const url of endpoints.slice(0,endpointLimit)){try{const d=await json<{remark?: unknown; elements?: unknown[]}>(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'WanderWhiz/1.0 (https://wander-liard.vercel.app)'},body:new URLSearchParams({data:query})});if(d.remark)continue;const places=normalizeOsm(d);if(places.length)return places;}catch{}}return [];}
export function normalizePhoton(input: unknown,point: MapPoint,type: string,cuisine='',deferCuisine=false){const data=input as {features?: PhotonFeature[]} | null | undefined;const features=data?.features;if(!Array.isArray(features))throw Error('Invalid Photon response');return normalizePlaces(features.flatMap(f=>{const p=f.properties||{},g=f.geometry;if(g?.type!=='Point'||!Array.isArray(g.coordinates)||!p.name)return [];if(type==='restaurants'&&(p.osm_key!=='amenity'||!['restaurant','cafe','fast_food','food_court'].includes(p.osm_value??'')))return [];if(type==='attractions'&&!((p.osm_key==='tourism'&&['museum','gallery','attraction','viewpoint','zoo','theme_park'].includes(p.osm_value??''))||(p.osm_key==='leisure'&&['park','garden'].includes(p.osm_value??''))||(p.osm_key==='historic'&&['monument','memorial','castle'].includes(p.osm_value??''))))return [];const path=({N:'node',W:'way',R:'relation'} as Partial<Record<string,string>>)[p.osm_type??''];return [{id:'photon:'+p.osm_type+':'+p.osm_id,name:p.name,latitude:g.coordinates[1],longitude:g.coordinates[0],rating:null,address:[p.housenumber,p.street,p.city,p.country].filter(Boolean).join(' '),kind:p.osm_value,cuisine:typeof p.cuisine==='string'?p.cuisine.split(';').filter(Boolean).map(name=>({name})):undefined,source:'OpenStreetMap · Photon search',website:path&&p.osm_id?'https://www.openstreetmap.org/'+path+'/'+p.osm_id:undefined}];})).filter(p=>distanceKm(point,p)<=12&&(deferCuisine||matchesCuisine(p,cuisine)));}
let photonAt=0;
async function photonPlaces(point: MapPoint,type: string,cuisine: string,category='museum'){if(process.env.PHOTON_DISABLED==='true')return [];const now=Date.now();if(now-photonAt<1000)return [];photonAt=now;const a=areaFor(point,0.055),q=type==='attractions'?category:cuisine==='coffee'?'cafe':cuisine||'restaurant';const params=new URLSearchParams({q,lat:String(point.lat),lon:String(point.lng),bbox:[a.sw.lng,a.sw.lat,a.ne.lng,a.ne.lat].join(','),limit:'50',osm_tag:type==='attractions'?(({park:'leisure:park',museum:'tourism:museum',monument:'historic:monument'} as Partial<Record<string,string>>)[category]||'tourism:museum'):cuisine==='coffee'?'amenity:cafe':'amenity:restaurant'});return normalizePhoton(await json('https://photon.komoot.io/api/?'+params,{headers:{'User-Agent':'WanderWhiz/1.0 (low-volume travel search; https://wander-liard.vercel.app)'}}),point,type,cuisine,true);}
export function radiusSamplePoints(point: MapPoint,radius: number){const rad=Math.PI/180,lat=point.lat*rad,lng=point.lng*rad,arc=radius*.72/6371;return [point,...[0,90,180,270].map(deg=>{const bearing=deg*rad,phi=Math.asin(Math.sin(lat)*Math.cos(arc)+Math.cos(lat)*Math.sin(arc)*Math.cos(bearing));const lambda=lng+Math.atan2(Math.sin(bearing)*Math.sin(arc)*Math.cos(lat),Math.cos(arc)-Math.sin(lat)*Math.sin(phi));return {lat:phi/rad,lng:((lambda/rad+540)%360)-180};})];}
async function wikiPlaces(point: MapPoint,queryRadius=5000){const p=new URLSearchParams({action:'query',format:'json',generator:'geosearch',ggscoord:point.lat+'|'+point.lng,ggsradius:String(queryRadius),ggslimit:'35',prop:'coordinates|categories|description|info|pageprops|pageviews',cllimit:'max',inprop:'url',ppprop:'wikibase_item|disambiguation',pvipdays:'30'});const d=await json<Parameters<typeof normalizeWikiAttractions>[0]>('https://en.wikipedia.org/w/api.php?'+p,{headers:{'User-Agent':'WanderWhiz/1.0 (travel discovery; low-volume public articles)'}});return normalizeWikiAttractions(d,point).filter(row=>!/^(?:parks and gardens of|parks in|gardens in|list of|tourist attractions in|tourism in|museums in)\b/i.test(row.name)).map(row=>({...row,source:'Wikipedia · nearby landmark article'}));}
async function wideAttractions(point: MapPoint,radius: number){const found=await Promise.allSettled([openPlaces(point,'attractions','',radius),...radiusSamplePoints(point,radius).map(p=>wikiPlaces(p,10000))]);return radiusCandidates(found.flatMap(r=>r.status==='fulfilled'?r.value:[]),point,radius);}
export function mergeTourismResults(rows: unknown,point: MapPoint,radius: number){
 const entries=new Map<string, MappedPlace>();
 for(const p of normalizePlaces(rows)){
  if(distanceKm(point,p)>radius||attractionPriority(p)<0||formerAttraction(p))continue;
  const key=attractionKey(p.name),prior=entries.get(key);
  if(!prior){entries.set(key,p);continue;}
  const base=p.officialRecommendation?p:prior,other=base===p?prior:p;
  entries.set(key,{...other,...base,officialRecommendation:base.officialRecommendation||other.officialRecommendation,guidePhoto:base.guidePhoto||other.guidePhoto,photo:base.photo||other.photo,wikidata:base.wikidata||other.wikidata,admission:base.admission==='unknown'?other.admission||'unknown':base.admission,rating:base.rating??other.rating,summary:base.summary||other.summary,guideUrl:base.guideUrl||other.guideUrl,recentViews:base.recentViews??other.recentViews});
 }
 return [...entries.values()].map(p=>({...p,distance:distanceKm(point,p)})).sort(compareAttractionQuality);
}
async function officialDetails(rows: ReturnType<typeof officialNearbyAttractions>){
 if(!rows.length)return [];
 const params=new URLSearchParams({action:'query',format:'json',titles:rows.map(p=>p.article).join('|'),redirects:'1',prop:'coordinates|pageprops|info|pageviews',ppprop:'wikibase_item|disambiguation',inprop:'url',pvipdays:'30'});
 try{
  const data=await json<ArticleResponse>('https://en.wikipedia.org/w/api.php?'+params,{headers:{'User-Agent':'WanderWhiz/1.0 (low-volume travel discovery)'}});
  const redirects=new Map((data.query?.redirects||[]).map(r=>[r.from,r.to])),normalized=new Map((data.query?.normalized||[]).map(r=>[r.from,r.to]));
  return rows.map(p=>{const title=normalized.get(p.article)||p.article;const page=Object.values(data.query?.pages||{}).find(v=>v.ns===0&&!v.pageprops?.disambiguation&&v.title===(redirects.get(title)||title));const coords=page?.coordinates?.[0];if(!page||!coords||distanceKm({lat:p.latitude,lng:p.longitude},{lat:coords.lat,lng:coords.lon})>5)return p;return {...p,wikidata:page.pageprops?.wikibase_item,website:page.fullurl};});
 }catch{return rows;}
}
async function localTourism(point: MapPoint,radius: number,city: string){
 const official=officialNearbyAttractions(point,radius);
 const [guidebook,guide,rapid,open]=await Promise.allSettled([officialDetails(official),cityGuide({mode:'attractions',...point,city}),rapidPlaces(point,'attractions',''),openPlaces(point,'attractions','',radius,1)] as const);
 const rows: MappedPlace[]=mergeTourismResults([
  ...(guidebook.status==='fulfilled'?guidebook.value:[]),
  ...(guide.status==='fulfilled'?guide.value.places:[]),
  ...(rapid.status==='fulfilled'?rapid.value||[]:[]),
  ...(open.status==='fulfilled'?open.value:[]),
 ],point,radius);
 if(rows.filter(p=>attractionPriority(p)>=3).length<8){
  try{rows.push(...await photonPlaces(point,'attractions','','museum'));}catch{}
  await new Promise(r=>setTimeout(r,Math.max(0,1050-(Date.now()-photonAt))));
  try{rows.push(...await photonPlaces(point,'attractions','','park'));}catch{}
 }
 return mergeTourismResults(rows,point,radius);
}
export async function discoverPlaces(q: Query): Promise<DiscoveryResult> {const {point,type,cuisine,radius}=validatePlaces(q);
 if(q.category!=null&&q.category!==''){
  if(type!=='attractions'||!isExploreCategory(q.category))throw fail('Invalid place category.');
  const category=q.category;
  return cached('explore:'+category+':'+point.lat.toFixed(3)+':'+point.lng.toFixed(3)+':'+radius,120000,async()=>{
   const places=await searchExploreCategory(point,radius,category);
   return {places,source:places[0]?.source||'OpenStreetMap'};
  });
 }
 const city=typeof q.city==='string'?q.city.trim().slice(0,100):'';const key='p:'+type+':'+point.lat.toFixed(3)+':'+point.lng.toFixed(3)+':'+cuisine+':'+radius+':'+(type==='attractions'?city:'');return cached(key,120000,async()=>{if(type==='attractions'){
 let rows=await localTourism(point,Math.min(radius,10),city);
 if(radius>10){
  const official=await officialDetails(officialNearbyAttractions(point,radius).filter(p=>distanceKm(point,p)>10));
  let wide: MappedPlace[]=[];try{wide=await wideAttractions(point,radius);}catch{}
  let remote=mergeTourismResults([...official,...wide],point,radius).filter(p=>distanceKm(point,p)>10);
  if(remote.filter(p=>attractionPriority(p)>=3).length<3){
   const samples=radiusSamplePoints(point,radius);
   for(const sample of [samples[2],samples[1]]){
    await new Promise(r=>setTimeout(r,Math.max(0,1050-(Date.now()-photonAt))));
    try{remote=mergeTourismResults([...remote,...await photonPlaces(sample,'attractions','','park')],point,radius).filter(p=>distanceKm(point,p)>10);}catch{}
    if(remote.filter(p=>attractionPriority(p)>=3).length>=3)break;
   }
  }
  rows=mergeTourismResults([...rows,...remote],point,radius);
 }
 if(!rows.length){try{rows=mergeTourismResults(await openPlaces(point,type,cuisine,radius),point,radius);}catch{}}
 if(rows.length){
  let enriched: FoundPlace[]=rows.slice(0,30);try{enriched=await enrichAttractions(enriched);}catch{}
  return {places:mergeTourismResults([...enriched,...rows.slice(30,90)],point,radius),source:'Tourism guide and map discovery'};
 }
 }else{for(const provider of (cuisine?[rapidPlaces,openPlaces,photonPlaces]:[rapidPlaces,photonPlaces,openPlaces])){try{const places=await provider(point,type,cuisine);if(places?.length){const enriched: FoundPlace[]=provider===photonPlaces||provider===openPlaces?await enrichAttractions(places):places;const matching=enriched.filter(p=>matchesCuisine(p,cuisine));if(matching.length)return {places:matching,source:matching[0]?.source};}}catch{}}}throw fail('No usable place results from the connected providers. Use the external map or try another area.',503);});}
const dateOk=(s: unknown): s is string=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function validateEvents(q: Query): EventRange {const point=coordinate(q.lat,q.lng),city=typeof q.city==='string'?q.city.trim():'',country=q.country||'',zone=q.zone||'UTC';if(!point||!city||city.length>180||!dateOk(q.from)||!dateOk(q.to)||q.from>q.to||q.to>addDays(q.from,90)||typeof country!=='string'||!/^([A-Z]{2})?$/.test(country))throw fail('Invalid event search.');try{if(typeof zone!=='string')throw Error();new Intl.DateTimeFormat('en',{timeZone:zone}).format();}catch{throw fail('Invalid city time zone.');}return {point,city,country,zone,from:q.from,to:q.to};}
const short=(s: unknown)=>typeof s==='string'?s.slice(0,240):'';
const eventDay=(s: unknown,zone: string)=>{if(typeof s!=='string')return '';if(dateOk(s))return s;const d=new Date(s);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(d):'';};
export function normalizeJoino(input: unknown,range: EventRange): FoundEvent[] {const data=input as {events?: JoinoRow[]} | null | undefined;const events=data?.events;if(!Array.isArray(events))throw Error('Invalid Joino response');return events.flatMap(e=>{const start=e.start_date,end=e.end_date||start,url=safeLink(e.joino_url_en)||safeLink(e.official_url)||safeLink(e.source_url),title=e.translations?.en?.title||e.title;if(!title||!url||!dateOk(start)||!dateOk(end)||end<range.from||start>range.to)return [];const listedDates=Array.isArray(e.event_dates)?[...new Set(e.event_dates.filter((d):d is string=>dateOk(d)&&d>=start&&d<=end))]:[];if(Array.isArray(e.event_dates)&&e.event_dates.length&&!listedDates.some(d=>d>=range.from&&d<=range.to))return [];const caution=e.caution||!e.has_source_link||['long_period','recurring','ongoing','listed_dates'].includes(e.schedule_certainty??'')||end!==start?'Check exact opening days and times with the organiser.':'';return [{id:'joino:'+e.id,title:short(title),start,end,venue:short(e.translations?.en?.location_name||e.location_name||e.address),category:short(e.category),cost:e.is_free===true?'free':e.is_free===false?'paid':'unknown',price:short(e.price),url,source:'joino',...(listedDates.length?{listedDates}:{}),image:eventImageUrl(e.image_url),imageCredit:short(e.image_source_type||e.source_platform||'joino'),caution}];});}
export function normalizeTicketFairy(input: unknown,range: EventRange): FoundEvent[] {
 const data=input as {data?: {events?: (FairyRow|null)[]}} | null | undefined;
 const events=data?.data?.events;
 if(!Array.isArray(events))throw Error('Invalid Ticket Fairy response');
 const city=range.city.split(',')[0].toLowerCase().trim();
 return events.flatMap(e=>{
  if(!e||typeof e!=='object')return [];
  const v=e.venue||{},p=coordinate(v.latitude,v.longitude),cityMatch=String(v.city||'').toLowerCase().trim()===city;
  if(range.country&&typeof v.country==='string'&&v.country&&v.country.toUpperCase()!==range.country)return [];
  if(p?distanceKm(range.point,p)>30:!cityMatch)return [];
  const start=eventDay(e.startDate,range.zone),end=eventDay(e.endDate,range.zone)||start,url=safeLink(e.url);
  if(!start||!end||end<start||end<range.from||start>range.to||!url||!short(e.displayName).trim())return [];
  const raw=e.startingPrice?.amount,amount=raw!==undefined&&raw!==null&&String(raw).trim()!==''?Number(raw):NaN;
  return [{id:'tf:'+url,title:short(e.displayName),start,end,venue:short(v.name||v.city),address:short(v.address),
   ...(p?{latitude:p.lat,longitude:p.lng}:{}),venueWebsite:safeLink(v.website),category:'Event',
   cost:Number.isFinite(amount)?amount>0?'paid':amount===0?'free':'unknown':'unknown',price:amount>0?short(String(raw)+' '+(e.startingPrice?.currency||'')):'',
   url,source:'Ticket Fairy',image:eventImageUrl((typeof e.image==='object'?e.image?.url:undefined)||e.imageUrl||e.image),imageCredit:'Ticket Fairy',caution:'Confirm admission and exact times with the organiser.'}];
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
 const payload=await eventJson<{data?:{events?:unknown[];pagination?:{total?:number}};pagination?:{total?:number}}>('https://www.ticketfairy.com/api/v1/events/listing?'+p);
 return {events:normalizeTicketFairy(payload,r),partial:false,truncated:eventProviderCapped(payload?.data?.events,size,payload?.data?.pagination?.total??payload?.pagination?.total)};
}
async function joino(r:EventRange):Promise<EventBatch>{
 const limit=30,p=new URLSearchParams({lat:String(r.point.lat),lng:String(r.point.lng),radius_km:'15',date_from:r.from,date_to:r.to,limit:String(limit)});
 const payload=await eventJson<{events?:unknown[]}>('https://joino.me/api/events/nearby?'+p);
 return {events:normalizeJoino(payload,r),partial:false,truncated:eventProviderCapped(payload?.events,limit)};
}
const comeAloneSource='Come Alone / Meet & Mint';
const comeAloneCities=[
 {slug:'singapore',country:'SG',zone:'Asia/Singapore',name:'Singapore',lat:1.3521,lng:103.8198,price:/^(?:from\s+)?(?:S\$|SGD\s*|\$)\s*[1-9]/i},
 {slug:'kuala-lumpur',country:'MY',zone:'Asia/Kuala_Lumpur',name:'Kuala Lumpur',lat:3.139,lng:101.6869,price:/^(?:from\s+)?(?:RM|MYR)\s*[1-9]/i},
];
type ComeAloneCity=(typeof comeAloneCities)[number];
type ComeAloneRow={id?:unknown;title?:unknown;start?:unknown;timezone?:unknown;city_slug?:unknown;country_code?:unknown;category?:unknown;venue?:unknown;is_free?:unknown;price?:unknown;source_url?:unknown};
type ComeAloneFeed={meta?:{slug?:unknown;country_code?:unknown;timezone?:unknown;generated_at?:unknown};events?:unknown[];stale?:boolean};
const comeAloneCache=createCatalogueCache<ComeAloneFeed>();
const comeAloneCity=(r:EventRange)=>comeAloneCities.find(c=>r.country===c.country&&r.zone===c.zone&&
 r.city.split(',')[0].trim().toLowerCase()===c.name.toLowerCase()&&distanceKm(r.point,c)<=45);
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
  if(row.city_slug!==city.slug||row.country_code!==city.country||row.timezone!==city.zone||!id||!title||!venue||
    !url||!url.startsWith('https://')||typeof row.start!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(row.start))return [];
  const start=eventDay(row.start,city.zone);
  if(!dateOk(row.start.slice(0,10))||!start||start<today||start<r.from||start>r.to)return [];
  const price=short(row.price).trim(),paid=row.is_free===false&&city.price.test(price);
  // The feed may estimate end times. Import only the advertised start day, and
  // let the organiser confirm times, any repeat dates and ticket availability.
  return [{id:'comealone:'+id,title,start,end:start,venue,category:short(row.category)||'Event',
   cost:row.is_free===true?'free':paid?'paid':'unknown',price:paid?price:'',url,source:comeAloneSource,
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
 return {events:normalizeComeAloneEvents(feed,r),partial:feed.stale===true};
}
export function eventProviderUtcBounds(from:string,to:string){
 // Provider filters use UTC, but the selected month belongs to the venue's local
 // calendar. Pad both UTC edges to avoid excluding opening/closing-day events;
 // the existing exact localDate filter below still enforces the chosen dates.
 const lo=from==='0001-01-01'?from:addDays(from,-1),hi=to==='9999-12-31'?to:addDays(to,1);
 return {startDateTime:lo+'T00:00:00Z',endDateTime:hi+'T23:59:59Z'};
}
async function ticketmaster(r: EventRange): Promise<FoundEvent[]> {const key=process.env.TICKETMASTER_API_KEY;if(!key)return [];const p=new URLSearchParams({apikey:key,latlong:r.point.lat+','+r.point.lng,radius:'30',unit:'km',size:'40',sort:'date,asc',...eventProviderUtcBounds(r.from,r.to)});const d=await eventJson<{_embedded?: {events?: TicketmasterRow[]}}>('https://app.ticketmaster.com/discovery/v2/events.json?'+p);return (d._embedded?.events||[]).flatMap(e=>{const start=e.dates?.start?.localDate,url=safeLink(e.url),v=e._embedded?.venues?.[0],price=e.priceRanges?.[0];if(!dateOk(start)||start<r.from||start>r.to||!url||!e.name||['cancelled','postponed'].includes(e.dates?.status?.code??''))return [];const min=typeof price?.min==='number'?price.min:null;return [{id:'tm:'+e.id,title:short(e.name),start,end:start,venue:short(v?.name||''),category:short(e.classifications?.[0]?.segment?.name||'Event'),cost:min===null?'unknown':min>0?'paid':'free',price:min!==null&&min>0?String(min)+' '+(price?.currency||''):'',url,source:'Ticketmaster',image:eventImageUrl((e.images||[]).filter(i=>!i.fallback&&i.url).sort((a,b)=>Math.abs((a.width||0)-640)-Math.abs((b.width||0)-640))[0]?.url),imageCredit:'Ticketmaster',caution:'Confirm ticket availability and final price.'}];});}
export function normalizeHeadliner(input: unknown,range: EventRange): FoundEvent[] {
 const data=input as {events?: HeadlinerRow[]} | null | undefined;
 const events=data?.events;
 if(!Array.isArray(events))throw Error('Invalid Headliner response');
 return events.flatMap(e=>{if(!e||typeof e!=='object')return [];const start=e.starts_on,end=e.ends_on||start,url=safeLink(e.url),v=e.venue||{},p=coordinate(v.lat,v.lng);
 if(!e.id||!e.title||!url||!dateOk(start)||!dateOk(end)||end<start||end<range.from||start>range.to||!p||distanceKm(range.point,p)>30||e.status!=='scheduled')return [];
 const price=short(e.price_text),free=/^(free|free entry|free admission)$/i.test(price.trim()),paid=!free&&/\d/.test(price)&&/[$£€¥]|\bAUD\b/i.test(price);
 return [{id:'headliner:'+e.id,title:short(e.title),start,end,venue:short([v.name,v.address].filter(Boolean).join(' · ')),address:short(v.address),latitude:p.lat,longitude:p.lng,venueWebsite:safeLink(v.website),category:short(e.types?.[0]||e.genre||'Event'),cost:free?'free':paid?'paid':'unknown',price,url,source:'Headliner',image:eventImageUrl(e.image?.url),imageCredit:short(e.image?.credit||'Headliner'),caution:'Check exact opening days, ticket availability and times with the organiser.'}];
 });
}
async function headliner(r: EventRange): Promise<FoundEvent[]> {const p=new URLSearchParams({from:r.from,to:r.to,limit:'200'});const data=await eventJson('https://headliner.guide/api/feeds/v1/headliner-melbourne/events.json?'+p);return normalizeHeadliner(data,r);}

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
 return (data as MusicRow[]).flatMap(e=>{const v=e.venue||{},p=coordinate(v.latitude,v.longitude),start=e.date,url=safeLink(e.short_url)||safeLink(e.ticketing_url);
 if(!e.id||!e.name||!url||e.status!=='confirmed'||!dateOk(start)||start<range.from||start>range.to||!p||distanceKm(range.point,p)>30)return [];
 const prices=(Array.isArray(e.prices)?e.prices:[]).map(p=>String(p.amount??'').trim()).filter(s=>/^\$?\d+(?:\.\d{1,2})?$/.test(s)).map(s=>Number(s.replace('$','')));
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
 const seen=new Set<string>(),links=new Map<string,Set<string>>();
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
  const keys=[JSON.stringify(['id',e.id,e.start])];
  if(venue)keys.push(JSON.stringify(['venue',title,e.start,venue]));
  const linkKey=url?JSON.stringify([title,e.start,url]):null;
  const locations=linkKey?links.get(linkKey):undefined;
  // A shared calendar URL is not evidence that two known venues are the same.
  if(keys.some(key=>seen.has(key))||locations&&(!venue||locations.has(venue)||locations.has('')))return false;
  keys.forEach(key=>seen.add(key));
  if(linkKey){if(locations)locations.add(venue);else links.set(linkKey,new Set([venue]));}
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
export async function discoverEvents(q: Query): Promise<EventsResult> {const r=validateEvents(q);const key='e:v3:'+r.city+':'+r.country+':'+r.zone+':'+r.point.lat.toFixed(2)+':'+r.point.lng.toFixed(2)+':'+r.from+':'+r.to;return cached(key,300000,async()=>{
 const jobs: [string,Promise<FoundEvent[] | EventBatch>][]=[['Ticket Fairy',ticketFairy(r)]];
 if(r.country==='AU'&&distanceKm(r.point,{lat:-37.8136,lng:144.9631})<=30){jobs.push(['Headliner',headliner(r)]);jobs.push(['Live Music Locator',liveMusic(r)]);}
 if(r.country==='JP'||r.zone==='Asia/Tokyo')jobs.push(['joino',joino(r)]);
 const localFeedCity=comeAloneCity(r);
 if(localFeedCity)jobs.push([comeAloneSource,comeAloneEvents(r,localFeedCity)]);
 if(process.env.TICKETMASTER_API_KEY)jobs.push(['Ticketmaster',ticketmaster(r)]);
 const settled=await Promise.allSettled(jobs.map(j=>j[1]));
 const sources=jobs.filter((_,i)=>settled[i].status==='fulfilled').map(j=>j[0]);
 if(!sources.length)throw fail('Connected event sources are temporarily unavailable.',503);
 const rows=settled.flatMap(x=>x.status==='fulfilled'?(Array.isArray(x.value)?x.value:x.value.events):[]);
 const result=collectEvents(rows);
 const sourceCounts: Record<string,number>={};for(const e of result.events)sourceCounts[e.source]=(sourceCounts[e.source]||0)+1;
 return {...result,truncated:result.truncated||settled.some(x=>x.status==='fulfilled'&&!Array.isArray(x.value)&&x.value.truncated===true),sources,sourceCounts,retrievedAt:new Date().toISOString(),...(jobs.length===1?{coverage:'single-source' as const}:{}),partial:sources.length!==jobs.length||settled.some(x=>x.status==='fulfilled'&&!Array.isArray(x.value)&&x.value.partial===true)};
 },q.refresh==='1');}
