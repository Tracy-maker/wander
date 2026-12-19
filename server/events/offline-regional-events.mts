import {verifiedSchedule,verifiedScheduleDates} from '../../src/utils/eventHours.ts';
import {distanceKm} from '../../src/utils/discovery.mjs';
import {localDate} from '../../src/utils/eventCities.mjs';
import type {EventBatch,EventRange,FoundEvent} from './providers.mts';

type OfflineEvent={id:string;city:string;aliases?:string[];date:string;lat:number;lng:number;title:string;venue?:string;address:string;
 category:string;publisher:string;verifiedSchedule?:unknown;updatedOn?:string;url:string};
type Snapshot={country:string;zone:string;checkedOn:string;expiresOn:string;events:OfflineEvent[]};
type Bounds={south:number;west:number;north:number;east:number};
type Matching={kind:'geographic';bounds:readonly Bounds[]};
function validPoint(lat:number,lng:number){
 return Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
}
function inside(bounds:Bounds,lat:number,lng:number){
 if(!validPoint(bounds.south,bounds.west)||!validPoint(bounds.north,bounds.east)
    ||bounds.south>=bounds.north||bounds.west===bounds.east
    ||lat<bounds.south||lat>bounds.north)return false;
 // A box spanning the antimeridian may use west > east.
 return bounds.west<bounds.east?lng>=bounds.west&&lng<=bounds.east:lng>=bounds.west||lng<=bounds.east;
}
const cityKey=(name:string)=>name.split(/[,，]/u)[0].normalize('NFD').replace(/\p{Mark}/gu,'').trim().toLowerCase();
const empty=():EventBatch=>({events:[],partial:false,limitedScope:true});

/** Geography-first matching is opt-in and restricted to publisher coverage declared in code. No HTTP. */
export function offlineRegionalEvents(snapshot:Snapshot,config:{
 id:string;name:string;credits:(row:OfflineEvent)=>string;publisherLink:boolean;matching?:Matching;
}){
 const matches=config.matching;
 const areas=matches?.bounds.map(bounds=>({
  bounds,
  records:snapshot.events.filter(row=>validPoint(row.lat,row.lng)&&inside(bounds,row.lat,row.lng)),
 }));
 const locations=new Map<string,OfflineEvent[]>();
 if(!matches)for(const row of snapshot.events){
  for(const key of new Set([row.city,...(row.aliases??[])].map(cityKey))){
   const entries=locations.get(key)||[];
   entries.push(row);locations.set(key,entries);
  }
 }
 return (range:EventRange,now=new Date()):EventBatch=>{
  if(range.country!==snapshot.country||range.zone!==snapshot.zone)return empty();
  const today=localDate(range.zone,now);
  if(today<snapshot.checkedOn||today>snapshot.expiresOn)return empty();
  const {lat,lng}=range.point;
  if(!validPoint(lat,lng))return empty();
  const eligible=areas
   ? [...new Set(areas.filter(area=>inside(area.bounds,lat,lng)).flatMap(area=>area.records))]
   : locations.get(cityKey(range.city))??[];
  const events:FoundEvent[]=eligible.flatMap(row=>{
   if(!validPoint(row.lat,row.lng)||distanceKm(range.point,{lat:row.lat,lng:row.lng})>15)return [];
   const schedule=verifiedSchedule(row.verifiedSchedule);
   if(row.verifiedSchedule!==undefined&&(!schedule||schedule.zone!==range.zone||schedule.from!==row.date||schedule.checkedOn>today||!row.venue?.trim()||
     !verifiedScheduleDates(schedule,today>range.from?today:range.from,range.to).length))return [];
   if(!schedule&&(row.date<today||row.date<range.from||row.date>range.to))return [];
   return [{id:config.id+':'+row.id,title:row.title,start:row.date,end:schedule?.to??row.date,...(schedule?{verifiedSchedule:schedule,listedDates:verifiedScheduleDates(schedule)}:{}),venue:row.venue??row.address,
    address:row.address,latitude:row.lat,longitude:row.lng,category:row.category,cost:'unknown',price:'',
    url:config.publisherLink?'':row.url,...(config.publisherLink?{publisherWebsite:row.url}:{}),
    source:config.name,image:null,imageCredit:'',caution:config.credits(row)}];
  });
  return {...empty(),events};
 };
}
