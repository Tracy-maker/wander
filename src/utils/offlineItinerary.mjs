import {coordinate} from './mapData.mjs';
import {tripDate,validateItinerary} from './pipItinerary.mjs';

const entities={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>entities[char]);
const money=(currency,amount)=>escape(currency)+' '+Number(amount).toLocaleString('en',{maximumFractionDigits:2});
const samePoint=(a,b)=>Math.abs(a.lat-b.lat)<.00001&&Math.abs(a.lng-b.lng)<.00001;
export function offlineTripFilename(destination,start){
 const label=String(destination).normalize('NFKC').trim().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,45)||'trip';
 return `WanderWhiz-${label}-${start}.html`;
}

export function buildOfflineTrip(itinerary,savedPlaces=[]){
 const plan=validateItinerary(itinerary,{allowConfirmedPlaces:true});
 const placeById=new Map(savedPlaces.map(p=>[p.id,p]));
 const days=plan.days.map((day,i)=>
   '<section><h2>Day '+(i+1)+' <span>'+tripDate(plan.startDate,i)+'</span></h2><ol>'+
   day.items.map(item=>{
     const pin=coordinate(item.place?.latitude,item.place?.longitude);
     const saved=pin&&placeById.get(item.place.id),savedPoint=saved&&coordinate(saved.latitude,saved.longitude);
     const address=pin&&savedPoint&&samePoint(pin,savedPoint)?saved.address:null;
     return '<li><h3>'+escape(item.title)+'</h3><p>'+escape(item.time||'Time not set')+' · '+escape(item.category)+'</p>'+
       (pin?'<p><b>Place:</b> '+escape(item.place.name)+'</p>'+(address?'<p><b>Address:</b> '+escape(address)+'</p>':'')+
         '<p><b>Coordinates:</b> '+pin.lat.toFixed(5)+', '+pin.lng.toFixed(5)+'</p>':'<p><b>Location:</b> Not confirmed</p>')+
       (item.estimate===null?'<p>Cost to confirm</p>':'<p>Estimated cost: '+money(plan.currency,item.estimate)+'</p>')+
       '</li>';
   }).join('')+'</ol></section>').join('');
 const notes=[
  ['Accommodation',plan.accommodation],
  ['Transport',plan.transport],
 ].filter(([,value])=>value).map(([label,value])=>'<p><b>'+label+':</b> '+escape(value)+'</p>').join('');
 const html=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escape(plan.name)} | WanderWhiz offline itinerary</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f7f8f4;color:#213a36;font:16px/1.55 system-ui,sans-serif}
main{max-width:740px;margin:auto;padding:26px 18px}h1,h2,h3,p{margin:0 0 6px;overflow-wrap:anywhere}
h1{line-height:1.2;margin-bottom:9px}h2{font-size:20px}h2 span{font-size:14px;font-weight:500}h3{font-size:17px}
header,section{border:1px solid #dce8df;background:white;border-radius:12px;padding:16px;margin-bottom:14px}
aside{margin:0 0 14px;padding:10px 12px;background:#e9f3ee;border-radius:8px}
ol{margin:8px 0 0;padding-left:23px}li+li{margin-top:12px;padding-top:10px;border-top:1px solid #e1e8e4}li p{font-size:14px}
@media print{body{background:white}main{padding:0}li{break-inside:avoid}}
</style></head><body><main>
<header><p>WanderWhiz · Offline itinerary</p><h1>${escape(plan.name)}</h1><p>${escape(plan.destination)} · ${plan.days.length} ${plan.days.length===1?'day':'days'}</p>
<p><b>Planned budget:</b> ${money(plan.currency,plan.budget)}</p>${notes}</header>
<aside>This copy opens without internet. It does not include live updates, maps, or navigation. Confirm transport, conditions, and availability before leaving.</aside>${days}
</main></body></html>`;
 return {html,filename:offlineTripFilename(plan.destination,plan.startDate)};
}

export function downloadOfflineTrip(itinerary,savedPlaces){
 const {html,filename}=buildOfflineTrip(itinerary,savedPlaces);
 const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
 const link=document.createElement('a');
 link.href=url;link.download=filename;
 document.body.append(link);
 try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
}
