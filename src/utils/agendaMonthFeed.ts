import {validDay} from './tripPlan.mjs';
import type {EventFeed} from './eventCities.mjs';

export type AgendaMonthFeed=EventFeed & {
 range:string;
 loading:boolean;
 error:boolean;
 refreshing?:boolean;
 retryFailed?:boolean;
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

export function failAgendaFeed(feed:AgendaMonthFeed,range:string):AgendaMonthFeed{
 return hasSnapshot(feed,range)?{...feed,refreshing:false,retryFailed:true}:{range,loading:false,events:[],error:true};
}

export function normalizeAgendaFeed(data:EventFeed,first:string,last:string):AgendaMonthFeed{
 const seen=new Set<string>();
 const listings=data.events.filter(e=>{
  if(!e||typeof e.id!=='string'||!e.id.trim()||!validDay(e.start)||typeof e.title!=='string'||!e.title.trim())return false;
  const end=e.end??e.start,key=JSON.stringify([e.id,e.start,end]);
  if(!validDay(end)||end<e.start||end<first||e.start>last||seen.has(key))return false;
  seen.add(key);
  return true;
 });
 const sources=Array.isArray(data.sources)?data.sources.filter(s=>typeof s==='string'&&s.trim()):[];
 const staleSources=Array.isArray(data.staleSources)?data.staleSources.filter(s=>typeof s==='string'&&s.trim()):[];
 return {range:first,loading:false,events:listings,partial:data.partial===true||listings.length!==data.events.length,
  quotaLimited:data.quotaLimited===true,stale:data.stale===true,truncated:data.truncated,limitedScope:data.limitedScope===true,coverage:data.coverage==='single-source'?data.coverage:undefined,sources,staleSources,retrievedAt:data.retrievedAt,error:false};
}
