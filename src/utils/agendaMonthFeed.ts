import {validDay} from './tripPlan.mjs';
import {verifiedSchedule} from './eventHours.ts';
import type {EventFeed,EventListing} from './eventCities.mjs';

export type AgendaMonthFeed=EventFeed & {
 range:string;
 loading:boolean;
 error:boolean;
 refreshing?:boolean;
 retryFailed?:boolean;
 failure?:'timeout'|'throttled'|'source-throttled';
};

function pending(range:string):AgendaMonthFeed{
 return {range,loading:true,events:[],error:false};
}

// A retry can keep this month's evidence. A new month never inherits it.
function hasSnapshot(feed:AgendaMonthFeed,range:string):boolean{
 return feed.range===range && (feed.events.length>0||feed.partial===true||feed.quotaLimited===true||feed.stale===true||feed.coverage==='single-source');
}

export function agendaFeedForMonth(feed:AgendaMonthFeed,range:string):AgendaMonthFeed{
 return feed.range===range?feed:pending(range);
}

export function startAgendaFeed(feed:AgendaMonthFeed,range:string):AgendaMonthFeed{
 return hasSnapshot(feed,range)?{...feed,refreshing:true,retryFailed:false}:pending(range);
}

export function listingFailure(error:unknown, signal?:AbortSignal):'timeout'|'throttled'|'source-throttled'|undefined{
 const code=(error as {eventFailure?:unknown}|null)?.eventFailure;
 return signal?.aborted&&(signal.reason==='timeout'||signal.reason?.name==='TimeoutError')||code==='timeout'||(error as {name?:unknown}|null)?.name==='TimeoutError'?'timeout':code==='throttled'?'throttled':code==='source-throttled'?'source-throttled':undefined;
}
export function failAgendaFeed(feed:AgendaMonthFeed,range:string,failure?:'timeout'|'throttled'|'source-throttled'):AgendaMonthFeed{
 const {failure:_oldFailure,...snapshot}=feed;
 return hasSnapshot(feed,range)?{...snapshot,refreshing:false,retryFailed:true,...(failure?{failure}:{})}:{range,loading:false,events:[],error:true,...(failure?{failure}:{})};
}

// Listing identity includes actual sessions: a provider may reuse an ID for a
// date range but return distinct sets of published occurrences.
export function agendaListingKey(e:EventListing):string{
 const schedule=verifiedSchedule(e.verifiedSchedule);
 const hours=schedule?[
  schedule.kind,schedule.from,schedule.to,schedule.zone,
  schedule.hours.map(h=>[...h.days].sort().join(',')+':'+h.opens+'-'+h.closes).sort(),
  Object.entries(schedule.exceptions).sort(([a],[b])=>a.localeCompare(b))
 ]:null;
 return JSON.stringify([e.id,e.start,e.end??e.start,[...new Set(Array.isArray(e.listedDates)?e.listedDates.filter(validDay):[])].sort(),e.scheduleUnverified===true,hours]);
}
export function normalizeAgendaFeed(data:EventFeed,first:string,last:string):AgendaMonthFeed{
 const seen=new Set<string>();
 const listings=data.events.filter(e=>{
  if(!e||typeof e.id!=='string'||!e.id.trim()||!validDay(e.start)||typeof e.title!=='string'||!e.title.trim())return false;
  const end=e.end??e.start,key=agendaListingKey(e);
  if(!validDay(end)||end<e.start||end<first||e.start>last||seen.has(key))return false;
  seen.add(key);
  return true;
 });
 const sources=Array.isArray(data.sources)?data.sources.filter(s=>typeof s==='string'&&s.trim()):[];
 const staleSources=Array.isArray(data.staleSources)?data.staleSources.filter(s=>typeof s==='string'&&s.trim()):[];
 return {range:first,loading:false,events:listings,partial:data.partial===true||listings.length!==data.events.length,
  quotaLimited:data.quotaLimited===true,...(data.timedOut===true?{timedOut:true}:{}),...(data.sourceThrottled===true?{sourceThrottled:true}:{}),...(data.sourceUnavailable===true?{sourceUnavailable:true}:{}),stale:data.stale===true,truncated:data.truncated,limitedScope:data.limitedScope===true,coverage:data.coverage==='single-source'?data.coverage:undefined,sources,staleSources,retrievedAt:data.retrievedAt,error:false};
}
