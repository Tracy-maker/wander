import {openFoodSnapshot} from './open-food-snapshot.mts';
import {providerJson} from './provider-reliability.mjs';
import {permitsMeteredProvider} from './provider-cost-policy.mts';
import {createCatalogueCache} from './catalogue-cache.mts';
import {isExploreCategory} from '../src/utils/exploreCategories.mjs';
import {searchExploreCategory} from './exploreCategories.mjs';
import {areaFor,coordinate,normalizePlaces,normalizeOsm,osmQuery} from '../src/utils/mapData.mjs';
import {CUISINES,FOOD_DIETS,matchesCuisine,distanceKm,dedupeNearbyPlaces} from '../src/utils/discovery.mjs';
import {enrichAttractions} from './attractionDetails.mjs';
import {normalizeWikiAttractions,cityGuide} from './cityGuide.mjs';
import {attractionPriority,compareAttractionQuality} from '../src/utils/attractionGuide.mjs';
import {officialNearbyAttractions} from '../src/utils/officialNearbyAttractions.mjs';
import {attractionKey,formerAttraction} from '../src/utils/curatedCityGuide.mjs';
import type {GuidePlace} from '../src/utils/eventCities.mjs';
import type {MappedPlace, MapPoint} from '../src/utils/discovery.mjs';
type Query = Record<string, unknown>;
type SearchArea = ReturnType<typeof areaFor>;
type FoundPlace = GuidePlace & Partial<Omit<MappedPlace, keyof GuidePlace>>;
type DiscoveryResult = {places: FoundPlace[]; source?: string; retrievedAt?: string; stale?: boolean};
type PhotonFeature = {geometry?: {type?: string; coordinates?: unknown[]}; properties?: {name?: string; osm_key?: string; osm_value?: string; osm_type?: string; osm_id?: string | number; housenumber?: string; street?: string; city?: string; country?: string; cuisine?: string}};
type ArticleResponse = {query?: {redirects?: {from: string; to: string}[]; normalized?: {from: string; to: string}[]; pages?: Record<string,{ns: number; title?: string; pageprops?: {disambiguation?: unknown; wikibase_item?: string}; coordinates?: {lat: number; lon: number}[]; fullurl?: string}>}};
const cache=createCatalogueCache<DiscoveryResult>();
const allowed=new Set(CUISINES.map(c=>c[0]));
const fail=(message: string,status=400)=>Object.assign(Error(message),{status});
// Validated search arguments define distinct route/scope namespaces. A stale
// result keeps its original retrieval timestamp and is marked degraded.
async function cached<T extends DiscoveryResult>(key: string,freshMs: number,fn: () => Promise<T>,refreshDegraded=false): Promise<T> {
 return await cache.get(key,{
  freshMs,staleMs:freshMs+300_000,degradedMs:30_000,refreshDegradedCooldownMs:refreshDegraded?5_000:undefined,
  canStore:value=>!value.stale&&value.places.length>0,
  fallback:value=>({...value,stale:true}),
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
const dietTags=(cuisine:string)=>cuisine==='vegetarian'?['vegetarian','vegan']:[cuisine];
function dietSelectors(cuisine:string){return dietTags(cuisine).flatMap(tag=>['["diet:'+tag+'"~"^(yes|only)$",i]','["cuisine"~"(^|;)'+tag+'(;|$)",i]']);}
const tags: Record<string,string>={korean:'korean|korean_bbq',pizza:'pizza',italian:'italian',japanese:'japanese|sushi|ramen|udon|yakitori',chinese:'chinese|dim_sum|sichuan|cantonese|hot_pot',thai:'thai',indian:'indian',vietnamese:'vietnamese|pho|banh_mi',mexican:'mexican',french:'french',mediterranean:'mediterranean|greek|lebanese|turkish|middle_eastern',burger:'burger',coffee:'coffee_shop|coffee|cafe',vegetarian:'vegetarian|vegan'};
export function foodQuery(type: string,area: SearchArea,cuisine: string){
 const q=osmQuery(type,area);
 if(type==='restaurants'&&FOOD_DIETS.includes(cuisine as (typeof FOOD_DIETS)[number])){
  const selector=q.slice(q.indexOf('nwr'),q.lastIndexOf(';out'));
  return '[out:json][timeout:15];('+dietSelectors(cuisine).map(filter=>selector.replace('["name"]','["name"]'+filter)+';').join('')+');out center 150;';
 }
 if(type==='restaurants'&&cuisine==='coffee')return q.replace('["amenity"~"^(restaurant|cafe|fast_food|food_court)$"]','["amenity"="cafe"]');
 return cuisine&&tags[cuisine]?q.replace('["name"]','["name"]["cuisine"~"'+tags[cuisine]+'",i]'):q;
}
// Stop at the outbound boundary even if a legacy credential is present.
export async function rapidPlaces(point: MapPoint,type: string,cuisine: string,deadline?:AbortSignal,env=process.env){if(!permitsMeteredProvider('travelAdvisor'))return null;const key=env.MAP_RAPIDAPI_KEY;if(!key)return null;const a=areaFor(point),host=env.MAP_RAPIDAPI_HOST||'travel-advisor.p.rapidapi.com';if(host!=='travel-advisor.p.rapidapi.com')return null;const p=new URLSearchParams({bl_latitude:String(a.sw.lat),bl_longitude:String(a.sw.lng),tr_latitude:String(a.ne.lat),tr_longitude:String(a.ne.lng),limit:'30'});const d=await json<{data?: unknown[]}>('https://travel-advisor.p.rapidapi.com/'+type+'/list-in-boundary?'+p,{headers:{'x-rapidapi-key':key,'x-rapidapi-host':host},signal:deadline});return normalizePlaces(d.data||[]).map(p=>({...p,source:'Tripadvisor'})).filter(p=>matchesCuisine(p,cuisine));}
export function attractionRadiusQuery(point: MapPoint,radius: number){if(!coordinate(point?.lat,point?.lng)||!Number.isInteger(radius)||radius<1||radius>50)throw fail('Invalid search distance.');const near='(around:'+radius*1000+','+point.lat+','+point.lng+');',named='["name"]["access"!="private"]["disused"!="yes"]["abandoned"!="yes"]';return '[out:json][timeout:8];('+ 'nwr["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park|aquarium)$"]'+named+near+'nwr["historic"~"^(castle|fort|palace|monument|archaeological_site)$"]'+named+near+'nwr["leisure"~"^(park|garden|nature_reserve)$"]["wikidata"]'+named+near+');out center 150;';}
export function radiusCandidates(rows: unknown,point: MapPoint,radius: number){const valid=dedupeNearbyPlaces(rows).filter(p=>distanceKm(point,p)<=radius);const ordered=valid.sort((a,b)=>Number(Boolean(b.landmark))-Number(Boolean(a.landmark))||distanceKm(point,a)-distanceKm(point,b));if(radius<=10)return ordered.slice(0,30);const buckets: MappedPlace[][]=[[],[],[],[],[]];for(const p of ordered)buckets[Math.min(4,Math.floor(distanceKm(point,p)/(radius/5)))].push(p);const picked: MappedPlace[]=[];while(picked.length<30&&buckets.some(b=>b.length)){for(const b of buckets)if(b.length&&picked.length<30)picked.push(b.shift()!);}return picked;}
export function combineRadiusResults(near: unknown[],extra: unknown[],point: MapPoint,radius: number){return dedupeNearbyPlaces([...near,...extra]).filter(p=>distanceKm(point,p)<=radius).slice(0,45);}
async function openPlaces(point: MapPoint,type: string,cuisine: string,radius=10,endpointLimit=2){const area=areaFor(point),query=type==='attractions'?attractionRadiusQuery(point,radius):foodQuery(type,area,cuisine).replace('[timeout:15]','[timeout:8]');const endpoints=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'];for(const url of endpoints.slice(0,endpointLimit)){try{const d=await json<{remark?: unknown; elements?: unknown[]}>(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'WanderWhiz/1.0 (https://wander-liard.vercel.app)'},body:new URLSearchParams({data:query})});if(d.remark)continue;const places=normalizeOsm(d);if(places.length)return places;}catch{}}return [];}
export function normalizePhoton(input: unknown,point: MapPoint,type: string,cuisine='',deferCuisine=false){const data=input as {features?: PhotonFeature[]} | null | undefined;const features=data?.features;if(!Array.isArray(features))throw Error('Invalid Photon response');return normalizePlaces(features.flatMap(f=>{const p=f.properties||{},g=f.geometry;if(g?.type!=='Point'||!Array.isArray(g.coordinates)||!p.name)return [];if(type==='restaurants'&&(p.osm_key!=='amenity'||!['restaurant','cafe','fast_food','food_court'].includes(p.osm_value??'')))return [];if(type==='attractions'&&!((p.osm_key==='tourism'&&['museum','gallery','attraction','viewpoint','zoo','theme_park'].includes(p.osm_value??''))||(p.osm_key==='leisure'&&['park','garden'].includes(p.osm_value??''))||(p.osm_key==='historic'&&['monument','memorial','castle'].includes(p.osm_value??''))))return [];const path=({N:'node',W:'way',R:'relation'} as Partial<Record<string,string>>)[p.osm_type??''];return [{id:'photon:'+p.osm_type+':'+p.osm_id,name:p.name,latitude:g.coordinates[1],longitude:g.coordinates[0],rating:null,address:[p.housenumber,p.street,p.city,p.country].filter(Boolean).join(' '),kind:p.osm_value,cuisine:typeof p.cuisine==='string'?p.cuisine.split(';').filter(Boolean).map(name=>({name})):undefined,source:'OpenStreetMap · Photon search',website:path&&p.osm_id?'https://www.openstreetmap.org/'+path+'/'+p.osm_id:undefined}];})).filter(p=>distanceKm(point,p)<=12&&(deferCuisine||matchesCuisine(p,cuisine)));}
let photonAt=0;
async function photonPlaces(point: MapPoint,type: string,cuisine: string,category='museum',signal?:AbortSignal){if(process.env.PHOTON_DISABLED==='true')return [];const now=Date.now();if(now-photonAt<1000)return [];photonAt=now;const a=areaFor(point,0.055),q=type==='attractions'?category:cuisine==='coffee'?'cafe':cuisine||'restaurant';const params=new URLSearchParams({q,lat:String(point.lat),lon:String(point.lng),bbox:[a.sw.lng,a.sw.lat,a.ne.lng,a.ne.lat].join(','),limit:'50',osm_tag:type==='attractions'?(({park:'leisure:park',museum:'tourism:museum',monument:'historic:monument'} as Partial<Record<string,string>>)[category]||'tourism:museum'):cuisine==='coffee'?'amenity:cafe':'amenity:restaurant'});return normalizePhoton(await json('https://photon.komoot.io/api/?'+params,{headers:{'User-Agent':'WanderWhiz/1.0 (low-volume travel search; https://wander-liard.vercel.app)'},signal}),point,type,cuisine,true);}
const FOOD_RADIUS_KM=6;
export function nearbyFoodQuery(point:MapPoint,cuisine:string){
 if(!coordinate(point.lat,point.lng))throw fail('Invalid place search.');
 const selector=cuisine==='coffee'?'["amenity"="cafe"]':'["amenity"~"^(restaurant|cafe|fast_food|food_court)$"]';
 if(FOOD_DIETS.includes(cuisine as (typeof FOOD_DIETS)[number])){
  const area='(around:'+FOOD_RADIUS_KM*1000+','+point.lat+','+point.lng+');';
  return '[out:json][timeout:8];('+dietSelectors(cuisine).map(tag=>'nwr'+selector+'["name"]'+tag+area).join('')+');out center 60;';
 }
 const tagged=cuisine&&cuisine!=='coffee'&&Object.hasOwn(tags,cuisine)?'["cuisine"~"'+tags[cuisine]+'",i]':'';
 return '[out:json][timeout:8];nwr'+selector+'["name"]'+tagged+'(around:'+FOOD_RADIUS_KM*1000+','+point.lat+','+point.lng+');out center 60;';
}
const FOOD_OVERPASS='https://overpass.private.coffee/api/interpreter';
async function openFood(point:MapPoint,cuisine:string,fetchImpl:typeof fetch,signal:AbortSignal){
 const request=FOOD_OVERPASS+'?'+new URLSearchParams({data:nearbyFoodQuery(point,cuisine)});
 const data=await providerJson<Parameters<typeof normalizeOsm>[0]&{remark?:unknown}>(request,{
  signal,headers:{'User-Agent':'WanderWhiz/1.0 (low-volume travel search; https://wander-liard.vercel.app)'},
 },{fetchImpl,timeoutMs:11500});
 if(data?.remark)throw Error('Incomplete map response');
 return normalizeOsm(data);
}
export async function findNearbyFood(point:MapPoint,cuisine:string,{
 rapid=(signal:AbortSignal)=>rapidPlaces(point,'restaurants',cuisine,signal),
 photon=(signal:AbortSignal)=>photonPlaces(point,'restaurants',cuisine,'museum',signal),
 open=(signal:AbortSignal)=>openFood(point,cuisine,fetch,signal),
 snapshot=()=>openFoodSnapshot(point,cuisine,FOOD_RADIUS_KM),
}: {rapid?:(signal:AbortSignal)=>Promise<MappedPlace[]|null>;photon?:(signal:AbortSignal)=>Promise<MappedPlace[]>;open?:(signal:AbortSignal)=>Promise<MappedPlace[]>;snapshot?:()=>ReturnType<typeof openFoodSnapshot>}={}):Promise<DiscoveryResult>{
 const refine=(places:MappedPlace[]|null)=>dedupeNearbyPlaces(places??[]).filter(p=>distanceKm(point,p)<=FOOD_RADIUS_KM&&matchesCuisine(p,cuisine)).slice(0,30);
 const feed=(places:MappedPlace[],source?:string)=>({places,source:places[0]?.source??source});
 try{
  const preferred=refine(await rapid(AbortSignal.timeout(3000)));
  if(preferred.length)return feed(preferred);
 }catch{/* Progress to the existing public sources. */}
 // A name search is useful in cities; a bounded map-area query covers names
 // such as local warungs which a text search for restaurant can miss.
 const photonControl=new AbortController(),openControl=new AbortController();
 let verifiedArea=false;
 try {
  return await Promise.any([
   Promise.resolve().then(()=>photon(photonControl.signal)).then(rows=>{
    const places=refine(rows);
    if(!places.length)throw Error('No nearby name matches');
    return feed(places);
   }),
   Promise.resolve().then(()=>open(openControl.signal)).then(rows=>{
    verifiedArea=true;
    const places=refine(rows);
    if(!places.length)throw Error('No nearby mapped matches');
    return feed(places);
   }),
  ]);
 }catch(error){
  if(verifiedArea)return feed([],'OpenStreetMap');
  const prior=snapshot();
  if(prior)return prior;
  throw fail('No usable place results from the connected providers. Use the external map or try another area.',503);
 }finally{photonControl.abort();openControl.abort();}
}
export function radiusSamplePoints(point: MapPoint,radius: number){const rad=Math.PI/180,lat=point.lat*rad,lng=point.lng*rad,arc=radius*.72/6371;return [point,...[0,90,180,270].map(deg=>{const bearing=deg*rad,phi=Math.asin(Math.sin(lat)*Math.cos(arc)+Math.cos(lat)*Math.sin(arc)*Math.cos(bearing));const lambda=lng+Math.atan2(Math.sin(bearing)*Math.sin(arc)*Math.cos(lat),Math.cos(arc)-Math.sin(lat)*Math.sin(phi));return {lat:phi/rad,lng:((lambda/rad+540)%360)-180};})];}
async function wikiPlaces(point: MapPoint,queryRadius=5000){const p=new URLSearchParams({action:'query',format:'json',generator:'geosearch',ggscoord:point.lat+'|'+point.lng,ggsradius:String(queryRadius),ggslimit:'35',prop:'coordinates|categories|description|info|pageprops|pageviews',cllimit:'max',inprop:'url',ppprop:'wikibase_item|disambiguation',pvipdays:'30'});const d=await json<Parameters<typeof normalizeWikiAttractions>[0]>('https://en.wikipedia.org/w/api.php?'+p,{headers:{'User-Agent':'WanderWhiz/1.0 (travel discovery; low-volume public articles; https://wander-liard.vercel.app)'}});return normalizeWikiAttractions(d,point).filter(row=>!/^(?:parks and gardens of|parks in|gardens in|list of|tourist attractions in|tourism in|museums in)\b/i.test(row.name)).map(row=>({...row,source:'Wikipedia · nearby landmark article'}));}
async function wideAttractions(point: MapPoint,radius: number){const found=await Promise.allSettled([openPlaces(point,'attractions','',radius),...radiusSamplePoints(point,radius).map(p=>wikiPlaces(p,10000))]);return radiusCandidates(found.flatMap(r=>r.status==='fulfilled'?r.value:[]),point,radius);}
export function mergeTourismResults(rows: unknown,point: MapPoint,radius: number){
 const entries:MappedPlace[]=[];
 for(const p of normalizePlaces(rows)){
  if(distanceKm(point,p)>radius||attractionPriority(p)<0||formerAttraction(p))continue;
  const key=attractionKey(p.name);
  // A name is not a global place identity. Merge a close alias match or the
  // same explicitly identified entity, but keep distinct sites in the radius.
  const match=entries.findIndex(prior=>{
   const distance=distanceKm({lat:prior.latitude,lng:prior.longitude},p);
   const sameEntity=Boolean(p.wikidata&&prior.wikidata===p.wikidata);
   const conflictingEntities=Boolean(p.wikidata&&prior.wikidata&&p.wikidata!==prior.wikidata);
   return sameEntity&&distance<=1||!conflictingEntities&&key===attractionKey(prior.name)&&distance<=.06;
  });
  if(match<0){entries.push(p);continue;}
  const prior=entries[match];
  const base=p.officialRecommendation?p:prior,other=base===p?prior:p;
  entries[match]={...other,...base,officialRecommendation:base.officialRecommendation||other.officialRecommendation,guidePhoto:base.guidePhoto||other.guidePhoto,photo:base.photo||other.photo,wikidata:base.wikidata||other.wikidata,admission:base.admission==='unknown'?other.admission||'unknown':base.admission,rating:base.rating??other.rating,summary:base.summary||other.summary,guideUrl:base.guideUrl||other.guideUrl,recentViews:base.recentViews??other.recentViews};
 }
 return entries.map(p=>({...p,distance:distanceKm(point,p)})).sort(compareAttractionQuality);
}
async function officialDetails(rows: ReturnType<typeof officialNearbyAttractions>){
 const articles=rows.filter(p=>p.article);
 if(!articles.length)return rows;
 const params=new URLSearchParams({action:'query',format:'json',titles:articles.map(p=>p.article).join('|'),redirects:'1',prop:'coordinates|pageprops|info|pageviews',ppprop:'wikibase_item|disambiguation',inprop:'url',pvipdays:'30'});
 try{
  const data=await json<ArticleResponse>('https://en.wikipedia.org/w/api.php?'+params,{headers:{'User-Agent':'WanderWhiz/1.0 (low-volume travel discovery; https://wander-liard.vercel.app)'}});
  const redirects=new Map((data.query?.redirects||[]).map(r=>[r.from,r.to])),normalized=new Map((data.query?.normalized||[]).map(r=>[r.from,r.to]));
  return rows.map(p=>{if(!p.article)return p;const title=normalized.get(p.article)||p.article;const page=Object.values(data.query?.pages||{}).find(v=>v.ns===0&&!v.pageprops?.disambiguation&&v.title===(redirects.get(title)||title));const coords=page?.coordinates?.[0];if(!page||!coords||distanceKm({lat:p.latitude,lng:p.longitude},{lat:coords.lat,lng:coords.lon})>5)return p;return {...p,wikidata:page.pageprops?.wikibase_item,website:page.fullurl};});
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
 }else return findNearbyFood(point,cuisine);throw fail('No usable place results from the connected providers. Use the external map or try another area.',503);});}
// Compatibility exports for existing importers and tests.
export {discoverEvents} from './events/index.mts';
export {validateEvents,normalizeJoino,normalizeTicketFairy,eventProviderCapped,normalizeComeAloneEvents,
 eventProviderUtcBounds,normalizeHeadliner,liveMusicVenuePhoto,normalizeLiveMusic,collectEvents} from './events/providers.mts';
