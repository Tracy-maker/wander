import snapshot from './data/france-tourism-events.json' with {type:'json'};
import {distanceKm} from '../../src/utils/discovery.mjs';
import {localDate} from '../../src/utils/eventCities.mjs';
import type {EventBatch,EventRange,FoundEvent} from './providers.mts';

export const franceTourismName='DATAtourisme (open-data snapshot)';
const cityKey=(name:string)=>name.split(/[,，]/u)[0].normalize('NFD').replace(/\p{Mark}/gu,'').trim().toLowerCase();
const locations=new Map<string,(typeof snapshot.events)>();
for(const row of snapshot.events){
 const key=cityKey(row.city), entries=locations.get(key)||[];
 entries.push(row);locations.set(key,entries);
}
export function franceTourismBatch(range:EventRange,now=new Date()):EventBatch{
 if(range.country!==snapshot.country||range.zone!==snapshot.zone)return {events:[],partial:false,limitedScope:true};
 const today=localDate(range.zone,now);
 if(today<snapshot.checkedOn||today>snapshot.expiresOn)return {events:[],partial:false,limitedScope:true};
 const events:FoundEvent[]=(locations.get(cityKey(range.city))||[]).flatMap(row=>{
  if(row.date<today||row.date<range.from||row.date>range.to||distanceKm(range.point,{lat:row.lat,lng:row.lng})>15)return [];
  return [{id:'datatourisme:'+row.id,title:row.title,start:row.date,end:row.date,venue:row.address,
   address:row.address,latitude:row.lat,longitude:row.lng,category:row.category,cost:'unknown',price:'',
   url:'',publisherWebsite:row.url,source:franceTourismName,image:null,imageCredit:'',
   caution:row.publisher+' via DATAtourisme · Licence Ouverte 2.0 · Source updated '+row.updatedOn+
    '. Offline snapshot checked '+snapshot.checkedOn+'; confirm changes and admission with the tourist office.'}];
 });
 return {events,partial:false,limitedScope:true};
}
