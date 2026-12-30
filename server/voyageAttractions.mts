import {providerJson} from './provider-reliability.mjs';
import {coordinate,safeLink} from '../src/utils/mapData.mjs';
import type {MapPoint, MappedPlace} from '../src/utils/discovery.mjs';
import {distanceKm} from '../src/utils/discovery.mjs';
import {createHash} from 'node:crypto';
// Travel-guide listings are selected from See/Do only, never restaurants or hotels.
// Keep the guide link and attribution; text summaries are deliberately not copied.
type VoyagePage = {missing?: boolean; ns: number; title: string; coordinates?: {lat: number; lon: number}[]; revisions?: {slots?: {main?: {content?: string}}}[]};
type VoyageResponse = {query?: {pages?: VoyagePage[]}};
// These provider fields are plain-text labels, not HTML. Reject markup outright
// instead of trying to strip tags: nested fragments can survive a regex sanitizer.
const strip=(s: unknown)=>{
 const raw=String(s||'');
 if(raw.includes('<')||raw.includes('>'))return '';
 return raw.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g,'$2').replace(/\[\[([^\]]+)\]\]/g,(_,target:string)=>target.split('#')[0].split('/').at(-1)||'').replace(/'{2,}/g,'').trim();
};
// Listing fields are split only at top-level pipes. Wiki links such as
// [[Paris/7th arrondissement#Q243|Musée d’Orsay]] contain their own pipe.
function listingFields(body:string){
 const fields:Record<string,string>={};let start=0,links=0,templates=0;
 function add(end:number){const m=/^\s*([a-z][a-z0-9_-]*)\s*=\s*([\s\S]*)$/i.exec(body.slice(start,end));if(m)fields[m[1].toLowerCase()]=m[2].trim();}
 for(let i=0;i<body.length;i++){
  const two=body.slice(i,i+2);
  if(two==='[['){links++;i++;}else if(two===']]'){links=Math.max(0,links-1);i++;}
  else if(two==='{{'){templates++;i++;}else if(two==='}}'){templates=Math.max(0,templates-1);i++;}
  else if(body[i]==='|'&&!links&&!templates){add(i);start=i+1;}
 }
 add(body.length);return fields;
}
export function parseVoyageListings(markup: unknown,point: MapPoint,title: string): MappedPlace[]{
 const result=[];
 for(const match of String(markup||'').matchAll(/\{\{\s*(see|do|listing)\s*\|([\s\S]*?)\}\}/gi)){
  const fields=listingFields(match[2]);
  const kind=match[1].toLowerCase()==='listing'?fields.type:match[1].toLowerCase();
  if(!['see','do'].includes(kind))continue;
  const name=strip(fields.name).slice(0,160),p=coordinate(fields.lat,fields.long||fields.lon);
  if(!name||/^\[\[[^\]|]+#Q\d+\]\]$/.test(fields.name||'')||/\[\[|\]\]|\{\{|\}\}|#Q\d+/.test(name)||!p||distanceKm(point,p)>25)continue;
  if(/\b(?:closed permanently|permanently closed|defunct|demolished)\b/i.test(fields.content||''))continue;
  const source='https://en.wikivoyage.org/wiki/'+encodeURIComponent(title.replace(/ /g,'_'));
  result.push({id:'voyage:'+createHash('sha256').update(title+'|'+name).digest('hex').slice(0,20),name,latitude:p.lat,longitude:p.lng,address:strip(fields.address).slice(0,180),kind:kind==='see'?'attraction':'activity',summary:'',source:'Wikivoyage',guideUrl:source,website:safeLink(fields.url)||source,wikidata:/^Q\d+$/.test(fields.wikidata||'')?fields.wikidata:undefined,landmark:true,admission:'unknown',rating:null,guideListing:true});
 }
 return result;
}
export async function voyageAttractions(city: unknown,point: MapPoint,fetchImpl: typeof fetch=fetch){
 if(typeof city!=='string'||!city.trim()||city.length>100)return [];
 const params=new URLSearchParams({action:'query',titles:city,redirects:'1',prop:'revisions|coordinates',rvprop:'content',rvslots:'main',format:'json',formatversion:'2'});
 const options = {headers:{'User-Agent':'WanderWhiz/1.0 (travel guide; https://wander-liard.vercel.app)'}, redirect:'error'} as const;
 const wiki = (query: URLSearchParams, timeoutMs: number) =>
  providerJson<VoyageResponse>('https://en.wikivoyage.org/w/api.php?'+query, options, {fetchImpl, timeoutMs});
 const data=await wiki(params,6500).catch(() => null);
 const page=data?.query?.pages?.[0];
 if(!page||page.missing||page.ns!==0)return [];
 const coord=coordinate(page.coordinates?.[0]?.lat,page.coordinates?.[0]?.lon);
 if(coord&&distanceKm(point,coord)>30)return [];
 const rows=parseVoyageListings(page.revisions?.[0]?.slots?.main?.content,point,page.title);
 // Large cities often keep their sights in district subpages.
 if(rows.length<8){
  try{
   const q=new URLSearchParams({action:'query',generator:'allpages',gapprefix:page.title+'/',gapnamespace:'0',gaplimit:'12',prop:'revisions',rvprop:'content',rvslots:'main',format:'json',formatversion:'2'});
   const d=await wiki(q,4500);
   for(const child of d.query?.pages||[]){if(child.ns===0&&child.title.startsWith(page.title+'/'))rows.push(...parseVoyageListings(child.revisions?.[0]?.slots?.main?.content,point,child.title));}
  }catch{}
 }
 return rows.slice(0,40);
}
