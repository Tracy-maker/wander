import {osmRainVisit,osmDeferredVisit} from '../src/utils/osmRainVisit.ts';
import {providerJson} from './provider-reliability.mjs';
import type {GuidePlace} from '../src/utils/eventCities.mjs';
import {safeLink} from '../src/utils/mapData.mjs';
import {admissionFromFee} from '../src/utils/attractionGuide.mjs';
const AGENT='WanderWhiz/1.0 (low-volume attraction guide; https://wander-liard.vercel.app)';
type OsmTags = Record<string,string>;
type Claim = {rank?: string; mainsnak?: {datavalue?: {value?: unknown}}};
type Entity = {claims?: Record<string,Claim[]>; descriptions?: {en?: {value?: string}}};
type PicturePage = {title?: string; imageinfo?: {thumburl?: string; url?: string; descriptionurl?: string; extmetadata?: Record<string,{value?: unknown}>}[]};
const identity=(p: GuidePlace)=>{const m=String(p.id).match(/^photon:([NWR]):(\d+)$/)||String(p.id).match(/^(node|way|relation)\/(\d+)$/);if(!m)return null;return {type:({N:'node',W:'way',R:'relation'} as Record<string,string>)[m[1]]||m[1],id:m[2]};};
const plain=(s: unknown)=>typeof s==='string'?s.replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&nbsp;/g,' ').trim().slice(0,250):'';
const commonsFile=(s: unknown)=>typeof s==='string'&&s.trim()?'File:'+s.trim().replace(/^File:/i,'').replace(/_/g,' '):null;
const fileKey=(s: unknown)=>commonsFile(s)?.toLowerCase();
function json<T>(url: string): Promise<T> {
 return providerJson<T>(url, {headers:{'User-Agent':AGENT}}, {timeoutMs:4500});
}
export function mappedCommonsFile(value: unknown){return typeof value==='string'&&/^File:[^\n|]{1,240}$/i.test(value.trim())?commonsFile(value):null;}
export function mergeOsmTags(p: GuidePlace,t: OsmTags){
 const entity=identity(p);
 const cost=admissionFromFee(t.fee),address=[t['addr:housenumber'],t['addr:street'],t['addr:city'],t['addr:postcode']].filter(Boolean).join(' ');
 return {...p,commonsFile:mappedCommonsFile(t.wikimedia_commons)||mappedCommonsFile(t.image)||p.commonsFile,admission:cost,admissionSource:cost==='unknown'?null:'OpenStreetMap fee tag',feeChecked:t['check_date:fee']||t.check_date||null,hours:plain(t.opening_hours)||p.hours,rainVisit:entity?osmRainVisit(entity.type+'/'+entity.id,t,p.latitude,p.longitude):undefined,deferredVisit:entity?osmDeferredVisit(entity.type+'/'+entity.id,t,p.latitude,p.longitude):undefined,description:plain(t.description)||p.description,website:safeLink(t.website||t['contact:website'])||p.website,address:address||p.address,wikidata:/^Q\d+$/.test(t.wikidata||'')?t.wikidata:p.wikidata,landmark:Boolean(t.wikidata||t.wikipedia||p.landmark),kind:t.tourism||t.leisure||t.historic||t.amenity||p.kind,cuisine:t.cuisine?String(t.cuisine).split(';').filter(Boolean).map(name=>({name})):p.cuisine};
}
export function wikidataFile(entity: Entity | null | undefined){const claims=entity?.claims?.P18||[];return commonsFile(claims.find(c=>c.rank==='preferred'&&typeof c.mainsnak?.datavalue?.value==='string')?.mainsnak?.datavalue?.value||claims.find(c=>c.rank!=='deprecated'&&typeof c.mainsnak?.datavalue?.value==='string')?.mainsnak?.datavalue?.value);}
export function licensedPhoto(page: PicturePage | null | undefined){const info=page?.imageinfo?.[0],m=info?.extmetadata||{},license=plain(m.LicenseShortName?.value),author=plain(m.Artist?.value),url=safeLink(info?.thumburl||info?.url),source=safeLink(info?.descriptionurl),licenseUrl=safeLink(m.LicenseUrl?.value);if(!url||!source||!author||!/^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(url)||!/^https:\/\/commons\.wikimedia\.org\//.test(source)||!(/^(CC BY(?:-SA)?\b|CC0\b|Public domain\b)/i.test(license)))return null;return {url,source,author,license,licenseUrl};}
const detailCache=new Map<string,{tags: OsmTags; until: number}>();
export async function enrichAttractions(rows: GuidePlace[]): Promise<GuidePlace[]>{
 for(const [k,v] of detailCache)if(v.until<Date.now())detailCache.delete(k);
 const input=rows.slice(0,30),lookup=new Map<string,NonNullable<ReturnType<typeof identity>>>();
 for(const p of input){const id=identity(p);if(id)lookup.set(p.id,id);}
 const groups=['node','way','relation'];const fresh=new Map<string,OsmTags>();
 // Exact OSM object reads, not bulk area downloads. Cap and cache for this low-volume demo.
 await Promise.all(groups.map(async type=>{const ids=[...new Set([...lookup.values()].filter(x=>x.type===type&&!detailCache.has(type+'/'+x.id)).map(x=>x.id))].slice(0,30);if(!ids.length)return;
 try{const d=await json<{elements?: {type: string; id: string | number; tags?: OsmTags}[]}>('https://api.openstreetmap.org/api/0.6/'+type+'s.json?'+type+'s='+ids.join(','));for(const e of d.elements||[]){if(e.type!==type||!ids.includes(String(e.id)))continue;const k=type+'/'+e.id;const tags=e.tags||{};fresh.set(k,tags);if(detailCache.size>=800)detailCache.delete(detailCache.keys().next().value!);detailCache.set(k,{tags,until:Date.now()+86400000});}}catch{} }));
 let places=input.map(p=>{const id=lookup.get(p.id);const k=id&&id.type+'/'+id.id;const t=k&&(fresh.get(k)||detailCache.get(k)?.tags);return t?mergeOsmTags(p,t):p;});
 for(const [k,v] of detailCache)if(v.until<Date.now())detailCache.delete(k);
 const ids=[...new Set(places.map(p=>p.wikidata) .filter((id): id is string=>/^Q\d+$/.test(id||'')))].slice(0,25);
 try{
  const data=ids.length?await json<{entities?: Record<string,Entity>}>('https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbgetentities',ids:ids.join('|'),props:'claims|descriptions',languages:'en',format:'json'})):{entities:{}};
  const entities=data.entities||{},images=new Map<string,string>();for(const id of ids){const f=wikidataFile(entities[id]);if(f)images.set(id,f);}
  places=places.map(p=>{const entity=entities[p.wikidata!],official=(entity?.claims?.P856||[]).find(c=>c.rank!=='deprecated'&&safeLink(c.mainsnak?.datavalue?.value));const dissolved=(entity?.claims?.P576||[]).some(c=>{const time=(c.mainsnak?.datavalue?.value as {time?: unknown} | undefined)?.time;return c.rank!=='deprecated'&&typeof time==='string'&&/^\+\d{4}-/.test(time)&&Number(time.slice(1,5))<new Date().getUTCFullYear();});return {...p,dissolved,summary:plain(entity?.descriptions?.en?.value)||p.summary,officialWebsite:safeLink(official?.mainsnak?.datavalue?.value)||p.officialWebsite};});
  const titles=[...new Set([...images.values(),...places.map(p=>mappedCommonsFile(p.commonsFile)).filter(Boolean)])].slice(0,50);if(!titles.length)return places;
  const d=await json<{query?: {pages?: Record<string,PicturePage>}}>('https://commons.wikimedia.org/w/api.php?'+new URLSearchParams({action:'query',titles:titles.join('|'),prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'480',iiextmetadatafilter:'Artist|LicenseShortName|LicenseUrl',format:'json'}));
  const photos=new Map(Object.values(d.query?.pages||{}).flatMap(p=>{const photo=licensedPhoto(p);return photo?[[fileKey(p.title),photo] as const]:[];}));
  return places.map(p=>({...p,guidePhoto:photos.get(fileKey(images.get(p.wikidata!)))||photos.get(fileKey(mappedCommonsFile(p.commonsFile)))||p.guidePhoto}));
 }catch{return places;}
}
