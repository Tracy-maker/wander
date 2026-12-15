import {distanceKm} from '../../src/utils/discovery.mjs';
import type {EventBatch,EventRange,FoundEvent} from './providers.mts';

export const thimphuSnapshotName='Bhutan Broadcasting Service (curated snapshot)';
const date='2026-12-17';
const centre={lat:27.4728,lng:89.6393};
// Venue and attendance arrangements: national broadcaster, quoting the committee.
// Date: Ministry of Home Affairs' 2026 calendar, December page.
// https://www.moha.gov.bt/wp-content/uploads/2025/11/calender-2026.pdf#page=4
const celebration:FoundEvent={
 id:'thimphu-snapshot:119th-national-day-celebration',
 title:'119th National Day celebration',start:date,end:date,
 venue:'Changlimithang Stadium, Thimphu',category:'Festival',cost:'unknown',price:'',
 url:'https://www.bbs.bt/249484/',source:thimphuSnapshotName,image:null,imageCredit:'',
 caution:'Selected listing, not a live feed. Check registration and visitor admission before travelling.',
};
export function isThimphuSnapshotRange(r:EventRange){
 const name=r.city.split(/[,，]/u)[0].trim();
 return r.country==='BT'&&r.zone==='Asia/Thimphu'&&/^(?:thimphu|廷布|ཐིམ་ཕུག)$/iu.test(name)&&
  distanceKm(r.point,centre)<=20&&r.from<=date&&r.to>=date;
}
export async function thimphuSnapshot(r:EventRange):Promise<EventBatch>{
 return {events:isThimphuSnapshotRange(r)?[{...celebration}]:[],partial:false,limitedScope:true};
}
