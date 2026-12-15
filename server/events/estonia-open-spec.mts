import {distanceKm} from '../../src/utils/discovery.mjs';
import type {EventRange,FoundEvent} from './providers.mts';
import {readCatalogueObject} from './open-event-catalogue.mts';
import type {CatalogueRow,CatalogueSource} from './open-event-catalogue.mts';

export const estoniaOpenName='Visit Estonia (open-data snapshot)';
export const estoniaDataset='https://andmed.eesti.ee/datasets/turismitoodete-ja-teenuste-andmed-puhkaeestis.ee-ja-visitestonia.com-eesti-riiklikus-turismiinfosusteemis';
export const estoniaLicense='https://creativecommons.org/licenses/by/4.0/';
export const estoniaCatalogue:CatalogueSource={
 endpoint:'https://andmed.eesti.ee/api/v2/datasets/fb0052bc-1d2f-42e8-8399-5299ac756832/files/81d9b579-2863-4321-8d42-3da44b7184d6?page=1&limit=900',
 maxRows:900,maxBytes:2_000_000,
 extract(payload){
  const {data,metadata}=readCatalogueObject(payload);
  if(!Array.isArray(data))throw Error('Estonia catalogue row schema changed');
  const {total}=readCatalogueObject(metadata);
  return {rows:data,total:typeof total==='number'?total:NaN};
 },
};
const cities={
 Tallinn:{lat:59.4370,lng:24.7536,addresses:/^(?:tallinn|tallinna linn)$/iu},
 Tartu:{lat:58.3780,lng:26.7290,addresses:/^(?:tartu|tartu linn)$/iu},
} as const;
type City=keyof typeof cities;
const clean=(v:unknown)=>typeof v==='string'?v.normalize('NFC').trim().replace(/\s+/gu,' '):'';
const date=(v:string)=>{
 const m=/^(\d\d)\.(\d\d)\.(\d{4})$/.exec(v);
 if(!m)return '';
 const s=m[3]+'-'+m[2]+'-'+m[1],epoch=Date.parse(s+'T00:00:00Z');
 return Number.isFinite(epoch)&&new Date(epoch).toISOString().slice(0,10)===s?s:'';
};
function organizer(v:unknown){
 try{
  const u=new URL(clean(v));
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port)return '';
  return [u.hostname.replace(/^www\./,'').toLowerCase(),u.pathname.replace(/\/+$/,'')||'/'].join('');
 }catch{return '';}
}
export function estoniaTargetCity(r:EventRange):City|undefined{
 if(r.country!=='EE'||r.zone!=='Europe/Tallinn')return;
 const name=r.city.split(/[,，]/u)[0].trim().toLowerCase();
 return (Object.keys(cities) as City[]).find(c=>c.toLowerCase()===name&&distanceKm(r.point,cities[c])<=25);
}
type Approval={city:City;title:string;start:string;end:string;venue:string;category:string;url:string;id:string};
// Reviewed ranges confirmed open each day on the organisers' pages. No blanket
// assumption that other multi-day ranges run every day.
const approvals:readonly Approval[]=[
 {city:'Tallinn',title:'Tallinna Jõuluturg',start:'2026-11-20',end:'2027-01-06',venue:'Raekoja plats, Tallinn',category:'Market',url:'https://christmasmarket.ee/en/',id:'tallinn-christmas-market-2026'},
 {city:'Tartu',title:'Tartu jõululinn',start:'2026-11-29',end:'2027-01-10',venue:'Raekoja plats, Tartu',category:'Festival',url:'https://tartukorraldab.ee/joululinn/uldinfo/',id:'tartu-christmas-city-2026'},
];
export type EstoniaSnapshotRow={city:City;event:FoundEvent};
export function stageEstoniaEvents(rows:CatalogueRow[]){
 const seen=new Set<string>();
 const candidates=new Map<City,number>();
 const staged:EstoniaSnapshotRow[]=[];
 for(const row of rows){
  const title=clean(row['Turismiobjekti nimi']),address=clean(row['Objekti aadress']);
  const city=(Object.keys(cities) as City[]).find(c=>address.split(',').some(part=>cities[c].addresses.test(part.trim())));
  const dates=clean(row['Ürituse toimumisaeg']).split(/\s*[-–]\s*/u);
  const start=date(dates[0]||''),end=date(dates[1]??dates[0]??'');
  const hostPath=organizer(row['Turismiobjekti koduleht']);
  if(!city||!title||title.length>160||!start||!end||end<start||dates.length>2||!hostPath||clean(row.Kategooria)!=='Üritused')continue;
  const key=JSON.stringify([city,title,start,end,hostPath]);
  if(seen.has(key))continue;
  seen.add(key);
  candidates.set(city,(candidates.get(city)||0)+1);
  const a=approvals.find(v=>v.city===city&&v.title===title&&v.start===start&&v.end===end&&
   (hostPath===organizer(v.url)||(v.id==='tallinn-christmas-market-2026'&&hostPath==='christmasmarket.ee/')));
  if(!a)continue;
  staged.push({city,event:{id:'estonia-open:'+a.id,title:a.title,start,end,venue:a.venue,category:a.category,url:a.url,
   source:estoniaOpenName,cost:'unknown',price:'',image:null,imageCredit:'',
   caution:'Visit Estonia monthly open-data snapshot (CC BY 4.0), selected and normalised. Check current hours and admission on the organiser’s site.'}});
 }
 if(staged.length!==approvals.length)throw Error('Reviewed Estonia listing missing or changed; do not replace the previous snapshot');
 return {source:estoniaDataset,license:estoniaLicense,sourceRows:rows.length,candidateCities:Object.fromEntries(candidates),
  events:staged.sort((a,b)=>a.city.localeCompare(b.city)||a.event.start.localeCompare(b.event.start))};
}
