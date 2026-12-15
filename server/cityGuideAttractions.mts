import {normalizePlaces,normalizeOsm,safeLink} from '../src/utils/mapData.mjs';
import {distanceKm} from '../src/utils/discovery.mjs';
import {voyageAttractions} from './voyageAttractions.mjs';
import {curatedAttractions,mergeRecommendations,attractionKey,formerAttraction} from '../src/utils/curatedCityGuide.mjs';
import type {MapPoint} from '../src/utils/discovery.mjs';
import type {GuidePlace} from '../src/utils/eventCities.mjs';
import type {enrichAttractions} from './attractionDetails.mjs';

type WikiPage = {ns: number; pageid: number; title?: string; description?: string; fullurl?: string; missing?: unknown; pageviews?: Record<string,unknown>; coordinates?: {lat: number; lon: number}[]; categories?: {title?: string}[]; pageprops?: {disambiguation?: unknown; wikibase_item?: string}};
type WikiResponse = {query?: {pages?: Record<string,WikiPage>; redirects?: {from: string; to: string}[]; normalized?: {from: string; to: string}[]}};

type OsmElement = {lat?: number; lon?: number; center?: {lat: number; lon: number}; tags?: Record<string,string>};
type AttractionSources = {
 json: <T>(url: string, fetchImpl: typeof fetch, opts?: RequestInit) => Promise<T>;
 overpass: (query: string, fetchImpl: typeof fetch) => Promise<{elements: OsmElement[]}>;
 fetchImpl: typeof fetch;
 enrich: typeof enrichAttractions;
 fail: (message: string) => Error;
};
const clean = (s: unknown) => typeof s === 'string' ? s.trim().slice(0,180) : '';
const tourist=/museum|botanical garden|aquarium|art gallery|zoo|theme park|national park|tourist attraction|landmark|historic site|monument|memorial|castle|palace|temple|cathedral|mosque|shrine|mausoleum|archaeological site|historic square|clock tower|bazaar|historic market|lighthouse|beach|waterfront|observation tower|parks in|gardens in|tourist attractions in/i;
const nonPlace=/^(?:list of |history of |tourism in |culture of |USS |HMS |HMAS |RMS )/i;
const nonPlaceDescription=/\b(?:warship|destroyer escort|naval vessel|former capital|ancient city|historic city|city district|neighborhood|neighbourhood|district of|battle of|military unit|ship class|railway station)\b/i;
const attractionCategories=/^(?:Category:)?(?:museums|mosques|churches|cathedrals|temples|castles|palaces|monuments and memorials|tourist attractions|botanical gardens|parks|archaeological sites|aquariums|zoos|beaches|historic sites|squares|landmarks|clock towers|bazaars|mausoleums|shrines)\b/i;
export function recentViews(page: Pick<WikiPage,'pageviews'> | null | undefined){const values=Object.values(page?.pageviews||{}).filter((n): n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0);return values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length*30):null;}
export function rankCityAttractions<T extends GuidePlace>(rows: T[],point: MapPoint){return [...rows].sort((a,b)=>(b.recentViews??-1)-(a.recentViews??-1)||Number(Boolean(b.guideListing))-Number(Boolean(a.guideListing))||Number(Boolean(b.landmark))-Number(Boolean(a.landmark))||Number(Boolean(b.wikidata))-Number(Boolean(a.wikidata))||distanceKm(point,a)-distanceKm(point,b));}
export function normalizeWikiAttractions(data: WikiResponse | null | undefined,point: MapPoint){
 return normalizePlaces(Object.values(data?.query?.pages||{}).filter(p=>p.ns===0&&!p.pageprops!?.disambiguation&&!nonPlace.test(p.title||'')&&!nonPlaceDescription.test(p.description||'')&&!(p.categories||[]).some(c=>/\b(?:destroyed|demolished|defunct|former churches|former palaces)\b/i.test(c.title||''))&&(tourist.test(p.title||'')||tourist.test(p.description||'')||(p.categories||[]).some(c=>attractionCategories.test(c.title||'')))).map(p=>({id:'wiki:'+p.pageid,name:clean(p.title),source:'Wikipedia',latitude:p.coordinates?.[0]?.lat,longitude:p.coordinates?.[0]?.lon,website:safeLink(p.fullurl),wikidata:/^Q\d+$/.test(p.pageprops!?.wikibase_item||'')?p.pageprops!.wikibase_item:undefined,summary:clean(p.description),recentViews:recentViews(p),kind:'attraction',landmark:true,admission:'unknown'}))).filter(p=>distanceKm(point,p)<=25);
}

// Catalog lookups, ranking and enrichment are independent of guide mode dispatch and caching.
export async function loadCityAttractions(point: MapPoint, city: unknown, {json,overpass,fetchImpl,enrich,fail}: AttractionSources): Promise<{places: GuidePlace[]; ranking: string}> {
 const curated=curatedAttractions(point);let rows: GuidePlace[]=[];
 const cityName=clean(city).split(',')[0].trim();
 const geo=new URLSearchParams({action:'query',format:'json',generator:'geosearch',ggscoord:point.lat+'|'+point.lng,ggsradius:'10000',ggslimit:'50',prop:'coordinates|categories|description|info|pageprops|pageviews',cllimit:'max',inprop:'url',ppprop:'wikibase_item|disambiguation',pvipdays:'30'});
 const search=new URLSearchParams({action:'query',format:'json',generator:'search',gsrsearch:'nearcoord:20km,'+point.lat+','+point.lng+' (museum OR mosque OR monument OR palace OR castle OR temple OR park OR shrine OR bazaar OR attraction OR landmark OR mausoleum OR archaeological)',gsrnamespace:'0',gsrlimit:'40',prop:'coordinates|categories|description|info|pageprops|pageviews',cllimit:'max',inprop:'url',ppprop:'wikibase_item|disambiguation',pvipdays:'30'});
 const wiki=(p: URLSearchParams)=>json<WikiResponse>('https://en.wikipedia.org/w/api.php?'+p,fetchImpl);
 const [byGeo,bySearch,byVoyage]=await Promise.allSettled([wiki(geo),wiki(search),cityName?voyageAttractions(cityName,point,fetchImpl):Promise.resolve([])] as const);
 for(const item of [byGeo,bySearch])if(item.status==='fulfilled')rows.push(...normalizeWikiAttractions(item.value,point));
 if(byVoyage.status==='fulfilled')rows.push(...byVoyage.value);
 // Check distinct, usable recommendations, rather than raw provider row counts.
 const count=()=>mergeRecommendations(curated,rankCityAttractions(rows.filter(p=>!p.dissolved&&!nonPlace.test(p.name||'')&&!nonPlaceDescription.test(p.summary||'')),point)).length;
 if(count()<6){
  try{
   const near='(around:18000,'+point.lat+','+point.lng+');';
   const named='["name"]["disused"!="yes"]["abandoned"!="yes"]["access"!="private"]';
   const q='[out:json][timeout:6];('+
     'nwr["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park|aquarium)$"]'+named+near+
     'nwr["historic"~"^(castle|fort|palace|monument|archaeological_site|city_gate|citywalls)$"]'+named+near+
     'nwr["leisure"~"^(park|garden|nature_reserve)$"]["wikidata"]'+named+near+
     'nwr["natural"~"^(beach|waterfall)$"]["wikidata"]'+named+near+
     'nwr["amenity"="place_of_worship"]["wikidata"]'+named+near+
     ');out center 150;';
   const data=await overpass(q,fetchImpl);
   const elements=data.elements.filter(e=>{const t=e.tags||{};return !['yes','true','1'].includes(t.disused)&&!['yes','true','1'].includes(t.abandoned)&&!['private','no'].includes(t.access)&&!['closed','permanently_closed'].includes(t.status)&&!Object.keys(t).some(k=>/^(?:demolished|removed):/.test(k));});
   const osm=normalizeOsm({elements:elements.map(e=>({...e,tags:{...e.tags!,name:e.tags!['name:en']||e.tags!.name}}))});
   rows.push(...osm.filter(p=>distanceKm(point,p)<=18).map(p=>({...p,source:'OpenStreetMap'})));
  }catch{}
 }
 if(!rows.length&&!curated.length)throw fail('No verified attractions available right now.');
 // Exact article title queries cover popular landmarks missed by proximity search.
 // Only match coordinates within the selected city and known title aliases.
 if(curated.length){
  try{
   const titleFor: Record<string,string>={'Sensoji Temple':'Sensō-ji','Meiji Jingu':'Meiji Shrine','Shibuya Scramble Crossing':'Shibuya Crossing','Eastern Beach Reserve':'Eastern Beach (Victoria)','Carousel Geelong':'Geelong Carousel','National Wool Museum':'National Wool Museum (Geelong)','Geelong Gallery':'Geelong Art Gallery'};
   const names=curated.map(p=>titleFor[p.name]||p.name);
   const params=new URLSearchParams({action:'query',format:'json',titles:names.join('|'),redirects:'1',prop:'coordinates|info|pageprops|pageviews',pvipdays:'30',inprop:'url',ppprop:'wikibase_item|disambiguation'});
   const data=await json<WikiResponse>('https://en.wikipedia.org/w/api.php?'+params,fetchImpl);
   const redirects=new Map((data.query?.redirects||[]).map(r=>[r.from,r.to]));
   const normalized=new Map((data.query?.normalized||[]).map(r=>[r.from,r.to]));
   for(const p of Object.values(data.query?.pages||{})){
    if(p.ns!==0||p.pageprops?.disambiguation||p.missing!==undefined)continue;
    const idx=names.findIndex(n=>{const a=normalized.get(n)||n;return (redirects.get(a)||a)===p.title;});
    if(idx<0||distanceKm(point,{lat:p.coordinates!?.[0]?.lat,lng:p.coordinates!?.[0]?.lon})>25)continue;
    rows.push({id:'wiki:'+p.pageid,name:curated[idx].name,source:'Wikipedia',recentViews:recentViews(p),latitude:p.coordinates![0].lat,longitude:p.coordinates![0].lon,website:safeLink(p.fullurl),wikidata:p.pageprops?.wikibase_item,landmark:true,admission:'unknown',rating:null});
   }
  }catch{}
 }
 const known=new Set(curated.map(p=>attractionKey(p.name)));
 const unique=new Map<string, GuidePlace>(),entityKeys=new Map<string, string>();for(const p of rankCityAttractions(rows.filter(p=>!formerAttraction(p)&&!nonPlace.test(p.name||'')&&!nonPlaceDescription.test(p.summary||'')),point)){const k=entityKeys.get(p.wikidata!)||attractionKey(p.name);if(!k)continue;const previous=unique.get(k);unique.set(k,previous?{...p,...previous,wikidata:previous.wikidata||p.wikidata,guideListing:previous.guideListing||p.guideListing,guideUrl:previous.guideUrl||p.guideUrl}:p);if(p.wikidata)entityKeys.set(p.wikidata,k);}
 rows=[...unique.values()];
 const selected=rankCityAttractions(rows,point).sort((a,b)=>Number(known.has(attractionKey(b.name)))-Number(known.has(attractionKey(a.name)))).slice(0,15);
 let places=selected;try{if(selected.length)places=await enrich(selected);}catch{}
 const results=mergeRecommendations(curated,places.filter(p=>!nonPlace.test(p.name||'')&&!nonPlaceDescription.test(p.summary||'')&&!/^(?:Constantinople|Smyrna)$/i.test(p.name||'')));return {places:rankCityAttractions(results,point).slice(0,10),ranking:results.some(p=>Number.isFinite(p.recentViews))?'recent-article-interest':'recommended'};
}
