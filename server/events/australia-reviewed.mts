import snapshot from './data/australia-reviewed-events.json' with {type:'json'};
import {localDate} from '../../src/utils/eventCities.mjs';
import {distanceKm} from '../../src/utils/discovery.mjs';
import type {EventRange,EventBatch,FoundEvent} from './providers.mts';

export const australiaReviewedName='Reviewed Australian event listings';
const dateOk=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const cityKey=(s:string)=>s.split(/[,，]/u)[0].trim().toLowerCase();
const approvedOrigins=new Map([
 ['https://whatson.cityofsydney.nsw.gov.au','/events/'],
 ['https://www.visitperth.com','/events/'],
 ['https://discover.darwin.nt.gov.au','/events/'],
 ['https://www.waterfront.nt.gov.au','/new-year-s-eve-at-darwin-waterfront'],
 ['https://www.magnt.net.au','/2026-telstra-natsiaa-exhibition'],
 ['https://whatson.melbourne.vic.gov.au','/things-to-do/'],
 ['https://whatson.samuseum.sa.gov.au','/curiosity'],
 ['https://www.slsa.sa.gov.au','/events/'],
 ['https://www.museumofbrisbane.com.au','/whats-on/'],
]);
type ReviewSnapshot=typeof snapshot;
export function validateAustralianReviewedSnapshot(data:ReviewSnapshot){
 if(!dateOk(data.checkedOn)||!dateOk(data.expiresOn)||data.expiresOn<data.checkedOn||
   Date.parse(data.expiresOn)-Date.parse(data.checkedOn)>14*86400000||data.cities.length>40)throw Error('Invalid reviewed dates');
 const ids=new Set<string>(),cities=new Set<string>();
 for(const row of data.cities){
  const [lat,lng]=row.centre;
  if(!row.city||cities.has(cityKey(row.city))||!/^AU-[A-Z]{2,3}$/.test(row.admin)||
     !Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng)||Math.abs(lng)>180||row.entries.length>50)throw Error('Invalid reviewed locality');
  new Intl.DateTimeFormat('en',{timeZone:row.zone});
  cities.add(cityKey(row.city));
  for(const e of row.entries){
   const url=new URL(e.url),path=approvedOrigins.get(url.origin)||'';
   if(!/^[a-z0-9-]+$/.test(e.id)||ids.has(e.id)||!e.title.trim()||!e.venue.trim()||!e.publisher.trim()||
    !path||!url.pathname.startsWith(path)||url.username||url.password||url.search||url.hash||
    !['free','paid','unknown'].includes(e.cost)||!e.dates.length||
    e.dates.some((day,i)=>!dateOk(day)||day<data.checkedOn||day>data.expiresOn||(i>0&&day<=e.dates[i-1])))throw Error('Invalid reviewed event '+e.id);
   ids.add(e.id);
  }
 }
 return data;
}
const reviewed=validateAustralianReviewedSnapshot(snapshot);

/** Reviewed public listing facts only. No network scraping, price assumptions or inferred dates.
 * City centres scope the search and are never emitted as venue coordinates. */
export function australiaReviewedBatch(range:EventRange,now=new Date()):EventBatch{
 const empty=():EventBatch=>({events:[],partial:false,limitedScope:true});
 if(range.country!=='AU')return empty();
 const city=reviewed.cities.find(c=>
  (!range.admin||range.admin===c.admin)&&range.zone===c.zone&&
  [c.city,...c.aliases].some(name=>cityKey(range.city)===cityKey(name))&&
  distanceKm(range.point,{lat:c.centre[0],lng:c.centre[1]})<=20);
 if(!city)return empty();
 const today=localDate(city.zone,now);
 if(today<reviewed.checkedOn||today>reviewed.expiresOn)return empty();
 const events:FoundEvent[]=city.entries.flatMap(e=>{
  const dates=e.dates.filter(d=>d>=today&&d>=range.from&&d<=range.to);
  if(!dates.length)return [];
  return [{
   id:'au-reviewed:'+e.id,title:e.title,start:dates[0],end:dates.at(-1)!,
   listedDates:dates,venue:e.venue,category:e.category,cost:e.cost==='free'||e.cost==='paid'?e.cost:'unknown',
   price:'',url:e.url,source:australiaReviewedName,image:null,imageCredit:'',
   caution:e.publisher+' · Listing checked '+reviewed.checkedOn+'. Not a live check; selected published dates only. Confirm times, admission and availability on the original listing.',
  }];
 });
 return {events,partial:false,limitedScope:true};
}
