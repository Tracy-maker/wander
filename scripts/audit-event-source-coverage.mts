/**
 * Offline inventory of sources the existing Agenda gateway would attempt.
 * Never execute provider jobs or follow directory links from this script.
 */
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {planEventSources,validateEvents} from '../server/events/providers.mts';
import {eventRegion,routeEventProviders} from '../server/events/regions.mts';
import {EVENT_CITIES,addDays,normalizeEventCity} from '../src/utils/eventCities.mjs';
import type {EventCity} from '../src/utils/eventCities.mjs';
import {kualaLumpurAgendaSources,linkedLocalCalendar,singaporeAgendaSources} from '../src/utils/regionalEventCalendars.ts';

// Explicit examples outside the built-in city catalogue, not an exhaustive
// country list. Country metadata is not guessed from shared time zones.
const samples:EventCity[]=[
 {name:'Jakarta',country:'ID',zone:'Asia/Jakarta',lat:-6.2088,lng:106.8456},
 {name:'Denpasar',country:'ID',zone:'Asia/Makassar',lat:-8.6500,lng:115.2167},
 {name:'Hanoi',country:'VN',zone:'Asia/Bangkok',lat:21.0278,lng:105.8342},
 {name:'Manila',country:'PH',zone:'Asia/Manila',lat:14.5995,lng:120.9842},
 {name:'Doha',country:'QA',zone:'Asia/Qatar',lat:25.2854,lng:51.5310},
 {name:'Marrakech',country:'MA',zone:'Africa/Casablanca',lat:31.6295,lng:-7.9811},
 {name:'São Paulo',country:'BR',zone:'America/Sao_Paulo',lat:-23.5505,lng:-46.6333},
 {name:'Bogotá',country:'CO',zone:'America/Bogota',lat:4.7110,lng:-74.0721},
 {name:'Buenos Aires',country:'AR',zone:'America/Argentina/Buenos_Aires',lat:-34.6037,lng:-58.3816},
 {name:'Santiago',country:'CL',zone:'America/Santiago',lat:-33.4489,lng:-70.6693},
 {name:'Suva',country:'FJ',zone:'Pacific/Fiji',lat:-18.1248,lng:178.4501},
 {name:'Port Vila',country:'VU',zone:'Pacific/Efate',lat:-17.7333,lng:168.3273},
];
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
const cityKey=(city:EventCity)=>city.name.split(/[,，]/u)[0].trim().normalize('NFKC').toLowerCase();
function directoriesFor(city:EventCity){
 const directories=city.country==='SG'&&city.zone==='Asia/Singapore'?singaporeAgendaSources:
  city.country==='MY'&&city.zone==='Asia/Kuala_Lumpur'&&cityKey(city)==='kuala lumpur'?kualaLumpurAgendaSources:
  [linkedLocalCalendar(city)].filter(x=>x!==undefined);
 return directories.map(x=>({label:x.label,url:x.url,status:'link-only-directory' as const}));
}
function validateStart(start:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(Date.parse(start))||
  new Date(start+'T00:00:00Z').toISOString().slice(0,10)!==start||start<'1900-01-01'||start>'9998-12-31')
  throw Error('Expected --start YYYY-MM-DD (1900–9998).');
 return start;
}
const caveats=[
 'This is an offline source-routing inventory, not a measurement of event availability, provider health, or city/country completeness.',
 'No provider jobs, directory requests, or live probes are run. A planned provider is a connector the gateway would attempt, not a confirmed listing.',
 'A linked directory is a click-through registry entry, not an ingested feed. It can coexist with a separately configured provider in the same city.',
 'Optional keyed providers are intentionally off. Missing or empty sources never mean that a city has no events.',
] as const;

export function buildEventSourceCoverage(start:string,cities?:readonly EventCity[]){
 const from=validateStart(start),to=addDays(from,30);
 const local=EVENT_CITIES.map(normalizeEventCity).filter((x):x is EventCity=>x!==null);
 const unique=new Map<string,EventCity>();
 for(const city of (cities??[...local,...samples])){
  const key=cityKey(city)+'|'+city.country;
  unique.set(key,city);
 }
 const rows=[...unique.values()].sort((a,b)=>order(a.country,b.country)||order(a.name,b.name)).map(city=>{
  const range=validateEvents({city:city.name,country:city.country,zone:city.zone,lat:city.lat,lng:city.lng,from,to});
  const providerOrder=routeEventProviders(city.country,city.zone);
  // The real planner selects active adapters and their geographical/date scope.
  // Supplying a blank environment prevents secrets from changing audit results.
  const plannedProviders=planEventSources(range,{}).map(job=>job.name);
  const fallbackOnly=plannedProviders.length===1&&plannedProviders[0]==='Ticket Fairy';
  const directories=directoriesFor(city);
  return {city:city.name,country:city.country||null,zone:city.zone,region:eventRegion(city.country,city.zone),
   providerOrder,plannedProviders,directories,
   tier:fallbackOnly?'global-fallback-only' as const:plannedProviders.length?'additional-source-planned' as const:'no-source-planned' as const};
 });
 const countries=[...new Set(rows.flatMap(r=>r.country?[r.country]:[]))].sort(order);
 const gaps=rows.filter(r=>r.tier!=='additional-source-planned'&&r.directories.length>0);
 const countrySummary=countries.map(country=>{
  const entries=rows.filter(r=>r.country===country);
  return {country,sampledCities:entries.length,globalFallbackOnly:entries.filter(r=>r.tier==='global-fallback-only').length,
   linkOnlyGapCandidates:entries.filter(r=>gaps.includes(r)).length};
 });
 return {version:1,mode:'offline-source-routing-inventory',window:{from,to},
  scope:cities?'explicit test sample':'built-in Agenda catalogue plus explicitly identified sample destinations',
  totals:{sampledCities:rows.length,sampledCountries:countries.length,unresolvedCountry:rows.filter(r=>r.country===null).length,
   globalFallbackOnly:rows.filter(r=>r.tier==='global-fallback-only').length,
   additionalSourcePlanned:rows.filter(r=>r.tier==='additional-source-planned').length,
   noSourcePlanned:rows.filter(r=>r.tier==='no-source-planned').length,
   linkOnlyGapCandidates:gaps.length},
  countries,countrySummary,
  linkOnlyGapCandidates:gaps.map(({city,country,directories})=>({city,country,directories})),
  rows,caveats};
}

const escapeCell=(value:string)=>value.replaceAll('|','\\|').replaceAll('\n',' ');
export function formatEventSourceCoverage(report:ReturnType<typeof buildEventSourceCoverage>){
 const {totals,window}=report;
 return [
  '## Agenda events source coverage (offline audit)','',
  'Planner window: **'+window.from+' to '+window.to+'**. Scope: '+report.scope+'.','',
  '- '+totals.sampledCities+' sampled cities across '+totals.sampledCountries+' identified countries/territories; '+totals.unresolvedCountry+' city entries have no country code.',
  '- '+totals.globalFallbackOnly+' with only the global fallback; '+totals.additionalSourcePlanned+' with an additional source planned; '+totals.noSourcePlanned+' with no source planned.',
  '- '+totals.linkOnlyGapCandidates+' candidate city gaps with a linked directory and no additional ingested provider planned.','',
  ...report.caveats.map(line=>'- '+line),'',
  '### Candidate source gaps (not a claim of no events)','',
  '| City | Country | Directory (not ingested) |','|---|---|---|',
  ...report.linkOnlyGapCandidates.map(row=>'| '+escapeCell(row.city)+' | '+(row.country||'unknown')+' | '+
   row.directories.map(x=>'['+escapeCell(x.label).replaceAll(']','\\]')+']('+x.url+')').join(', ')+' |'),'',
  '### Sampled countries/territories','',
  '| Code | Sample cities | Global fallback only | Linked-directory gap candidates |','|---|---:|---:|---:|',
  ...report.countrySummary.map(row=>'| '+row.country+' | '+row.sampledCities+' | '+row.globalFallbackOnly+' | '+row.linkOnlyGapCandidates+' |'),'',
 ].join('\n');
}

export function eventAuditArgs(args:readonly string[],today=new Date().toISOString().slice(0,10)){
 let start=today,format='json';
 for(let i=0;i<args.length;i++){
  const key=args[i],value=args[++i];
  if(key==='--start'&&value)start=validateStart(value);
  else if(key==='--format'&&(value==='json'||value==='markdown'))format=value;
  else throw Error('Usage: node scripts/audit-event-source-coverage.mts [--start YYYY-MM-DD] [--format json|markdown]');
 }
 return {start,format};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const {start,format}=eventAuditArgs(process.argv.slice(2));
  const report=buildEventSourceCoverage(start);
  console.log(format==='markdown'?formatEventSourceCoverage(report):JSON.stringify(report,null,2));
 }catch(error){console.error(error instanceof Error?error.message:String(error));process.exitCode=2;}
}
