import {agendaHolidayEstimates} from '../../src/utils/agendaHolidayEstimates.ts';
import {localDate} from '../../src/utils/eventCities.mjs';
import {publicHolidays} from '../../src/utils/publicHolidays.ts';
import {validHolidaySubdivision} from '../../src/utils/holidays/ruleEstimates.ts';
import type {Holiday} from '../../src/utils/holidays/types.ts';
import {ProviderHttpFailure} from '../provider-reliability.mjs';
import {createCatalogueCache} from '../catalogue-cache.mts';
import {collectEvents,planEventSources,validateEvents} from './providers.mts';
import type {EventBatch,EventsResult,FoundEvent} from './providers.mts';

// The site and every provider share this single read-only Events entry point.
type FoundBatch=FoundEvent[]|EventBatch;
type EventCalendar=EventsResult & {holidays:Holiday[];holidayEstimates:Holiday[]};
const freshMs=300_000, staleMs=600_000, degradedMs=30_000;
const unavailable=(timedOut=false)=>Object.assign(Error(timedOut?'Event sources timed out.':'Connected event sources are temporarily unavailable.'),{status:503});
const isThrottle=(error:unknown)=>error instanceof ProviderHttpFailure&&error.status===429&&!error.quotaExhausted;
const isTimeout=(error:unknown)=>error instanceof Error&&(error.name==='TimeoutError'||error instanceof ProviderHttpFailure&&error.status===504||['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT'].includes(String((error.cause as {code?:unknown}|undefined)?.code??'')));

export function createEventsService({
 now=()=>Date.now(), plan=planEventSources, maxProviderSnapshots=200,
}: {now?:()=>number;plan?:typeof planEventSources;maxProviderSnapshots?:number}={}){
 const cache=createCatalogueCache<EventsResult>({now});
 const good=new Map<string,{batch:EventBatch;at:number}>();
 return async function discover(q:Record<string,unknown>):Promise<EventCalendar>{
  const r=validateEvents(q),localToday=localDate(r.zone,new Date(now())),key='events:v7:'+JSON.stringify([localToday,r.city,r.country,r.admin??null,r.zone,r.point.lat.toFixed(4),r.point.lng.toFixed(4),r.from,r.to]);
  const result=await cache.get(key,{
   freshMs,staleMs:0,degradedMs,refreshDegradedCooldownMs:q.refresh==='1'?5000:undefined,
   canStore:value=>!value.partial&&!value.truncated&&!(value.coverage==='single-source'&&!value.events.length),
   fallback:value=>({...value,partial:true,stale:true}),
  },async()=>{
   let jobs=plan(r,process.env,new Date(now()));
   const primary=jobs.find(job=>job.name==='Ticketmaster'),complement=jobs.find(job=>job.name==='Ticket Fairy');
   let settled:PromiseSettledResult<FoundBatch>[];
   let skippedComplement=false;
   if(primary&&complement){
    // Regional and independently reviewed sources stay additive. Only the
    // global complement waits for the commissioned primary's result.
    const first=jobs.filter(job=>job!==complement);
    const tasks=first.map(job=>Promise.allSettled([Promise.resolve().then(job.run)]).then(([result])=>result));
    const decision=await tasks[first.indexOf(primary)];
    const value=decision.status==='fulfilled'?decision.value:null;
    const complete=value&&(Array.isArray(value)?value.length>0:!value.partial&&!value.truncated&&value.events.length>0);
    skippedComplement=!!complete;
    jobs=complete?first:[...first,complement];
    settled=await Promise.all(complete?tasks:[...tasks,Promise.allSettled([Promise.resolve().then(complement.run)]).then(([result])=>result)]);
    // Prefer primary evidence for duplicate rows, not an arbitrary completion order.
    const index=jobs.indexOf(primary);
    if(index>0){jobs=[jobs[index],...jobs.filter((_,i)=>i!==index)];settled=[settled[index],...settled.filter((_,i)=>i!==index)];}
   }else settled=await Promise.allSettled(jobs.map(job=>Promise.resolve().then(job.run)));
   const sources:string[]=[],current:EventBatch[]=[],previous:{source:string;batch:EventBatch;at:number}[]=[];
   const timestamp=now();
   const timedOut=settled.filter(result=>result.status==='rejected'&&isTimeout(result.reason)).length;
   const throttleFailures=settled.filter(result=>result.status==='rejected'&&isThrottle(result.reason)).length;
   const unavailableSources=settled.filter(result=>result.status==='rejected'&&!isThrottle(result.reason)&&!isTimeout(result.reason)&&!(result.reason instanceof ProviderHttpFailure&&result.reason.quotaExhausted)).length;
   const quotaFailures=settled.filter(result=>result.status==='rejected'&&result.reason instanceof ProviderHttpFailure&&result.reason.quotaExhausted).length;
   settled.forEach((result,i)=>{
    const source=jobs[i].name;
    const providerKey=JSON.stringify([key,source]);
    if(result.status==='fulfilled'){
     const batch=Array.isArray(result.value)?{events:result.value,partial:false}:result.value;
     sources.push(source);
     current.push(batch);
     // Complete empty is a successful check, not permission to resurrect old events.
     // A partial/truncated response is visible but cannot become a last-known-good snapshot.
     if(!batch.partial&&!batch.truncated){
      good.delete(providerKey);
      if(batch.events.length&&maxProviderSnapshots>0){
       while(good.size>=maxProviderSnapshots)good.delete(good.keys().next().value!);
       good.set(providerKey,{batch:{...batch,events:collectEvents(batch.events).events},at:timestamp});
      }
     }
     return;
    }
    const backup=good.get(providerKey);
    if(!backup)return;
    // Allow for the short aggregate retry cache without extending snapshot lifetime.
    if(timestamp-backup.at>staleMs-degradedMs){good.delete(providerKey);return;}
    previous.push({source,...backup});
   });
   if(!sources.length&&!previous.length&&!quotaFailures){
    if(throttleFailures>0&&throttleFailures===settled.length)throw Object.assign(Error('Event sources are temporarily rate limited.'),{status:429});
    throw unavailable(timedOut>0&&timedOut===settled.length);
   }
   // Prefer current listings in deduplication, never a stale duplicate of a fresh row.
   const all=[...current,...previous.map(fallback=>fallback.batch)];
   const result=collectEvents(all.flatMap(batch=>batch.events));
   const visible=new Set(result.events);
   const showing=previous.filter(fallback=>fallback.batch.events.some(e=>visible.has(e)));
   const staleSources=showing.map(fallback=>fallback.source);
   const oldest=showing.reduce((at,fallback)=>Math.min(at,fallback.at),timestamp);
   const sourceCounts:Record<string,number>={};
   for(const e of result.events)sourceCounts[e.source]=(sourceCounts[e.source]||0)+1;
   return {...result,
    truncated:result.truncated||current.some(batch=>batch.truncated===true),
    sources,sourceCounts,
    ...(quotaFailures>0?{quotaLimited:true}:{}),
    ...(timedOut>0?{timedOut:true}:{}),
    ...(throttleFailures>0?{sourceThrottled:true}:{}),
    ...(unavailableSources>0?{sourceUnavailable:true}:{}),
    ...(skippedComplement||all.some(batch=>batch.limitedScope===true)?{limitedScope:true}:{}),
    retrievedAt:new Date(oldest).toISOString(),...(jobs.length===1?{coverage:'single-source' as const}:{}),
    ...(staleSources.length?{stale:true,staleSources}:{}),
    partial:sources.length!==jobs.length||current.some(batch=>batch.partial===true),
   };
  });
  // Holiday data remains independent of upstream event providers.
  const city={name:r.city,country:r.country,zone:r.zone,holidaySubdivision:validHolidaySubdivision(r.country,q.holidaySubdivision)};
  return {...result,holidays:publicHolidays(city,r.from,r.to),holidayEstimates:agendaHolidayEstimates(city,r.from,r.to)};
 };
}

export const discoverEvents=createEventsService();
