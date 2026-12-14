import {publicHolidays} from '../../src/utils/publicHolidays.ts';
import type {Holiday} from '../../src/utils/holidays/types.ts';
import {createCatalogueCache} from '../catalogue-cache.mts';
import {collectEvents,planEventSources,validateEvents} from './providers.mts';
import type {EventsResult} from './providers.mts';

// The site and every provider share this single read-only Events entry point.
type EventCalendar=EventsResult & {holidays:Holiday[]};
const cache=createCatalogueCache<EventCalendar>();
export async function discoverEvents(q:Record<string,unknown>):Promise<EventCalendar>{
 const r=validateEvents(q),key='events:v3:'+JSON.stringify([r.city,r.country,r.zone,r.point.lat.toFixed(2),r.point.lng.toFixed(2),r.from,r.to]);
 return cache.get(key,{
  freshMs:300_000,staleMs:600_000,degradedMs:30_000,
  refreshDegradedCooldownMs:q.refresh==='1'?5000:undefined,
  canStore:value=>!value.partial&&!(value.coverage==='single-source'&&!value.events.length),
  fallback:value=>({...value,partial:true,stale:true}),
 },async()=>{
 const jobs=planEventSources(r);
 const settled=await Promise.allSettled(jobs.map(job=>Promise.resolve().then(job.run)));
 const sources=jobs.filter((_,i)=>settled[i].status==='fulfilled').map(job=>job.name);
 if(!sources.length)throw Object.assign(Error('Connected event sources are temporarily unavailable.'),{status:503});
 const rows=settled.flatMap(x=>x.status==='fulfilled'?(Array.isArray(x.value)?x.value:x.value.events):[]);
 const result=collectEvents(rows);
 const sourceCounts: Record<string,number>={};for(const e of result.events)sourceCounts[e.source]=(sourceCounts[e.source]||0)+1;
 return {...result,holidays:publicHolidays({name:r.city,country:r.country,zone:r.zone},r.from,r.to),truncated:result.truncated||settled.some(x=>x.status==='fulfilled'&&!Array.isArray(x.value)&&x.value.truncated===true),sources,sourceCounts,...(settled.some(x=>x.status==='fulfilled'&&!Array.isArray(x.value)&&x.value.limitedScope===true)?{limitedScope:true}:{}),retrievedAt:new Date().toISOString(),...(jobs.length===1?{coverage:'single-source' as const}:{}),partial:sources.length!==jobs.length||settled.some(x=>x.status==='fulfilled'&&!Array.isArray(x.value)&&x.value.partial===true)};
 });}
