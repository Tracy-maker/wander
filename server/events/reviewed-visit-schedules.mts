import snapshot from './data/reviewed-visit-schedules.json' with {type:'json'};
import {distanceKm} from '../../src/utils/discovery.mjs';
import {localDate} from '../../src/utils/eventCities.mjs';
import {offlineRegionalEvents} from './offline-regional-events.mts';
import type {EventBatch,EventRange} from './providers.mts';

const origins=new Set(['https://www.ngv.vic.gov.au','https://qvm.com.au','https://www.tepapa.govt.nz']);
const hrefOrigin=(s:string)=>{
 try {
  const url=new URL(s);
  return !url.username&&!url.password&&origins.has(url.origin)?url.origin:null;
 } catch {return null;}
};
const sourceName='Reviewed organiser schedules';
const cityKey=(name:string)=>name.split(/[,，]/u)[0].normalize('NFD').replace(/\p{Mark}/gu,'').trim().toLowerCase();
const readers=snapshot.entries.flatMap(row=>{
 const origin=hrefOrigin(row.url);
 if(!origin||origin!==hrefOrigin(row.verifiedSchedule.sourceUrl)||
  row.verifiedSchedule.checkedOn!==snapshot.reviewedOn)return [];
 const {country,verifiedSchedule:{zone}}=row;
 const read=offlineRegionalEvents(
  {country,zone,checkedOn:snapshot.reviewedOn,expiresOn:snapshot.expiresOn,events:[row]},
  {id:'reviewed-organiser',name:sourceName,publisherLink:false,
   credits:()=>row.publisher+' · Opening hours checked '+snapshot.reviewedOn+'. Times can change; check the organiser before visiting.'},
 );
 return [{row,read}];
});

/** Small, expiring evidence snapshot. No per-request reads from organiser sites. */
export function reviewedVisitScheduleProvider(range:EventRange,now=new Date()):{name:string;run:()=>EventBatch}|null {
 const today=localDate(range.zone,now);
 if(today<snapshot.reviewedOn||today>snapshot.expiresOn)return null;
 const eligible=readers.filter(({row})=>
  row.country===range.country&&row.verifiedSchedule.zone===range.zone&&
  [row.city,...(row.aliases??[])].some(city=>cityKey(city)===cityKey(range.city))&&
  distanceKm(range.point,{lat:row.lat,lng:row.lng})<=15&&
  row.verifiedSchedule.from<=range.to&&row.verifiedSchedule.to>=range.from&&row.verifiedSchedule.to>=today
 );
 if(!eligible.length)return null;
 return {name:sourceName,run:()=>({events:eligible.flatMap(({read})=>read(range,now).events),partial:false,limitedScope:true})};
}
