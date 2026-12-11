import {coordinate,normalizePlaces,normalizeOsm,safeLink} from '../src/utils/mapData.mjs';
import {distanceKm} from '../src/utils/discovery.mjs';
import {normalizeEventCity} from '../src/utils/eventCities.mjs';
import {enrichAttractions} from './attractionDetails.mjs';
import {voyageAttractions} from './voyageAttractions.mjs';
import {curatedAttractions,mergeRecommendations,attractionKey,formerAttraction} from '../src/utils/curatedCityGuide.mjs';
const agent='WanderWhiz/1.0 (low-volume city travel guide; https://wander-liard.vercel.app)';
const cache=new Map(),pending=new Map();
const fail=(message,status=503)=>Object.assign(Error(message),{status});
const clean=s=>typeof s==='string'?s.trim().slice(0,180):'';
async function cached(key,load){const item=cache.get(key);if(item&&Date.now()-item.at<600000)return item.value;if(pending.has(key))return pending.get(key);const p=load().then(value=>{if(cache.size>=120)cache.delete(cache.keys().next().value);cache.set(key,{at:Date.now(),value});return value;}).finally(()=>pending.delete(key));pending.set(key,p);return p;}
async function json(url,fetchImpl,opts={}){const r=await fetchImpl(url,{...opts,headers:{'User-Agent':agent,...opts.headers},signal:AbortSignal.timeout(6500),redirect:'error'});if(!r.ok)throw fail('City guide unavailable');return r.json();}
const tourist=/museum|botanical garden|aquarium|art gallery|zoo|theme park|national park|tourist attraction|landmark|historic site|monument|memorial|castle|palace|temple|cathedral|mosque|shrine|mausoleum|archaeological site|historic square|clock tower|bazaar|historic market|lighthouse|beach|waterfront|observation tower|parks in|gardens in|tourist attractions in/i;
const nonPlace=/^(?:list of |history of |tourism in |culture of |USS |HMS |HMAS |RMS )/i;
const nonPlaceDescription=/\b(?:warship|destroyer escort|naval vessel|former capital|ancient city|historic city|city district|neighborhood|neighbourhood|district of|battle of|military unit|ship class|railway station)\b/i;
const attractionCategories=/^(?:Category:)?(?:museums|mosques|churches|cathedrals|temples|castles|palaces|monuments and memorials|tourist attractions|botanical gardens|parks|archaeological sites|aquariums|zoos|beaches|historic sites|squares|landmarks|clock towers|bazaars|mausoleums|shrines)\b/i;
export function recentViews(page){const values=Object.values(page?.pageviews||{}).filter(n=>Number.isFinite(n)&&n>=0);return values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length*30):null;}
export function rankCityAttractions(rows,point){return [...rows].sort((a,b)=>(b.recentViews??-1)-(a.recentViews??-1)||Number(Boolean(b.guideListing))-Number(Boolean(a.guideListing))||Number(Boolean(b.landmark))-Number(Boolean(a.landmark))||Number(Boolean(b.wikidata))-Number(Boolean(a.wikidata))||distanceKm(point,a)-distanceKm(point,b));}
export function normalizeWikiAttractions(data,point){
 return normalizePlaces(Object.values(data?.query?.pages||{}).filter(p=>p.ns===0&&!p.pageprops?.disambiguation&&!nonPlace.test(p.title||'')&&!nonPlaceDescription.test(p.description||'')&&!(p.categories||[]).some(c=>/\b(?:destroyed|demolished|defunct|former churches|former palaces)\b/i.test(c.title||''))&&(tourist.test(p.title||'')||tourist.test(p.description||'')||(p.categories||[]).some(c=>attractionCategories.test(c.title||'')))).map(p=>({id:'wiki:'+p.pageid,name:clean(p.title),latitude:p.coordinates?.[0]?.lat,longitude:p.coordinates?.[0]?.lon,website:safeLink(p.fullurl),wikidata:/^Q\d+$/.test(p.pageprops?.wikibase_item||'')?p.pageprops.wikibase_item:undefined,summary:clean(p.description),recentViews:recentViews(p),kind:'attraction',landmark:true,admission:'unknown'}))).filter(p=>distanceKm(point,p)<=25);
}
export function normalizeNearbyTowns(data,point,zone){
 const rows=(data?.elements||[]).flatMap(e=>{const p=coordinate(e.lat??e.center?.lat,e.lon??e.center?.lon);const name=clean(e.tags?.['name:en']||e.tags?.name);if(!p||!name||!['city','town'].includes(e.tags?.place))return [];return [{...p,name,zone}];});
 return rows.filter(c=>distanceKm(point,c)>8&&distanceKm(point,c)<=180).sort((a,b)=>distanceKm(point,a)-distanceKm(point,b)).slice(0,40);
}
async function overpass(query,fetchImpl){const data=await json('https://overpass-api.de/api/interpreter',fetchImpl,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({data:query})});if(data.remark||!Array.isArray(data.elements))throw fail('City data unavailable');return data;}
const localities=new Set(['city','town','village','hamlet','municipality']);
function localCity(data,point,zone){
 for(const feature of Array.isArray(data?.features)?data.features:[]){
  const props=feature?.properties||{},coords=feature?.geometry?.coordinates;
  const location=Array.isArray(coords)&&coordinate(coords[1],coords[0]);
  if(!location||distanceKm(location,point)>25)continue;
  const name=clean(props.city)||(localities.has(props.osm_value)?clean(props.name):'');
  const country=clean(props.countrycode).toUpperCase();
  if(!name||!/^[A-Z]{2}$/.test(country))continue;
  const city=normalizeEventCity({...point,name,zone,country});
  if(city)return city;
 }
 return null;
}
async function localGuide(point,fetchImpl){
 const coords={lat:point.lat.toFixed(2),lng:point.lng.toFixed(2)};
 return cached('local:'+coords.lat+':'+coords.lng,async()=>{
  const approx=coordinate(coords.lat,coords.lng);
  const reverse=new URLSearchParams({lat:coords.lat,lon:coords.lng,radius:'25',limit:'5',lang:'en'});
  const timezone=new URLSearchParams({latitude:coords.lat,longitude:coords.lng,timezone:'auto',current:'temperature_2m',forecast_days:'1'});
  const [map,clock]=await Promise.all([
   json('https://photon.komoot.io/reverse?'+reverse,fetchImpl),
   json('https://api.open-meteo.com/v1/forecast?'+timezone,fetchImpl),
  ]);
  return {city:localCity(map,approx,clock?.timezone)};
 });
}
export async function cityGuide(q,{fetchImpl=fetch,enrich=enrichAttractions}={}){
 const point=coordinate(q.lat,q.lng);if(!point||!['nearby','attractions','local'].includes(q.mode))throw fail('Invalid city guide query',400);
 if(q.mode==='local')return localGuide(point,fetchImpl);
 if(q.mode==='nearby'){
  const primary=normalizeEventCity({...point,name:'Selected city',zone:q.zone});if(!primary)throw fail('Invalid city time zone',400);
  return cached('near:'+point.lat.toFixed(2)+':'+point.lng.toFixed(2)+':'+primary.zone,async()=>{
   const data=await overpass('[out:json][timeout:6];node["place"~"^(city|town)$"]["name"](around:180000,'+point.lat+','+point.lng+');out 180;',fetchImpl);
   return {cities:normalizeNearbyTowns(data,point,primary.zone)};
  });
 }
 return cached('guide:'+point.lat.toFixed(3)+':'+point.lng.toFixed(3),async()=>{
  const curated=curatedAttractions(point);let rows=[];
  const cityName=clean(q.city).split(',')[0].trim();
  const geo=new URLSearchParams({action:'query',format:'json',generator:'geosearch',ggscoord:point.lat+'|'+point.lng,ggsradius:'10000',ggslimit:'50',prop:'coordinates|categories|description|info|pageprops|pageviews',cllimit:'max',inprop:'url',ppprop:'wikibase_item|disambiguation',pvipdays:'30'});
  const search=new URLSearchParams({action:'query',format:'json',generator:'search',gsrsearch:'nearcoord:20km,'+point.lat+','+point.lng+' (museum OR mosque OR monument OR palace OR castle OR temple OR park OR shrine OR bazaar OR attraction OR landmark OR mausoleum OR archaeological)',gsrnamespace:'0',gsrlimit:'40',prop:'coordinates|categories|description|info|pageprops|pageviews',cllimit:'max',inprop:'url',ppprop:'wikibase_item|disambiguation',pvipdays:'30'});
  const found=await Promise.allSettled([geo,search].map(p=>json('https://en.wikipedia.org/w/api.php?'+p,fetchImpl)).concat(cityName?[voyageAttractions(cityName,point,fetchImpl)]:[]));
  for(const [index,item] of found.entries())if(item.status==='fulfilled')rows.push(...(index===2?item.value:normalizeWikiAttractions(item.value,point)));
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
    const osm=normalizeOsm({elements:elements.map(e=>({...e,tags:{...e.tags,name:e.tags['name:en']||e.tags.name}}))});
    rows.push(...osm.filter(p=>distanceKm(point,p)<=18));
   }catch{}
  }
  if(!rows.length&&!curated.length)throw fail('No verified attractions available right now.');
  // Exact article title queries cover popular landmarks missed by proximity search.
  // Only match coordinates within the selected city and known title aliases.
  if(curated.length){
   try{
    const titleFor={'Sensoji Temple':'Sensō-ji','Meiji Jingu':'Meiji Shrine','Shibuya Scramble Crossing':'Shibuya Crossing','Eastern Beach Reserve':'Eastern Beach (Victoria)','Carousel Geelong':'Geelong Carousel','National Wool Museum':'National Wool Museum (Geelong)','Geelong Gallery':'Geelong Art Gallery'};
    const names=curated.map(p=>titleFor[p.name]||p.name);
    const params=new URLSearchParams({action:'query',format:'json',titles:names.join('|'),redirects:'1',prop:'coordinates|info|pageprops|pageviews',pvipdays:'30',inprop:'url',ppprop:'wikibase_item|disambiguation'});
    const data=await json('https://en.wikipedia.org/w/api.php?'+params,fetchImpl);
    const redirects=new Map((data.query?.redirects||[]).map(r=>[r.from,r.to]));
    const normalized=new Map((data.query?.normalized||[]).map(r=>[r.from,r.to]));
    for(const p of Object.values(data.query?.pages||{})){
     if(p.ns!==0||p.pageprops?.disambiguation||p.missing!==undefined)continue;
     const idx=names.findIndex(n=>{const a=normalized.get(n)||n;return (redirects.get(a)||a)===p.title;});
     if(idx<0||distanceKm(point,{lat:p.coordinates?.[0]?.lat,lng:p.coordinates?.[0]?.lon})>25)continue;
     rows.push({id:'wiki:'+p.pageid,name:curated[idx].name,recentViews:recentViews(p),latitude:p.coordinates[0].lat,longitude:p.coordinates[0].lon,website:safeLink(p.fullurl),wikidata:p.pageprops?.wikibase_item,landmark:true,admission:'unknown',rating:null});
    }
   }catch{}
  }
  const known=new Set(curated.map(p=>attractionKey(p.name)));
  const unique=new Map(),entityKeys=new Map();for(const p of rankCityAttractions(rows.filter(p=>!formerAttraction(p)&&!nonPlace.test(p.name||'')&&!nonPlaceDescription.test(p.summary||'')),point)){const k=entityKeys.get(p.wikidata)||attractionKey(p.name);if(!k)continue;const previous=unique.get(k);unique.set(k,previous?{...p,...previous,wikidata:previous.wikidata||p.wikidata,guideListing:previous.guideListing||p.guideListing,guideUrl:previous.guideUrl||p.guideUrl}:p);if(p.wikidata)entityKeys.set(p.wikidata,k);}
  rows=[...unique.values()];
  const selected=rankCityAttractions(rows,point).sort((a,b)=>Number(known.has(attractionKey(b.name)))-Number(known.has(attractionKey(a.name)))).slice(0,15);
  let places=selected;try{if(selected.length)places=await enrich(selected);}catch{}
  const results=mergeRecommendations(curated,places.filter(p=>!nonPlace.test(p.name||'')&&!nonPlaceDescription.test(p.summary||'')&&!/^(?:Constantinople|Smyrna)$/i.test(p.name||'')));return {places:rankCityAttractions(results,point).slice(0,10),ranking:results.some(p=>Number.isFinite(p.recentViews))?'recent-article-interest':'recommended'};
 });
}
