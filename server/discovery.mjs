import {areaFor,coordinate,normalizePlaces,normalizeOsm,osmQuery,safeLink} from '../src/utils/mapData.mjs';
import {CUISINES,matchesCuisine,distanceKm,dedupeNearbyPlaces} from '../src/utils/discovery.mjs';
import {enrichAttractions} from './attractionDetails.mjs';
import {normalizeWikiAttractions,cityGuide} from './cityGuide.mjs';
import {attractionPriority,compareAttractionQuality} from '../src/utils/attractionGuide.mjs';
import {officialNearbyAttractions} from '../src/utils/officialNearbyAttractions.mjs';
import {attractionKey,formerAttraction} from '../src/utils/curatedCityGuide.mjs';
import {addDays} from '../src/utils/eventCities.mjs';
import {eventImageUrl} from '../src/utils/eventArt.mjs';
const cache=new Map(),inflight=new Map(),hits=new Map();
const allowed=new Set(CUISINES.map(c=>c[0]));
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export function limited(ip,scope){const now=Date.now();for(const [k,v] of hits)if(v.until<now)hits.delete(k);const key=scope+':'+ip;if(hits.size>=1000&&!hits.has(key))return true;const v=hits.get(key)||{count:0,until:now+60000};hits.set(key,v);return ++v.count>20;}
async function cached(key,ttl,fn){const hit=cache.get(key);if(hit&&Date.now()-hit.time<ttl)return hit.value;if(inflight.has(key))return inflight.get(key);const job=fn().then(value=>{if(cache.size>=150)cache.delete(cache.keys().next().value);cache.set(key,{time:Date.now(),value});return value;}).finally(()=>inflight.delete(key));inflight.set(key,job);return job;}
async function json(url,options={}){const r=await fetch(url,{...options,signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error('Provider unavailable');return r.json();}
export function validatePlaces(q){const point=coordinate(q.lat,q.lng),type=q.type,cuisine=q.cuisine||'';if(!point||!['restaurants','attractions'].includes(type)||!allowed.has(cuisine)||(type==='attractions'&&cuisine))throw fail('Invalid place search.');const radius=q.radius==null||q.radius===''?10:Number(q.radius);if(type==='attractions'&&(!Number.isInteger(radius)||radius<1||radius>50))throw fail('Invalid search distance.');return {point,type,cuisine,radius:type==='attractions'?radius:10};}
const tags={korean:'korean|korean_bbq',pizza:'pizza',italian:'italian',japanese:'japanese|sushi|ramen|udon|yakitori',chinese:'chinese|dim_sum|sichuan|cantonese|hot_pot',thai:'thai',indian:'indian',vietnamese:'vietnamese|pho|banh_mi',mexican:'mexican',french:'french',mediterranean:'mediterranean|greek|lebanese|turkish|middle_eastern',burger:'burger',coffee:'coffee_shop|coffee|cafe',vegetarian:'vegetarian|vegan'};
export function foodQuery(type,area,cuisine){const q=osmQuery(type,area);if(type==='restaurants'&&cuisine==='coffee')return q.replace('["amenity"~"^(restaurant|cafe|fast_food|food_court)$"]','["amenity"="cafe"]');return cuisine&&tags[cuisine]?q.replace('["name"]','["name"]["cuisine"~"'+tags[cuisine]+'",i]'):q;}
async function rapidPlaces(point,type,cuisine){const key=process.env.MAP_RAPIDAPI_KEY||process.env.REACT_APP_MAP_RAPIDAPI_KEY;if(!key)return null;const a=areaFor(point),host=process.env.MAP_RAPIDAPI_HOST||process.env.REACT_APP_MAP_RAPIDAPI_HOST||'travel-advisor.p.rapidapi.com';if(host!=='travel-advisor.p.rapidapi.com')return null;const p=new URLSearchParams({bl_latitude:a.sw.lat,bl_longitude:a.sw.lng,tr_latitude:a.ne.lat,tr_longitude:a.ne.lng,limit:'30'});const d=await json('https://travel-advisor.p.rapidapi.com/'+type+'/list-in-boundary?'+p,{headers:{'x-rapidapi-key':key,'x-rapidapi-host':host}});return normalizePlaces(d.data||[]).map(p=>({...p,source:'Tripadvisor'})).filter(p=>matchesCuisine(p,cuisine));}
export function attractionRadiusQuery(point,radius){if(!coordinate(point?.lat,point?.lng)||!Number.isInteger(radius)||radius<1||radius>50)throw fail('Invalid search distance.');const near='(around:'+radius*1000+','+point.lat+','+point.lng+');',named='["name"]["access"!="private"]["disused"!="yes"]["abandoned"!="yes"]';return '[out:json][timeout:8];('+ 'nwr["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park|aquarium)$"]'+named+near+'nwr["historic"~"^(castle|fort|palace|monument|archaeological_site)$"]'+named+near+'nwr["leisure"~"^(park|garden|nature_reserve)$"]["wikidata"]'+named+near+');out center 150;';}
export function radiusCandidates(rows,point,radius){const valid=dedupeNearbyPlaces(rows).filter(p=>distanceKm(point,p)<=radius);const ordered=valid.sort((a,b)=>Number(Boolean(b.landmark))-Number(Boolean(a.landmark))||distanceKm(point,a)-distanceKm(point,b));if(radius<=10)return ordered.slice(0,30);const buckets=[[],[],[],[],[]];for(const p of ordered)buckets[Math.min(4,Math.floor(distanceKm(point,p)/(radius/5)))].push(p);const picked=[];while(picked.length<30&&buckets.some(b=>b.length)){for(const b of buckets)if(b.length&&picked.length<30)picked.push(b.shift());}return picked;}
export function combineRadiusResults(near,extra,point,radius){return dedupeNearbyPlaces([...near,...extra]).filter(p=>distanceKm(point,p)<=radius).slice(0,45);}
async function openPlaces(point,type,cuisine,radius=10){const area=areaFor(point),query=type==='attractions'?attractionRadiusQuery(point,radius):foodQuery(type,area,cuisine).replace('[timeout:15]','[timeout:8]');const endpoints=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'];for(const url of endpoints){try{const d=await json(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'WanderWhiz/1.0 (https://wander-liard.vercel.app)'},body:new URLSearchParams({data:query})});if(d.remark)continue;const places=normalizeOsm(d);if(places.length)return places;}catch{}}return [];}
export function normalizePhoton(data,point,type,cuisine='',deferCuisine=false){if(!Array.isArray(data?.features))throw Error('Invalid Photon response');return normalizePlaces(data.features.flatMap(f=>{const p=f.properties||{},g=f.geometry;if(g?.type!=='Point'||!Array.isArray(g.coordinates)||!p.name)return [];if(type==='restaurants'&&(p.osm_key!=='amenity'||!['restaurant','cafe','fast_food','food_court'].includes(p.osm_value)))return [];if(type==='attractions'&&!((p.osm_key==='tourism'&&['museum','gallery','attraction','viewpoint','zoo','theme_park'].includes(p.osm_value))||(p.osm_key==='leisure'&&['park','garden'].includes(p.osm_value))||(p.osm_key==='historic'&&['monument','memorial','castle'].includes(p.osm_value))))return [];const path={N:'node',W:'way',R:'relation'}[p.osm_type];return [{id:'photon:'+p.osm_type+':'+p.osm_id,name:p.name,latitude:g.coordinates[1],longitude:g.coordinates[0],rating:null,address:[p.housenumber,p.street,p.city,p.country].filter(Boolean).join(' '),kind:p.osm_value,cuisine:typeof p.cuisine==='string'?p.cuisine.split(';').filter(Boolean).map(name=>({name})):undefined,source:'OpenStreetMap · Photon search',website:path&&p.osm_id?'https://www.openstreetmap.org/'+path+'/'+p.osm_id:undefined}];})).filter(p=>distanceKm(point,p)<=12&&(deferCuisine||matchesCuisine(p,cuisine)));}
let photonAt=0;
async function photonPlaces(point,type,cuisine,category='museum'){if(process.env.PHOTON_DISABLED==='true')return [];const now=Date.now();if(now-photonAt<1000)return [];photonAt=now;const a=areaFor(point,0.055),q=type==='attractions'?category:cuisine==='coffee'?'cafe':cuisine||'restaurant';const params=new URLSearchParams({q,lat:point.lat,lon:point.lng,bbox:[a.sw.lng,a.sw.lat,a.ne.lng,a.ne.lat].join(','),limit:'20',osm_tag:type==='attractions'?({park:'leisure:park',museum:'tourism:museum',monument:'historic:monument'}[category]||'tourism:museum'):cuisine==='coffee'?'amenity:cafe':'amenity:restaurant'});return normalizePhoton(await json('https://photon.komoot.io/api/?'+params,{headers:{'User-Agent':'WanderWhiz/1.0 (low-volume travel search; https://wander-liard.vercel.app)'}}),point,type,cuisine,true);}
export function radiusSamplePoints(point,radius){const rad=Math.PI/180,lat=point.lat*rad,lng=point.lng*rad,arc=radius*.72/6371;return [point,...[0,90,180,270].map(deg=>{const bearing=deg*rad,phi=Math.asin(Math.sin(lat)*Math.cos(arc)+Math.cos(lat)*Math.sin(arc)*Math.cos(bearing));const lambda=lng+Math.atan2(Math.sin(bearing)*Math.sin(arc)*Math.cos(lat),Math.cos(arc)-Math.sin(lat)*Math.sin(phi));return {lat:phi/rad,lng:((lambda/rad+540)%360)-180};})];}
async function wikiPlaces(point,queryRadius=5000){const p=new URLSearchParams({action:'query',format:'json',generator:'geosearch',ggscoord:point.lat+'|'+point.lng,ggsradius:String(queryRadius),ggslimit:'35',prop:'coordinates|categories|description|info|pageprops|pageviews',cllimit:'max',inprop:'url',ppprop:'wikibase_item|disambiguation',pvipdays:'30'});const d=await json('https://en.wikipedia.org/w/api.php?'+p,{headers:{'User-Agent':'WanderWhiz/1.0 (travel discovery; low-volume public articles)'}});return normalizeWikiAttractions(d,point).filter(row=>!/^(?:parks and gardens of|parks in|gardens in|list of|tourist attractions in|tourism in|museums in)\b/i.test(row.name)).map(row=>({...row,source:'Wikipedia · nearby landmark article'}));}
async function wideAttractions(point,radius){const found=await Promise.allSettled([openPlaces(point,'attractions','',radius),...radiusSamplePoints(point,radius).map(p=>wikiPlaces(p,10000))]);return radiusCandidates(found.flatMap(r=>r.status==='fulfilled'?r.value:[]),point,radius);}
export function mergeTourismResults(rows,point,radius){
 const entries=new Map();
 for(const p of normalizePlaces(rows)){
  if(distanceKm(point,p)>radius||attractionPriority(p)<0||formerAttraction(p))continue;
  const key=attractionKey(p.name),prior=entries.get(key);
  if(!prior){entries.set(key,p);continue;}
  const base=p.officialRecommendation?p:prior,other=base===p?prior:p;
  entries.set(key,{...other,...base,officialRecommendation:base.officialRecommendation||other.officialRecommendation,guidePhoto:base.guidePhoto||other.guidePhoto,photo:base.photo||other.photo,wikidata:base.wikidata||other.wikidata,admission:base.admission==='unknown'?other.admission||'unknown':base.admission,rating:base.rating??other.rating,summary:base.summary||other.summary,guideUrl:base.guideUrl||other.guideUrl,recentViews:base.recentViews??other.recentViews});
 }
 return [...entries.values()].map(p=>({...p,distance:distanceKm(point,p)})).sort(compareAttractionQuality);
}
async function officialDetails(rows){
 if(!rows.length)return [];
 const params=new URLSearchParams({action:'query',format:'json',titles:rows.map(p=>p.article).join('|'),redirects:'1',prop:'coordinates|pageprops|info|pageviews',ppprop:'wikibase_item|disambiguation',inprop:'url',pvipdays:'30'});
 try{
  const data=await json('https://en.wikipedia.org/w/api.php?'+params,{headers:{'User-Agent':'WanderWhiz/1.0 (low-volume travel discovery)'}});
  const redirects=new Map((data.query?.redirects||[]).map(r=>[r.from,r.to])),normalized=new Map((data.query?.normalized||[]).map(r=>[r.from,r.to]));
  return rows.map(p=>{const title=normalized.get(p.article)||p.article;const page=Object.values(data.query?.pages||{}).find(v=>v.ns===0&&!v.pageprops?.disambiguation&&v.title===(redirects.get(title)||title));const coords=page?.coordinates?.[0];if(!page||!coords||distanceKm({lat:p.latitude,lng:p.longitude},{lat:coords.lat,lng:coords.lon})>5)return p;return {...p,wikidata:page.pageprops?.wikibase_item,website:page.fullurl};});
 }catch{return rows;}
}
async function localTourism(point,radius,city){
 const official=officialNearbyAttractions(point,radius);
 const found=await Promise.allSettled([officialDetails(official),cityGuide({mode:'attractions',...point,city}),rapidPlaces(point,'attractions','')]);
 let rows=found.flatMap((r,i)=>r.status==='fulfilled'?(i===1?r.value.places:r.value||[]):[]);
 rows=mergeTourismResults(rows,point,radius);
 if(rows.filter(p=>attractionPriority(p)>=3).length<8){
  try{rows.push(...await photonPlaces(point,'attractions','','museum'));}catch{}
  await new Promise(r=>setTimeout(r,Math.max(0,1050-(Date.now()-photonAt))));
  try{rows.push(...await photonPlaces(point,'attractions','','park'));}catch{}
 }
 return mergeTourismResults(rows,point,radius);
}
export async function discoverPlaces(q){const {point,type,cuisine,radius}=validatePlaces(q);const city=typeof q.city==='string'?q.city.trim().slice(0,100):'';const key='p:'+type+':'+point.lat.toFixed(3)+':'+point.lng.toFixed(3)+':'+cuisine+':'+radius+':'+(type==='attractions'?city:'');return cached(key,120000,async()=>{if(type==='attractions'){
 let rows=await localTourism(point,Math.min(radius,10),city);
 if(radius>10){
  const official=await officialDetails(officialNearbyAttractions(point,radius).filter(p=>distanceKm(point,p)>10));
  let wide=[];try{wide=await wideAttractions(point,radius);}catch{}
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
  let enriched=rows.slice(0,30);try{enriched=await enrichAttractions(enriched);}catch{}
  return {places:mergeTourismResults(enriched,point,radius),source:'Tourism guide and map discovery'};
 }
 }else{for(const provider of (cuisine?[rapidPlaces,openPlaces,photonPlaces]:[rapidPlaces,photonPlaces,openPlaces])){try{const places=await provider(point,type,cuisine);if(places?.length){const enriched=provider===photonPlaces||provider===openPlaces?await enrichAttractions(places):places;const matching=enriched.filter(p=>matchesCuisine(p,cuisine));if(matching.length)return {places:matching,source:matching[0]?.source};}}catch{}}}throw fail('No usable place results from the connected providers. Use the external map or try another area.',503);});}
const dateOk=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function validateEvents(q){const point=coordinate(q.lat,q.lng),city=typeof q.city==='string'?q.city.trim():'',country=q.country||'',zone=q.zone||'UTC';if(!point||!city||city.length>180||!dateOk(q.from)||!dateOk(q.to)||q.from>q.to||q.to>addDays(q.from,90)||!/^([A-Z]{2})?$/.test(country))throw fail('Invalid event search.');try{new Intl.DateTimeFormat('en',{timeZone:zone}).format();}catch{throw fail('Invalid city time zone.');}return {point,city,country,zone,from:q.from,to:q.to};}
const short=s=>typeof s==='string'?s.slice(0,240):'';
const eventDay=(s,zone)=>{if(typeof s!=='string')return '';if(dateOk(s))return s;const d=new Date(s);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(d):'';};
export function normalizeJoino(data,range){if(!Array.isArray(data?.events))throw Error('Invalid Joino response');return data.events.flatMap(e=>{const start=e.start_date,end=e.end_date||start,url=safeLink(e.joino_url_en)||safeLink(e.official_url)||safeLink(e.source_url),title=e.translations?.en?.title||e.title;if(!title||!url||!dateOk(start)||!dateOk(end)||end<start||end<range.from||start>range.to)return [];if(Array.isArray(e.event_dates)&&e.event_dates.length&&!e.event_dates.some(d=>dateOk(d)&&d>=range.from&&d<=range.to))return [];const caution=e.caution||!e.has_source_link||['long_period','recurring','ongoing','listed_dates'].includes(e.schedule_certainty)||end!==start?'Check exact opening days and times with the organiser.':'';return [{id:'joino:'+e.id,title:short(title),start,end,venue:short(e.translations?.en?.location_name||e.location_name||e.address),category:short(e.category),eventDates:Array.isArray(e.event_dates)?e.event_dates.filter(dateOk):undefined,cost:e.is_free===true?'free':e.is_free===false?'paid':'unknown',price:short(e.price),url,source:'joino',image:eventImageUrl(e.image_url),imageCredit:short(e.image_source_type||e.source_platform||'joino'),caution}];});}
export function normalizeTicketFairy(data,range){if(!Array.isArray(data?.data?.events))throw Error('Invalid Ticket Fairy response');const city=range.city.split(',')[0].toLowerCase().trim();return data.data.events.flatMap(e=>{const v=e.venue||{},p=coordinate(v.latitude,v.longitude),cityMatch=String(v.city||'').toLowerCase().trim()===city;if(range.country&&v.country&&v.country.toUpperCase()!==range.country)return [];if(p?distanceKm(range.point,p)>30:!cityMatch)return [];const start=eventDay(e.startDate,range.zone),end=eventDay(e.endDate,range.zone)||start,url=safeLink(e.url);if(!start||!end||end<range.from||start>range.to||!url||!e.displayName)return [];const raw=e.startingPrice?.amount,amount=raw!==undefined&&raw!==null&&String(raw).trim()!==''?Number(raw):NaN;return [{id:'tf:'+url,title:short(e.displayName),start,end,venue:short(v.name||v.city),category:'Event',cost:Number.isFinite(amount)?amount>0?'paid':amount===0?'free':'unknown':'unknown',price:amount>0?short(String(raw)+' '+(e.startingPrice.currency||'')):'',url,source:'Ticket Fairy',image:eventImageUrl(e.image?.url||e.imageUrl||e.image),imageCredit:'Ticket Fairy',caution:'Confirm admission and exact times with the organiser.'}];});}
async function ticketFairy(r){const p=new URLSearchParams({search:r.city.split(',')[0],section_type:'upcoming',from:r.from,to:r.to,timezone:r.zone,sort:'start_date',order:'asc',size:'50'});if(r.country)p.set('country',r.country);return normalizeTicketFairy(await json('https://www.ticketfairy.com/api/v1/events/listing?'+p),r);}
async function joino(r){const p=new URLSearchParams({lat:r.point.lat,lng:r.point.lng,radius_km:'15',date_from:r.from,date_to:r.to,limit:'30'});return normalizeJoino(await json('https://joino.me/api/events/nearby?'+p),r);}
async function ticketmaster(r){const key=process.env.TICKETMASTER_API_KEY;if(!key)return [];const p=new URLSearchParams({apikey:key,latlong:r.point.lat+','+r.point.lng,radius:'30',unit:'km',size:'40',sort:'date,asc',startDateTime:r.from+'T00:00:00Z',endDateTime:r.to+'T23:59:59Z'});const d=await json('https://app.ticketmaster.com/discovery/v2/events.json?'+p);return (d._embedded?.events||[]).flatMap(e=>{const start=e.dates?.start?.localDate,url=safeLink(e.url),v=e._embedded?.venues?.[0],price=e.priceRanges?.[0];if(!dateOk(start)||start<r.from||start>r.to||!url||!e.name||['cancelled','postponed'].includes(e.dates?.status?.code))return [];const min=typeof price?.min==='number'?price.min:null;return [{id:'tm:'+e.id,title:short(e.name),start,end:start,venue:short(v?.name||''),category:short(e.classifications?.[0]?.segment?.name||'Event'),cost:min===null?'unknown':min>0?'paid':'free',price:min>0?String(min)+' '+(price.currency||''):'',url,source:'Ticketmaster',image:eventImageUrl((e.images||[]).filter(i=>!i.fallback&&i.url).sort((a,b)=>Math.abs((a.width||0)-640)-Math.abs((b.width||0)-640))[0]?.url),imageCredit:'Ticketmaster',caution:'Confirm ticket availability and final price.'}];});}
export function normalizeHeadliner(data,range){
 if(!Array.isArray(data?.events))throw Error('Invalid Headliner response');
 return data.events.flatMap(e=>{const start=e.starts_on,end=e.ends_on||start,url=safeLink(e.url),v=e.venue||{},p=coordinate(v.lat,v.lng);
 if(!e.id||!e.title||!url||!dateOk(start)||!dateOk(end)||end<start||end<range.from||start>range.to||!p||distanceKm(range.point,p)>30||e.status!=='scheduled')return [];
 const price=short(e.price_text),free=/^(free|free entry|free admission)$/i.test(price.trim()),paid=!free&&/\d/.test(price)&&/[$£€¥]|\bAUD\b/i.test(price);
 return [{id:'headliner:'+e.id,title:short(e.title),start,end,venue:short([v.name,v.address].filter(Boolean).join(' · ')),category:short(e.types?.[0]||e.genre||'Event'),cost:free?'free':paid?'paid':'unknown',price,url,source:'Headliner',image:eventImageUrl(e.image?.url),imageCredit:short(e.image?.credit||'Headliner'),caution:'Check exact opening days, ticket availability and times with the organiser.'}];
 });
}
async function headliner(r){const p=new URLSearchParams({from:r.from,to:r.to,limit:'200'});const data=await json('https://headliner.guide/api/feeds/v1/headliner-melbourne/events.json?'+p);return normalizeHeadliner(data,r);}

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
export function liveMusicVenuePhoto(name,point){if(!point)return null;const match=melbourneVenuePhotos.find(p=>p.names.includes(String(name||'').trim().toLowerCase())&&distanceKm(p.point,point)<0.5);if(!match)return null;const {url,source,author,license,licenseUrl}=match;return {url,source,author,license,licenseUrl};}
export function normalizeLiveMusic(data,range){
 if(!Array.isArray(data))throw Error('Invalid Live Music Locator response');
 return data.flatMap(e=>{const v=e.venue||{},p=coordinate(v.latitude,v.longitude),start=e.date,url=safeLink(e.short_url)||safeLink(e.ticketing_url);
 if(!e.id||!e.name||!url||e.status!=='confirmed'||!dateOk(start)||start<range.from||start>range.to||!p||distanceKm(range.point,p)>30)return [];
 const prices=(Array.isArray(e.prices)?e.prices:[]).map(p=>String(p.amount??'').trim()).filter(s=>/^\$?\d+(?:\.\d{1,2})?$/.test(s)).map(s=>Number(s.replace('$','')));
 const min=prices.length?Math.min(...prices):null,freeTag=(Array.isArray(e.information_tags)?e.information_tags:[]).some(t=>/^(free|free entry|free admission)$/i.test(String(t).trim()));
 const cost=min!==null?(min===0?'free':'paid'):(freeTag||/^\s*\[free entry\]/i.test(e.name)?'free':'unknown');
 return [{id:'lml:'+e.id,title:short(e.name),start,end:start,venue:short([v.name,v.address].filter(Boolean).join(' · ')),address:short(v.address),latitude:p.lat,longitude:p.lng,venueWebsite:safeLink(v.website),category:'Live music',cost,price:cost==='paid'?'AUD '+min.toFixed(2):'',url,source:'Live Music Locator',image:eventImageUrl(e.image_url)||'',imageCredit:'Live Music Locator',venuePhoto:liveMusicVenuePhoto(v.name,p),caution:'Confirm times, admission and availability with the organiser.'}];
 });
}
async function liveMusic(r){
 // Public API allows at most seven days per unauthenticated request.
 const requests=[];for(let from=r.from;from<=r.to;from=addDays(from,7)){const to=addDays(from,6)<r.to?addDays(from,6):r.to;const p=new URLSearchParams({location:'melbourne',date_from:from,date_to:to});requests.push(json('https://api.lml.live/gigs/query?'+p));}
 const results=await Promise.allSettled(requests);const good=results.filter(x=>x.status==='fulfilled');if(!good.length)throw Error('Live Music Locator unavailable');
 const normalized=good.map(x=>{try{return normalizeLiveMusic(x.value,r);}catch{return null;}}).filter(x=>x!==null);
 if(!normalized.length)throw Error('Live Music Locator returned invalid listings');
 return {events:normalized.flat(),partial:normalized.length!==requests.length};
}
// Retain listings throughout the requested date range, not only the earliest day.
export function normalizeBrisbaneEvents(data,r){
 if(!Array.isArray(data?.results))throw Error('Invalid Brisbane council response');
 return data.results.flatMap(e=>{const start=eventDay(e.start_datetime,r.zone),end=eventDay(e.end_datetime,r.zone)||start,url=safeLink(e.web_link),p=coordinate(e.geolocation?.lat,e.geolocation?.lon);
 if(!e.subject||!url||!start||!end||end<r.from||start>r.to||/cancelled|canceled|booked out|sold out|postponed/i.test(String(e.status||'')+' '+e.subject)||!p||distanceKm(r.point,p)>30)return [];
 const price=short(e.cost).trim(),cost=/^(free|free entry|free admission|no charge|\$0(?:\.00)?)$/i.test(price)?'free':/\$\s*[1-9]\d*(?:\.\d+)?/.test(price)?'paid':'unknown';
 const types=Array.isArray(e.event_type)?e.event_type:[],category=types.find(t=>/market|festival|exhibition|sport/i.test(t))||types.find(t=>/family|arts|christmas/i.test(t))||e.primaryeventtype||types[0]||'Community';
 return [{id:'brisbane:'+url+':'+start,title:short(e.subject),start,end,venue:short(e.venue||e.location),address:short(e.venueaddress),latitude:p.lat,longitude:p.lng,category:short(category),cost,price:cost==='paid'?price:'',url,source:'Brisbane City Council',image:eventImageUrl(e.eventimage),imageCredit:'Brisbane City Council',caution:'Confirm booking requirements and availability with the organiser.'}];
 });
}
async function brisbaneEvents(r){
 // Council publishes up to 2,000 upcoming records. A single filtered export avoids
 // losing later dates to a first-page cap and avoids many concurrent requests.
 const p=new URLSearchParams({select:'subject,web_link,start_datetime,end_datetime,venue,location,venueaddress,event_type,primaryeventtype,cost,status,geolocation',where:"start_datetime <= date'"+addDays(r.to,1)+"' AND end_datetime >= date'"+addDays(r.from,-1)+"'",limit:'2000'});
 const rows=await json('https://data.brisbane.qld.gov.au/api/explore/v2.1/catalog/datasets/brisbane-city-council-events/exports/json?'+p);
 if(!Array.isArray(rows))throw Error('Invalid Brisbane export');
 return {events:normalizeBrisbaneEvents({results:rows},r),partial:rows.length>=2000};
}
export function collectEvents(rows,limit=1200){
 const seen=new Set();
 const order=(a,b)=>a.start.localeCompare(b.start)||a.title.localeCompare(b.title)||a.id.localeCompare(b.id);
 const unique=rows.filter(e=>{const k=e.title.normalize('NFKC').toLowerCase().replace(/\[free entry\]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()+'|'+e.start+'|'+String(e.venue||'').split(' · ')[0].toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim(),u=e.url+'|'+e.start;if(seen.has(k)||seen.has(u))return false;seen.add(k);seen.add(u);return true;}).sort(order);
 const total=unique.length;
 if(total<=limit)return {events:unique,total,truncated:false};
 // An unusually large response is bounded, with every available start date represented.
 const dates=new Map();for(const e of unique){if(!dates.has(e.start))dates.set(e.start,[]);dates.get(e.start).push(e);}
 const buckets=[...dates.values()],selected=[];
 for(let i=0;selected.length<limit;i++){for(const bucket of buckets){if(bucket[i])selected.push(bucket[i]);if(selected.length===limit)break;}}
 return {events:selected.sort(order),total,truncated:true};
}
export async function discoverEvents(q){const r=validateEvents(q);const key='e:v3:'+r.city+':'+r.country+':'+r.zone+':'+r.point.lat.toFixed(2)+':'+r.point.lng.toFixed(2)+':'+r.from+':'+r.to;return cached(key,300000,async()=>{
 const jobs=[['Ticket Fairy',ticketFairy(r)]];
 if(r.country==='AU'&&distanceKm(r.point,{lat:-27.4698,lng:153.0251})<=30)jobs.push(['Brisbane City Council',brisbaneEvents(r)]);
 if(r.country==='AU'&&distanceKm(r.point,{lat:-37.8136,lng:144.9631})<=30){jobs.push(['Headliner',headliner(r)]);jobs.push(['Live Music Locator',liveMusic(r)]);}
 if(r.country==='JP'||r.zone==='Asia/Tokyo')jobs.push(['joino',joino(r)]);
 if(process.env.TICKETMASTER_API_KEY)jobs.push(['Ticketmaster',ticketmaster(r)]);
 const settled=await Promise.allSettled(jobs.map(j=>j[1]));
 const sources=jobs.filter((_,i)=>settled[i].status==='fulfilled').map(j=>j[0]);
 if(!sources.length)throw fail('Connected event sources are temporarily unavailable.',503);
 const rows=settled.flatMap(x=>x.status==='fulfilled'?(Array.isArray(x.value)?x.value:x.value.events):[]);
 const result=collectEvents(rows);
 const sourceCounts={};for(const e of result.events)sourceCounts[e.source]=(sourceCounts[e.source]||0)+1;
 return {...result,sources,sourceCounts,partial:sources.length!==jobs.length||settled.some(x=>x.status==='fulfilled'&&x.value.partial===true)};
 });}
