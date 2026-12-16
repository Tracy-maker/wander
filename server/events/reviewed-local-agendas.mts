import snapshot from './data/reviewed-local-agendas.json' with {type:'json'};
import {distanceKm} from '../../src/utils/discovery.mjs';
import {localDate} from '../../src/utils/eventCities.mjs';
import type {EventBatch,EventRange,FoundEvent} from './providers.mts';

export const reviewedLocalAgendaName='Reviewed local agendas';
const cityKey=(name:string)=>name.split(/[,，]/u)[0].normalize('NFD').replace(/\p{Mark}/gu,'').trim().toLowerCase();

// Only publish reviewed geographic and date matches. A listing with skipped
// dates can use listedDates; never infer sessions from its first and last date.
export function localAgendaBatch(range:EventRange,now=new Date()):EventBatch{
 const rows=snapshot.entries as (typeof snapshot.entries[number]&{listedDates?:string[]})[];
 const events:FoundEvent[]=rows.flatMap(row=>{
  if(row.country!==range.country||row.zone!==range.zone||![row.city,...(row.aliases??[])].some(name=>cityKey(name)===cityKey(range.city))||
   distanceKm(range.point,{lat:row.centre[0],lng:row.centre[1]})>15)return [];
  const today=localDate(row.zone,now);
  if(today<snapshot.checkedOn||today>snapshot.expiresOn||row.end<range.from||row.start>range.to||
   (row.listedDates&&!row.listedDates.some(day=>day>=range.from&&day<=range.to)))return [];
  const url=new URL(row.url);
  if(!['https://openagenda.com','https://www.geneve.com'].includes(url.origin)||url.username||url.password)return [];
  return [{
   id:'reviewed-local-agendas:'+row.id,title:row.title,start:row.start,end:row.end,venue:row.venue,
   category:row.category,cost:row.cost==='free'||row.cost==='paid'?row.cost:'unknown',
   price:'',url:url.href,source:reviewedLocalAgendaName,image:null,imageCredit:'',
   ...(row.listedDates?{listedDates:row.listedDates}:{}),
   caution:row.publisher+' · OpenAgenda, Licence Ouverte 2.0 · Source updated '+row.updatedOn+
    '. Dates checked '+snapshot.checkedOn+'. Confirm times and any admission on the organiser’s page.',
  }];
 });
 return {events,partial:false,limitedScope:true};
}
