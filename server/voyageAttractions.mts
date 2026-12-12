import {coordinate,safeLink} from '../src/utils/mapData.mjs';
import type {MapPoint, MappedPlace} from '../src/utils/discovery.mjs';
import {distanceKm} from '../src/utils/discovery.mjs';
import {createHash} from 'node:crypto';
// Travel-guide listings are selected from See/Do only, never restaurants or hotels.
// Keep the guide link and attribution; text summaries are deliberately not copied.
type VoyagePage = {missing?: boolean; ns: number; title: string; coordinates?: {lat: number; lon: number}[]; revisions?: {slots?: {main?: {content?: string}}}[]};
type VoyageResponse = {query?: {pages?: VoyagePage[]}};
const strip=(s: unknown)=>String(s||'').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g,'$2').replace(/\[\[([^\]]+)\]\]/g,'$1').replace(/<[^>]*>/g,'').replace(/'{2,}/g,'').trim();
export function parseVoyageListings(markup: unknown,point: MapPoint,title: string): MappedPlace[]{
 const result=[];
 for(const match of String(markup||'').matchAll(/\{\{\s*(see|do|listing)\s*\|([\s\S]*?)\}\}/gi)){
  const fields: Record<string,string>={};for(const item of match[2].matchAll(/(?:^|\|)\s*([a-z][a-z0-9_-]*)\s*=\s*([^|]*)(?=\||$)/gi))fields[item[1].toLowerCase()]=item[2].trim();
  const kind=match[1].toLowerCase()==='listing'?fields.type:match[1].toLowerCase();
  if(!['see','do'].includes(kind))continue;
  const name=strip(fields.name).slice(0,160),p=coordinate(fields.lat,fields.long||fields.lon);
  if(!name||!p||distanceKm(point,p)>25)continue;
  if(/\b(?:closed permanently|permanently closed|defunct|demolished)\b/i.test(fields.content||''))continue;
  const source='https://en.wikivoyage.org/wiki/'+encodeURIComponent(title.replace(/ /g,'_'));
  result.push({id:'voyage:'+createHash('sha256').update(title+'|'+name).digest('hex').slice(0,20),name,latitude:p.lat,longitude:p.lng,address:strip(fields.address).slice(0,180),kind:kind==='see'?'attraction':'activity',summary:'',guideUrl:source,website:safeLink(fields.url)||source,wikidata:/^Q\d+$/.test(fields.wikidata||'')?fields.wikidata:undefined,landmark:true,admission:'unknown',rating:null,guideListing:true});
 }
 return result;
}
export async function voyageAttractions(city: unknown,point: MapPoint,fetchImpl: typeof fetch=fetch){
 if(typeof city!=='string'||!city.trim()||city.length>100)return [];
 const params=new URLSearchParams({action:'query',titles:city,redirects:'1',prop:'revisions|coordinates',rvprop:'content',rvslots:'main',format:'json',formatversion:'2'});
 const res=await fetchImpl('https://en.wikivoyage.org/w/api.php?'+params,{headers:{'User-Agent':'WanderWhiz/1.0 (travel guide; https://wander-liard.vercel.app)'},signal:AbortSignal.timeout(6500),redirect:'error'});
 if(!res.ok)return [];
 const data=await res.json() as VoyageResponse;const page=data.query?.pages?.[0];
 if(!page||page.missing||page.ns!==0)return [];
 const coord=coordinate(page.coordinates?.[0]?.lat,page.coordinates?.[0]?.lon);
 if(coord&&distanceKm(point,coord)>30)return [];
 const rows=parseVoyageListings(page.revisions?.[0]?.slots?.main?.content,point,page.title);
 // Large cities often keep their sights in district subpages.
 if(rows.length<8){
  try{
   const q=new URLSearchParams({action:'query',generator:'allpages',gapprefix:page.title+'/',gapnamespace:'0',gaplimit:'12',prop:'revisions',rvprop:'content',rvslots:'main',format:'json',formatversion:'2'});
   const r=await fetchImpl('https://en.wikivoyage.org/w/api.php?'+q,{headers:{'User-Agent':'WanderWhiz/1.0 (travel guide; https://wander-liard.vercel.app)'},signal:AbortSignal.timeout(4500),redirect:'error'});
   if(r.ok){const d=await r.json() as VoyageResponse;for(const child of d.query?.pages||[]){if(child.ns===0&&child.title.startsWith(page.title+'/'))rows.push(...parseVoyageListings(child.revisions?.[0]?.slots?.main?.content,point,child.title));}}
  }catch{}
 }
 return rows.slice(0,40);
}
