// A manually verified sample of public event facts, not a live source.
// No third-party descriptions, images, endpoints or keys are used.
import {distanceKm} from '../../src/utils/discovery.mjs';
import type {EventBatch,EventRange,FoundEvent} from './providers.mts';

export const jakartaSnapshotName='Jakarta official calendar (curated snapshot)';
const centre={lat:-6.2088,lng:106.8456};
const snapshot=[
 // Confirmed both by Enjoy Jakarta's specific listing and the city government's
 // location-by-location schedule (not the aggregate date of all markets).
 {id:'ancol-christmas-market-2026',title:'Christmas Market',venue:'Pasar Seni Ancol',category:'Market',
  start:'2026-12-05',end:'2027-01-03',url:'https://www.jakarta.go.id/natal/kegiatan/christmas-market/'},
 {id:'festival-melawai-ceria-2026',title:'Festival Melawai Ceria',venue:'Pasaraya Blok M',category:'Festival',
  start:'2026-12-19',end:'2026-12-20',url:'https://www.jakarta.go.id/natal/kegiatan/natal-jakarta-melawai-ceria/'},
 {id:'isekai-run-vol4-2026',title:'Isekai Run Vol.4',venue:'Lagoon Beach, Ancol',category:'Sport',
  start:'2026-12-20',end:'2026-12-20',url:'https://5centuries.jakarta.go.id/events/isekai-run-vol4'},
] as const;
const caution='Selected listing verified 14 December 2026, not a live feed. Check daily hours and admission on the official event page.';
const matching=(r:EventRange)=>snapshot.filter(e=>e.start<=r.to&&e.end>=r.from);
export function isJakartaSnapshotRange(r:EventRange){
 const name=r.city.split(/[,，]/u)[0].trim();
 return r.country==='ID'&&r.zone==='Asia/Jakarta'&&/^(?:jakarta|dki jakarta|雅加达)$/iu.test(name)&&
  distanceKm(r.point,centre)<=30&&matching(r).length>0;
}
export async function jakartaSnapshot(r:EventRange):Promise<EventBatch>{
 const events:FoundEvent[]=isJakartaSnapshotRange(r)?matching(r).map(({id,...e})=>({
  ...e,id:'jakarta-snapshot:'+id,source:jakartaSnapshotName,cost:'unknown',price:'',
  image:null,imageCredit:'',caution,
 })):[];
 return {events,partial:false,limitedScope:true};
}
