import {coordinate} from './mapData.mjs';
import {rankPlaces} from './discovery.mjs';
export function admission(value){return value==='free'||value==='paid'?value:'unknown';}
export function admissionFromFee(fee){return fee==='no'?'free':fee==='yes'?'paid':'unknown';}
export function guidePlaces(rows,center,{rating='',sort='free',cost='all',radius=10}={}){
 const ranked=rankPlaces(rows,center,{rating,sort:sort==='free'?'recommended':sort}).filter(p=>p.distance<=radius&&(cost==='all'||admission(p.admission)===cost));
 const order={free:0,unknown:1,paid:2};
 return sort==='free'?ranked.sort((a,b)=>order[admission(a.admission)]-order[admission(b.admission)]):ranked;
}
export function directionsLink(place,mode='walking'){
 const p=coordinate(place.latitude,place.longitude);
 if(!p||!['walking','transit','driving','bicycling'].includes(mode))return null;
 return 'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',destination:p.lat+','+p.lng,travelmode:mode});
}
export function photoSearchLink(place){return 'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:place.name+' '+place.latitude+','+place.longitude});}
