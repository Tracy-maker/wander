import type {MapPoint} from './discovery.mjs';
import type {ItineraryActivity} from './pipItinerary.mjs';
import type {SavedPlace} from './tripPlan.mjs';
import {coordinate} from './mapData.mjs';
import {tripDate,validateEditableItinerary} from './pipItinerary.mjs';

const entities: Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const escape=(value: unknown)=>String(value??'').replace(/[&<>"']/g,char=>entities[char]);
const money=(currency: string,amount: number)=>escape(currency)+' '+Number(amount).toLocaleString('en',{maximumFractionDigits:2});
const samePoint=(a: MapPoint,b: MapPoint)=>Math.abs(a.lat-b.lat)<.00001&&Math.abs(a.lng-b.lng)<.00001;

// Geographic overview generated from existing confirmed stops only.
// This deliberately contains no map tiles, routes, or unconfirmed coordinates.
function stopOverview(items: ItineraryActivity[]) {
 const points=items.flatMap((item,index)=>{
   const c=coordinate(item.place?.latitude,item.place?.longitude);
   return c?[{...c,n:index+1,title:item.title}]:[];
 });
 if(!points.length)return '';
 const wrap=(lng: number)=>((lng+180)%360+360)%360-180;
 const radians=Math.PI/180;
 const meanLat=points.reduce((total,p)=>total+p.lat,0)/points.length;
 const cos=Math.max(.08,Math.cos(meanLat*radians));
 const coords=points.map(p=>({...p,east:wrap(p.lng-points[0].lng)*cos,north:p.lat}));
 const xs=coords.map(p=>p.east),ys=coords.map(p=>p.north);
 const left=Math.min(...xs),right=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
 const scale=Math.min(270/Math.max(.00001,right-left),122/Math.max(.00001,top-bottom));
 const projected=coords.map(p=>({...p,x:(176+(p.east-(left+right)/2)*scale).toFixed(2),y:(96-(p.north-(top+bottom)/2)*scale).toFixed(2)}));
 const groups=new Map<string, typeof projected>();
 for(const p of projected){
  const k=p.x+'/'+p.y;
  const peers=groups.get(k)||[];
  peers.push(p);groups.set(k,peers);
 }
 const segments=projected.flatMap((p,i)=>i&&projected[i-1].n===p.n-1?
   ['<line class="stop-path" x1="'+projected[i-1].x+'" y1="'+projected[i-1].y+'" x2="'+p.x+'" y2="'+p.y+'"/>']:[]).join('');
 const dots=Array.from(groups.values()).map(group=>{
  const {x,y}=group[0],label=group.length<=3?group.map(p=>p.n).join(','):'×'+group.length;
  return '<g><title>'+group.map(p=>p.n+'. '+escape(p.title)).join(' · ')+'</title><circle class="stop-pin" cx="'+x+'" cy="'+y+'" r="12"/><text class="stop-number" x="'+x+'" y="'+y+'" text-anchor="middle" dy=".35em">'+label+'</text></g>';
 }).join('');
 return '<figure class="stop-figure"><figcaption><b>Offline stop overview</b> · schematic, not for navigation</figcaption>'+
  '<svg class="stop-diagram" viewBox="0 0 352 192" role="img" aria-label="Positions of confirmed stops, numbered as in the itinerary below">'+
  '<path class="stop-grid" d="M22 48h308M22 96h308M22 144h308M88 17v156M176 17v156M264 17v156"/>'+
  '<path class="stop-north" d="M323 48V27l-4 6m4-6 4 6"/><text class="stop-north-label" x="323" y="22" text-anchor="middle">N</text>'+segments+dots+'</svg>'+
  '<p>Numbers match the itinerary below. Dashed lines show stop order, not roads or walking routes. Stops without confirmed coordinates aren’t shown.</p></figure>';
}

export function offlineTripFilename(destination: unknown,start: string){
 const label=String(destination).normalize('NFKC').trim().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,45)||'trip';
 return `WanderWhiz-${label}-${start}.html`;
}

export function buildOfflineTrip(itinerary: unknown,savedPlaces: SavedPlace[]=[]){
 const plan=validateEditableItinerary(itinerary);
 const placeById=new Map(savedPlaces.map(p=>[p.id,p]));
 const days=plan.days.map((day,i)=>
   '<section><h2>Day '+(i+1)+' <span>'+tripDate(plan.startDate,i)+'</span></h2>'+stopOverview(day.items)+(day.items.length?'<ol>':'<p>No stops planned.</p>')+
   day.items.map(item=>{
     const place = item.place;
     const pin=place&&coordinate(place.latitude,place.longitude);
     const saved=pin&&placeById.get(place.id),savedPoint=saved&&coordinate(saved.latitude,saved.longitude);
     const address=pin&&savedPoint&&samePoint(pin,savedPoint)?saved?.address:null;
     return '<li><h3>'+escape(item.title)+'</h3><p>'+escape(item.time||'Time not set')+' · '+escape(item.category)+'</p>'+
       (pin?'<p><b>Place:</b> '+escape(place.name)+'</p>'+(address?'<p><b>Address:</b> '+escape(address)+'</p>':'')+
         '<p><b>Coordinates:</b> '+pin.lat.toFixed(5)+', '+pin.lng.toFixed(5)+'</p>':'<p><b>Location:</b> Not confirmed</p>')+
       (item.estimate===null?'<p>Cost to confirm</p>':'<p>Estimated cost: '+money(plan.currency,item.estimate)+'</p>')+
       '</li>';
   }).join('')+(day.items.length?'</ol>':'')+'</section>').join('');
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
.stop-figure{background:#eff6ef;border:1px solid #d5e5dc;padding:12px;margin:10px 0 14px;border-radius:12px}.stop-figure figcaption,.stop-figure p{font-size:13px}
.stop-diagram{display:block;width:100%;max-width:480px;margin:4px auto}.stop-grid{stroke:#d3e1d9;fill:none}.stop-path{stroke:#4e7c72;stroke-width:2;stroke-dasharray:4 4}
.stop-pin{fill:#275e55;stroke:#fff;stroke-width:2}.stop-number{fill:#fff;font-size:10px;font-weight:750}.stop-north{stroke:#315a52;fill:none;stroke-width:1.4}.stop-north-label{fill:#315a52;font-size:10px;font-weight:750}
@media print{body{background:white}main{padding:0}li{break-inside:avoid}}
</style></head><body><main>
<header><p>WanderWhiz · Offline itinerary</p><h1>${escape(plan.name)}</h1>${plan.departureCity?'<p>From: '+escape(plan.departureCity)+'</p>':''}<p>${escape(plan.destination)} · ${plan.days.length} ${plan.days.length===1?'day':'days'}</p>
<p><b>Planned budget:</b> ${money(plan.currency,plan.budget)}</p>${notes}</header>
<aside>This copy opens without internet. The stop overview has no street map, live updates, GPS, or navigation. Confirm transport, conditions, and availability before leaving.</aside>${days}
</main></body></html>`;
 return {html,filename:offlineTripFilename(plan.destination,plan.startDate)};
}

export function downloadOfflineTrip(itinerary: unknown,savedPlaces?: SavedPlace[]){
 const {html,filename}=buildOfflineTrip(itinerary,savedPlaces);
 const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
 const link=document.createElement('a');
 link.href=url;link.download=filename;
 document.body.append(link);
 try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
}
