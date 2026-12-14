import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {fromJsonLines} from './operations-report.mts';

const kinds=['place','event'] as const;
const sources=['OpenStreetMap','Wikidata','Wikipedia','Wikivoyage','Ticketmaster','Ticket Fairy','Headliner','Live Music Locator','Joino','Tripadvisor','Visit Victoria tourism guide','other'] as const;
type Kind=typeof kinds[number];
type Source=typeof sources[number];
type Metrics={records:number;complete:number;invalidCoordinates:number;missingLocation:number;missingOrInvalidTimestamp:number;missingOrUnrecognizedSource:number;missingOrInvalidEndDate:number;expired:number;duplicateRows:number;duplicateAssessable:number};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max=120):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const finite=(v:unknown,low:number,high:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=low&&v<=high;
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const zoned=(v:unknown)=>typeof v==='string'&&day(v.slice(0,10))&&/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));
const normalize=(v:string)=>v.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const bucket=():Metrics=>({records:0,complete:0,invalidCoordinates:0,missingLocation:0,missingOrInvalidTimestamp:0,missingOrUnrecognizedSource:0,missingOrInvalidEndDate:0,expired:0,duplicateRows:0,duplicateAssessable:0});
const knownKind=(v:unknown):v is Kind=>kinds.some(k=>k===v);
const knownSource=(v:unknown):v is Source=>sources.some(s=>s===v);

// Run on a public catalogue sample scoped to one city, not on private travel records.
// asOf is the city's calendar date. End dates are inclusive and already normalized to that city.
export function summarizeCatalogueQuality(rows:readonly unknown[],asOf:string){
 if(!day(asOf))throw Error('Provide a valid city-local as-of date (YYYY-MM-DD).');
 const totals=bucket();
 const byKind={place:bucket(),event:bucket()};
 const bySource:Partial<Record<Source,number>>={};
 const seen=new Set<string>();
 let ignored=0;
 for(const row of rows){
  if(!record(row)||!knownKind(row.kind)){ignored++;continue;}
  const group=[totals,byKind[row.kind]];
  const provenance=knownSource(row.source)?row.source:null;
  if(provenance)bySource[provenance]=(bySource[provenance]??0)+1;
  const coordinates=finite(row.latitude,-90,90)&&finite(row.longitude,-180,180);
  const location=text(row.city)&&typeof row.countryCode==='string'&&/^[A-Z]{2}$/.test(row.countryCode);
  const timestamp=zoned(row.observedAt);
  const validEnd=row.kind!=='event'||(day(row.startDate)&&day(row.endDate)&&row.endDate>=row.startDate);
  const expired=row.kind==='event'&&validEnd&&day(row.endDate)&&row.endDate<asOf;
  // This is an exact normalized sample metric, not a fuzzy merge of potentially distinct venues.
  const start=day(row.startDate)?row.startDate:null;
  const key=text(row.name)&&text(row.city)&&location&&coordinates&&(row.kind==='place'||start!==null)
   ?JSON.stringify([row.kind,normalize(row.name),normalize(row.city),row.countryCode,Number(row.latitude).toFixed(4),Number(row.longitude).toFixed(4),row.kind==='event'?start:null]):null;
  const duplicate=key!==null&&seen.has(key);
  if(key!==null)seen.add(key);
  const complete=text(row.name)&&location&&coordinates&&timestamp&&provenance!==null&&validEnd;
  for(const m of group){
   m.records++;
   if(complete)m.complete++;
   if(!coordinates)m.invalidCoordinates++;
   if(!location)m.missingLocation++;
   if(!timestamp)m.missingOrInvalidTimestamp++;
   if(!provenance)m.missingOrUnrecognizedSource++;
   if(!validEnd)m.missingOrInvalidEndDate++;
   if(expired)m.expired++;
   if(key!==null)m.duplicateAssessable++;
   if(duplicate)m.duplicateRows++;
  }
 }
 const ratios=(m:Metrics)=>({...m,completeness:m.records?m.complete/m.records:null,duplicateRatio:m.duplicateAssessable?m.duplicateRows/m.duplicateAssessable:null});
 return {mode:'operator-supplied public catalogue sample only',asOf,ignored,totals:ratios(totals),byKind:{place:ratios(byKind.place),event:ratios(byKind.event)},bySource};
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 try{
  if(!process.argv[2]||!process.argv[3])throw Error('Usage: node scripts/catalogue-quality-report.mts public-catalogue.jsonl YYYY-MM-DD');
  const source=await readFile(process.argv[2],'utf8');
  console.log(JSON.stringify(summarizeCatalogueQuality(fromJsonLines(source),process.argv[3]),null,2));
 }catch(error){console.error(error instanceof Error?error.message:'Could not read the samples.');process.exitCode=1;}
}
