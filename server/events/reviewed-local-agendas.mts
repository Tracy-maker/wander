import snapshot from './data/reviewed-local-agendas.json' with {type:'json'};
import {distanceKm} from '../../src/utils/discovery.mjs';
import {localDate} from '../../src/utils/eventCities.mjs';
import type {EventBatch,EventRange,FoundEvent} from './providers.mts';

export const reviewedLocalAgendaName='Reviewed local agendas';
const cityKey=(name:string)=>name.split(/[,，]/u)[0].normalize('NFD').replace(/\p{Mark}/gu,'').trim().toLowerCase();
const dateOk=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const sourceOrigins=new Set(['https://openagenda.com','https://www.geneve.com']);
type SourceRow=typeof snapshot.entries[number];
function approvedLink(raw:string){
 try{
  const url=new URL(raw);
  return sourceOrigins.has(url.origin)&&!url.username&&!url.password&&url.pathname.includes('/events/')?url.href:'';
 }catch{return '';}
}

// A uniform intake for dated, reviewed listing facts, independent of country.
// The organiser, source update date and licence are mandatory, and no local
// event is inferred from an online directory or an unlisted day.
export function validateReviewedAgenda(entries:SourceRow[],checkedOn:string,expiresOn:string){
 if(!dateOk(checkedOn)||!dateOk(expiresOn)||checkedOn>expiresOn||entries.length>500)throw Error('Invalid reviewed agenda batch');
 const ids=new Set<string>(),keys=new Set<string>();
 return entries.map(row=>{
  const [lat,lng]=row.centre;
  const url=approvedLink(row.url);
  const days=row.listedDates;
  if(!row.id||!row.title.trim()||!row.venue.trim()||!row.publisher.trim()||!cityKey(row.city)||
   !/^[A-Z]{2}$/.test(row.country)||!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng)||Math.abs(lng)>180||
   !dateOk(row.start)||!dateOk(row.end)||!dateOk(row.updatedOn)||row.updatedOn>checkedOn||row.start>row.end||
   !url||(row.evidenceUrl&&!approvedLink(row.evidenceUrl))||
   !['free','paid','unknown'].includes(row.cost)||(row.price&&(row.cost!=='paid'||!/^\d+(?:\.\d{1,2})? [A-Z]{3}$/.test(row.price)))||
   (days&&(!days.length||days[0]!==row.start||days.at(-1)!==row.end||days.some((day,i)=>!dateOk(day)||(i>0&&day<=days[i-1])))))
   throw Error('Invalid reviewed listing: '+row.id);
  // Require a timezone recognised by Intl; no name-based inference.
  new Intl.DateTimeFormat('en',{timeZone:row.zone});
  const key=JSON.stringify([row.country,cityKey(row.city),cityKey(row.title),cityKey(row.venue),row.start]);
  if(ids.has(row.id)||keys.has(key))throw Error('Duplicate reviewed listing: '+row.id);
  ids.add(row.id);keys.add(key);
  return {...row,url};
 });
}
const rows=validateReviewedAgenda(snapshot.entries,snapshot.checkedOn,snapshot.expiresOn);
export function localAgendaBatch(range:EventRange,now=new Date()):EventBatch{
 const events:FoundEvent[]=rows.flatMap(row=>{
  if(row.country!==range.country||row.zone!==range.zone||![row.city,...(row.aliases??[])].some(name=>cityKey(name)===cityKey(range.city))||
   distanceKm(range.point,{lat:row.centre[0],lng:row.centre[1]})>15)return [];
  const today=localDate(row.zone,now);
  if(today<snapshot.checkedOn||today>snapshot.expiresOn||row.end<today||row.end<range.from||row.start>range.to||
   (row.listedDates&&!row.listedDates.some(day=>day>=today&&day>=range.from&&day<=range.to)))return [];
  return [{
   id:'reviewed-local-agendas:'+row.id,title:row.title,start:row.start,end:row.end,venue:row.venue,
   category:row.category,cost:row.cost==='free'||row.cost==='paid'?row.cost:'unknown',
   price:row.price||'',url:row.url,source:reviewedLocalAgendaName,image:null,imageCredit:'',
   ...(row.listedDates?{listedDates:row.listedDates}:{}),
   caution:row.publisher+' · OpenAgenda, Licence Ouverte 2.0 · Source updated '+row.updatedOn+
    '. Dates checked '+snapshot.checkedOn+'. Confirm times and any admission on the organiser’s page.',
  }];
 });
 return {events,partial:false,limitedScope:true};
}
