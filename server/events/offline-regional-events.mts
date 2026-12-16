import {distanceKm} from '../../src/utils/discovery.mjs';
import {localDate} from '../../src/utils/eventCities.mjs';
import type {EventBatch,EventRange,FoundEvent} from './providers.mts';

type OfflineEvent={id:string;city:string;aliases?:string[];date:string;lat:number;lng:number;title:string;venue?:string;address:string;
 category:string;publisher:string;updatedOn?:string;url:string};
type Snapshot={country:string;zone:string;checkedOn:string;expiresOn:string;events:OfflineEvent[]};
const cityKey=(name:string)=>name.split(/[,，]/u)[0].normalize('NFD').replace(/\p{Mark}/gu,'').trim().toLowerCase();
const empty=():EventBatch=>({events:[],partial:false,limitedScope:true});

/** Both compile-time sources share exact locality/proximity/date guards. No HTTP. */
export function offlineRegionalEvents(snapshot:Snapshot,config:{
 id:string;name:string;credits:(row:OfflineEvent)=>string;publisherLink:boolean;
}){
 const locations=new Map<string,OfflineEvent[]>();
 for(const row of snapshot.events){
  for(const key of new Set([row.city,...(row.aliases??[])].map(cityKey))){
   const entries=locations.get(key)||[];
   entries.push(row);locations.set(key,entries);
  }
 }
 return (range:EventRange,now=new Date()):EventBatch=>{
  if(range.country!==snapshot.country||range.zone!==snapshot.zone)return empty();
  const today=localDate(range.zone,now);
  if(today<snapshot.checkedOn||today>snapshot.expiresOn)return empty();
  const events:FoundEvent[]=(locations.get(cityKey(range.city))||[]).flatMap(row=>{
   if(row.date<today||row.date<range.from||row.date>range.to||distanceKm(range.point,{lat:row.lat,lng:row.lng})>15)return [];
   return [{id:config.id+':'+row.id,title:row.title,start:row.date,end:row.date,venue:row.venue??row.address,
    address:row.address,latitude:row.lat,longitude:row.lng,category:row.category,cost:'unknown',price:'',
    url:config.publisherLink?'':row.url,...(config.publisherLink?{publisherWebsite:row.url}:{}),
    source:config.name,image:null,imageCredit:'',caution:config.credits(row)}];
  });
  return {...empty(),events};
 };
}
