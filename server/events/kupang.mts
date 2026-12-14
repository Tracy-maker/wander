import {distanceKm} from '../../src/utils/discovery.mjs';
import type {EventBatch,EventRange,FoundEvent} from './providers.mts';

export const kupangSnapshotName='East Nusa Tenggara government (curated snapshot)';
const centre={lat:-10.1772,lng:123.6070};
// The 14 December account quotes the organising committee and confirms the
// 12–19 December run and the venue, superseding earlier prospective dates.
const festival:FoundEvent={
 id:'kupang-snapshot:pameran-digital-umkm-2026',
 title:'Pameran Digital Pembangunan dan Festival UMKM',
 start:'2026-12-12',end:'2026-12-19',venue:'Alun-Alun Kota Kupang',category:'Festival',
 url:'https://distankp.nttprov.go.id/dinas-pertanian-pamerkan-deroma/',
 source:kupangSnapshotName,cost:'unknown',price:'',image:null,imageCredit:'',
 caution:'Selected listing, not a live feed. Check programme hours and admission on the official page.',
};
const weaving:FoundEvent={
 id:'kupang-snapshot:ntt-bertenun-2026',title:'NTT Bertenun 2026',
 start:'2026-12-18',end:'2026-12-18',venue:'Kampung Seni Flobamorata, Kupang',category:'Festival',
 url:'https://www.disparekraf.nttprov.go.id/berita/meriahkan-hut-ke-68-provinsi-ntt-pemprov-gelar-ntt-bertenun-2026-di-kampung-seni-flobamorata-hadirkan-lomba-berhadiah-total-rp18-juta-hingga-klinik-hki',
 source:kupangSnapshotName,cost:'unknown',price:'',image:null,imageCredit:'',
 caution:'Selected listing, not a live feed. Check programme hours and admission on the official page.',
};
const matching=(r:EventRange)=>[festival,weaving].filter(e=>r.from<=e.end&&r.to>=e.start);
export function isKupangSnapshotRange(r:EventRange){
 const name=r.city.split(/[,，]/u)[0].trim();
 return r.country==='ID'&&r.zone==='Asia/Makassar'&&/^(?:kupang|kota kupang|古邦)$/iu.test(name)&&
  distanceKm(r.point,centre)<=22&&matching(r).length>0;
}
export async function kupangSnapshot(r:EventRange):Promise<EventBatch>{
 return {events:isKupangSnapshotRange(r)?matching(r).map(e=>({...e})):[],partial:false,limitedScope:true};
}
