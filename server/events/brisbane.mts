import councilSnapshot from './data/brisbane-council-events.json' with {type:'json'};
import {offlineRegionalEvents} from './offline-regional-events.mts';
import {providerJson} from '../provider-reliability.mjs';
import {coordinate,safeLink} from '../../src/utils/mapData.mjs';
import {distanceKm} from '../../src/utils/discovery.mjs';
import {addDays} from '../../src/utils/eventCities.mjs';
import type {EventBatch,EventRange,FoundEvent} from './providers.mts';

export const brisbaneCouncilName='Brisbane City Council';
const boundary={lat:-27.4698,lng:153.0251};
const endpoint='https://data.brisbane.qld.gov.au/api/explore/v2.1/catalog/datasets/brisbane-city-council-events/records';
const localDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Brisbane',year:'numeric',month:'2-digit',day:'2-digit'});
type CouncilEvent={subject?:unknown;start_datetime?:unknown;status?:unknown;venue?:unknown;geolocation?:{lat?:unknown;lon?:unknown};web_link?:unknown;cost?:unknown;primaryeventtype?:unknown;};
const text=(input:unknown,max=160)=>typeof input==='string'?input.trim().slice(0,max):'';
export const isBrisbaneEventRange=(r:EventRange)=>r.country==='AU'&&r.zone==='Australia/Brisbane'&&distanceKm(r.point,boundary)<=30&&/^(brisbane|brisbane city)(?:,|$)/i.test(r.city);
function officialLink(raw:unknown){
 const link=safeLink(raw);if(!link||!link.startsWith('https://'))return null;
 const url=new URL(link);
 if(!['www.brisbane.qld.gov.au','brisbane.qld.gov.au'].includes(url.hostname))return null;
 const params=new URLSearchParams(url.searchParams.get('trumbaEmbed')||'');
 const id=params.get('eventid');
 return id&&/^\d{1,15}$/.test(id)?{id,url:link}:null;
}
export function normalizeBrisbaneCouncil(payload:unknown,r:EventRange):FoundEvent[]{
 if(!isBrisbaneEventRange(r))return [];
 const data=payload as {results?:unknown[]}|null;
 if(!Array.isArray(data?.results))throw Error('Council feed is unavailable');
 return data.results.flatMap((row)=>{
  if(!row||typeof row!=='object')return [];
  const e=row as CouncilEvent,status=text(e.status).toLowerCase(),title=text(e.subject),venue=text(e.venue);
  if(status&&!/^(scheduled|published|confirmed|available|active)$/.test(status))return [];
  const lat=coordinate(e.geolocation?.lat,e.geolocation?.lon),link=officialLink(e.web_link),value=text(e.start_datetime);
  if(!title||!venue||!link||!lat||distanceKm(r.point,lat)>35||!/(Z|[+-]\d\d:\d\d)$/.test(value))return [];
  const when=new Date(value);
  if(!Number.isFinite(when.getTime()))return [];
  const start=localDay.format(when);
  if(start<r.from||start>r.to)return [];
  const raw=text(e.cost),free=/^free(?: event| entry| admission)?[.!]?$/i.test(raw);
  const paid=/^(?:from\s+)?(?:AUD\s*)?\$[1-9]\d*(?:\.\d{1,2})?$/i.test(raw);
  return [{id:'brisbane-council:'+link.id+':'+when.toISOString(),title,start,end:start,venue,category:text(e.primaryeventtype)||'Event',
   cost:free?'free':paid?'paid':'unknown',price:paid?raw:'',latitude:lat.lat,longitude:lat.lng,url:link.url,source:brisbaneCouncilName,image:null,imageCredit:'',
   caution:'Check the council listing for exact times, additional dates and availability.'}];
 });
}
const offlineCouncil=offlineRegionalEvents(councilSnapshot,{
 id:'brisbane-council',name:brisbaneCouncilName,publisherLink:false,
 credits:()=> 'Brisbane City Council · CC BY 4.0 · Offline backup checked '+councilSnapshot.checkedOn+
  '. Confirm latest schedule and booking information on the council site.',
});
export function brisbaneCouncilBackup(range:EventRange,now=new Date()):EventBatch{
 if(!isBrisbaneEventRange(range))return {events:[],partial:true,limitedScope:true};
 const lookup=range.city.split(',')[0].toLowerCase().trim()==='brisbane city'?{...range,city:'Brisbane'}:range;
 return {...offlineCouncil(lookup,now),partial:true};
}

export async function brisbaneCouncilEvents(r:EventRange):Promise<EventBatch>{
 // Start dates only: recurring council entries are individual sessions. Divide
 // the requested month into four bounded queries so early dates cannot consume
 // all results. The returned count is explicitly marked limited when capped.
 const days=Math.round((Date.parse(r.to)-Date.parse(r.from))/86400000)+1;
 const width=Math.max(1,Math.ceil(days/4)),requests:Promise<{results?:unknown[];total_count?:number}>[]=[];
 for(let offset=0;offset<days;offset+=width){
  const from=addDays(r.from,offset),to=addDays(r.from,Math.min(days,offset+width));
  const p=new URLSearchParams({where:"start_datetime >= '"+from+"T00:00:00+10:00' AND start_datetime < '"+to+"T00:00:00+10:00'",
   select:'subject,start_datetime,venue,web_link,geolocation,cost,primaryeventtype,status',order_by:'start_datetime ASC, web_link ASC',limit:'100'});
  requests.push(providerJson(endpoint+'?'+p,{}, {timeoutMs:6800,retryGet:true,retryNetwork:true}));
 }
 const settled=await Promise.allSettled(requests);
 const valid=settled.flatMap(x=>x.status==='fulfilled'&&Array.isArray(x.value?.results)?[x.value]:[]);
 if(!valid.length){
  const backup=brisbaneCouncilBackup(r);
  if(backup.events.length)return backup;
  throw Error('Council calendar is unavailable');
 }
 return {events:valid.flatMap(page=>normalizeBrisbaneCouncil(page,r)),partial:valid.length!==settled.length,
  truncated:valid.some(page=>page.results!.length>=100||(page.total_count??0)>page.results!.length)};
}
