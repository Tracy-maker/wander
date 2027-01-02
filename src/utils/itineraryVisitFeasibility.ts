// Shared, read-only visit feasibility for saved and initial trip drafts.
// No provider calls, invented venue hours or inferred transport duration.
import {dayTimeSlot} from './tripClockTime.ts';
import {visitMinutes} from './whatIfTimeDraft.ts';
import {coordinate} from './mapData.mjs';
import {distanceKm,recentAttractionPlaces,type MappedPlace} from './discovery.ts';
import {recentMappedRainHours} from './rainVisitEvidence.ts';
import {cachedWalkingDay} from './walkingNetworkEvidence.ts';
import type {EventCity} from './eventCities.mjs';
import type {ItineraryActivity} from './pipItinerary.ts';

export type VisitActivity=Pick<ItineraryActivity,'title'|'category'|'place'>;
export type VisitHours={opens:string;closes:string;url:string};
export const visitPoint=(item:VisitActivity|undefined)=>coordinate(item?.place?.latitude,item?.place?.longitude);
export const isThemeParkVisit=(item:VisitActivity)=>/\b(?:theme park|amusement park|disneyland|disneysea|disney adventure world|universal studios)\b/i.test(item.category+' '+item.title);
/** Conservative *visit length* guidance, not venue opening hours. A named
 * zoo/aquarium or major museum may appear under a generic sightseeing tag. */
export const visitDurationMinutes=(item:VisitActivity)=>{
 if(isThemeParkVisit(item))return 360;
 const descriptor=item.category+' '+item.title;
 if(/\b(?:zoo|zoological|wildlife park|safari park)\b/i.test(descriptor))return 180;
 if(/\b(?:aquarium|national museum|natural history museum|science museum)\b/i.test(descriptor))return 120;
 if(/\b(?:museum|gallery|exhibition)\b/i.test(descriptor))return 90;
 return visitMinutes(item.category);
};
const clockMinute=(value:string)=>value==='24:00'?1440:dayTimeSlot(value)?.from;

/** Conservative suggestion windows, not claimed opening hours. */
export function visitPlanningWindow(item:VisitActivity){
 return /\b(?:restaurant|food|dinner|lunch|breakfast|meal)\b/i.test(item.category+' '+item.title)?
  {opens:7*60,closes:21*60}:{opens:9*60,closes:18*60};
}
export function visitWindow(item:VisitActivity,hours?:VisitHours){
 const opens=hours&&clockMinute(hours.opens),closes=hours&&clockMinute(hours.closes);
 return hours&&opens!==undefined&&closes!==undefined&&opens<closes&&hours.url.startsWith('https://')?
  {opens,closes,checked:true}:{...visitPlanningWindow(item),checked:false};
}
/** A reserve for unknown nearby links is a planning buffer, not an estimate
 * of the route. Direct map separation can screen an uncertain long link but
 * must never become inferred walking minutes or claimed route distance. */
export function visitTransfer(from?:VisitActivity,to?:VisitActivity,checkedMinutes?:number){
 if(!from||!to)return {minutes:0,unknown:false,far:false};
 if(typeof checkedMinutes==='number'&&Number.isFinite(checkedMinutes)&&checkedMinutes>=0)
  return {minutes:Math.ceil(checkedMinutes),unknown:false,far:false};
 const a=visitPoint(from),b=visitPoint(to);
 return {minutes:20,unknown:true,far:!!a&&!!b&&distanceKm(a,b)>5};
}

const placeKey=(id:string)=>id.replace(/^attraction:/,'').replace(/^photon:([NWR]):(\d+)$/,(_,kind:string,n:string)=>({N:'node',W:'way',R:'relation'} as Record<string,string>)[kind]+'/'+n);
const nameKey=(name:string)=>name.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
export function cachedVisitHours(item:VisitActivity,city:EventCity|null,today:string,date:string,places?:readonly MappedPlace[]):VisitHours|undefined{
 const p=visitPoint(item);if(!city||!p||!item.place)return;
 const matches=(places??recentAttractionPlaces(city,city.name)).filter(row=>!row.historical&&!row.dissolved&&
  placeKey(row.id)===placeKey(item.place!.id)&&nameKey(row.name)===nameKey(item.place!.name)&&distanceKm(p,row)<=.08);
 const evidence=matches.flatMap(row=>{
  const mapped=row.deferredVisit??row.rainVisit;
  if(!mapped||placeKey(row.id)!==mapped.entity||distanceKm(p,mapped)>.08)return [];
  const checked=recentMappedRainHours(mapped,city,today,date);
  return checked?[{...checked.hours,url:checked.url}]:[];
 });
 if(evidence.length&&evidence.every(value=>value.opens===evidence[0].opens&&value.closes===evidence[0].closes&&value.url===evidence[0].url))return evidence[0];
}
export function cachedVisitTransfer(from:VisitActivity,to:VisitActivity,city:EventCity|null,date:string,transport:string):number|undefined{
 if(!city||transport.trim()&&!/^(?:walk(?:ing)?|on foot)$/i.test(transport.trim()))return;
 const a=visitPoint(from),b=visitPoint(to);if(!a||!b)return;
 if(a.lat===b.lat&&a.lng===b.lng)return 0;
 const leg=cachedWalkingDay([[a.lat,a.lng],[b.lat,b.lng]],date);
 if(leg&&Number.isFinite(leg.seconds)&&leg.seconds>0)return Math.ceil(leg.seconds/60);
}
