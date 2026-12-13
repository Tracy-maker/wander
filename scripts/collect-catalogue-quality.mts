import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {discoverEvents, discoverPlaces} from '../server/discovery.mts';
import {addDays, localDate} from '../src/utils/eventCities.mjs';
import {summarizeCatalogueQuality} from './catalogue-quality-report.mts';

// Fixed public city centres only: no visitor search terms or device locations.
const cities = {
 melbourne: {city:'Melbourne',countryCode:'AU',zone:'Australia/Melbourne',lat:-37.8136,lng:144.9631},
 tokyo: {city:'Tokyo',countryCode:'JP',zone:'Asia/Tokyo',lat:35.6762,lng:139.6503},
 osaka: {city:'Osaka',countryCode:'JP',zone:'Asia/Tokyo',lat:34.6937,lng:135.5023},
} as const;
const known = new Map<string, string>([
 ['openstreetmap','OpenStreetMap'], ['openstreetmap · photon search','OpenStreetMap'],
 ['wikidata','Wikidata'], ['wikipedia · nearby landmark article','Wikipedia'],
 ['wikipedia','Wikipedia'], ['ticketmaster','Ticketmaster'], ['ticket fairy','Ticket Fairy'],
 ['headliner','Headliner'], ['live music locator','Live Music Locator'], ['joino','Joino'],
 ['tripadvisor','Tripadvisor'], ['visit victoria tourism guide','Visit Victoria tourism guide'],
]);
const object = (value: unknown): Record<string, unknown> | null =>
 value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const displayName=(value:unknown)=>typeof value==='string' && value.length<=120 ? value : null;
const publicCoordinate=(value:unknown)=>typeof value==='number' && Number.isFinite(value) ? value : null;
const publicDate=(value:unknown)=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
const sourceName = (value: unknown) => typeof value === 'string'
 ? known.get(value.trim().toLowerCase()) : undefined;
const zonedTimestamp = (value: unknown) => typeof value === 'string' &&
 /^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value) &&
 Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value.slice(0, 10)
 ? value : undefined;

// This adapter accepts public catalogue payloads only. Query coverage is not
// proof every venue is inside administrative city boundaries.
export function normalizePublicCatalogue(data: unknown, kind: 'place'|'event', scope: {city: string; countryCode: string}) {
 const row = object(data);
 if (!row) return null;
 const records = kind === 'place' ? row.places : row.events;
 if (!Array.isArray(records)) return null;
 const observedAt = zonedTimestamp(row.retrievedAt);
 const recordsForAudit = records.map(value => {
  const item = object(value);
  if (!item) return null;
  return {
   kind, source:sourceName(item.source), name:displayName(kind === 'place' ? item.name : item.title),
   city:scope.city, countryCode:scope.countryCode, observedAt,
   latitude:publicCoordinate(item.latitude), longitude:publicCoordinate(item.longitude),
   ...(kind === 'event' ? {startDate:publicDate(item.start),endDate:publicDate(item.end)} : {}),
  };
 });
 // Snapshot time is retrieval time, never the provider update time.
 return {recordsForAudit, observedAt:observedAt ?? null,
  degraded: row.stale === true ? 'stale' as const : row.partial === true ? 'partial' as const : 'none' as const,
  truncated:row.truncated===true, providerSourceUpdatedAt:null};
}

type Dependencies = {
 places: (q: Record<string, unknown>) => Promise<unknown>;
 events: (q: Record<string, unknown>) => Promise<unknown>;
 now: () => Date;
 monotonic: () => number;
};
const defaultDependencies: Dependencies = {places:discoverPlaces,events:discoverEvents,now:()=>new Date(),monotonic:()=>performance.now()};

export async function acquirePublicCatalogueSample(
 cityId: string,
 {places,events,now,monotonic}: Dependencies = defaultDependencies,
) {
 if (!Object.prototype.hasOwnProperty.call(cities,cityId)) throw Error('Choose a preset: melbourne, tokyo or osaka.');
 const scope = cities[cityId as keyof typeof cities];
 const catalogueRows: unknown[]=[];
 const startedAt = now();
 const from = localDate(scope.zone, startedAt);
 const to = addDays(from, 2);
 async function inspect(kind: 'place'|'event', load: () => Promise<unknown>) {
  const start = monotonic();
  const elapsedMs = () => Math.max(0,Math.round(monotonic()-start));
  try {
   const normalized = normalizePublicCatalogue(await load(),kind,scope);
   if (normalized) {
    catalogueRows.push(...normalized.recordsForAudit);
    return {kind, outcome:normalized.degraded==='none'?'available':normalized.degraded,
     elapsedMs:elapsedMs(), observedAt:normalized.observedAt, providerSourceUpdatedAt:normalized.providerSourceUpdatedAt,
     truncated:normalized.truncated, quality:summarizeCatalogueQuality(normalized.recordsForAudit,from)};
   }
   return {kind,outcome:'invalid-response',elapsedMs:elapsedMs(),quality:null};
  } catch {
   // Never include error body, URL, provider headers, or records in evidence.
   return {kind,outcome:'unavailable',elapsedMs:elapsedMs(),quality:null};
  }
 }
 const {city,countryCode,zone,lat,lng}=scope;
 const measurements=await Promise.all([
  inspect('place',()=>places({city,lat,lng,type:'attractions',radius:5})),
  inspect('event',()=>events({city,country:countryCode,zone,lat,lng,from,to})),
 ]);
 const summary={schema:'wander.public-catalogue-probe.v1',mode:'one operator-initiated public catalogue observation',
  startedAt:startedAt.toISOString(),city,countryCode,cityLocalEventWindow:{from,to},measurements};
 const operationsRows=measurements.map(m=>({
  service:m.kind==='event'?'Events':'Explore',
  outcome:m.outcome==='available'?'ok':m.outcome==='unavailable'?'unavailable':'unverified',
  elapsedMs:m.elapsedMs,
 }));
 return {summary,catalogueRows,operationsRows};
}
export async function collectPublicCatalogueQuality(city: string, dependencies?: Dependencies) {
 return (await acquirePublicCatalogueSample(city,dependencies)).summary;
}

const jsonl=(rows:readonly unknown[])=>rows.map(row=>JSON.stringify(row)+'\n').join('');

if(process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]){
 try{
  const [city, flag, output, ...extra]=process.argv.slice(2);
  if(!city || extra.length || (flag && (flag!=='--write-samples' || !output)))throw Error('Usage: node scripts/collect-catalogue-quality.mts CITY [--write-samples NEW_DIRECTORY]');
  const {summary,catalogueRows,operationsRows}=await acquirePublicCatalogueSample(city);
  if(output){
   // The path must be new; never clobber a previous catalogue sample.
   await mkdir(output,{mode:0o700});
   await Promise.all([
    writeFile(join(output,'catalogue.jsonl'),jsonl(catalogueRows),{mode:0o600,flag:'wx'}),
    writeFile(join(output,'operations.jsonl'),jsonl(operationsRows),{mode:0o600,flag:'wx'}),
   ]);
  }
  console.log(JSON.stringify(summary,null,2));
 }catch(error){
  console.error(error instanceof Error ? error.message : 'Could not collect catalogue measurements.');
  process.exitCode=1;
 }
}
