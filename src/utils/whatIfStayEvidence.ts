import type {StayDraft} from './stayDraft.ts';
import type {StayDayAnchors,StayDayChoice,StayEndpoint} from './stayRouting.ts';
import type {EditableActivity} from './pipItinerary.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import {currencyDecimals} from './tripCurrency.mjs';
import {coordinate} from './mapData.mjs';
import type {SimulationContext} from './whatIfSimulation.ts';
import type {WalkLookup,WalkPoint,WalkLeg} from './walkLessSimulation.ts';
import {walkingReferenceTime} from './walkingNetworkEvidence.ts';

export type StaySimulation={start:StayEndpoint|null;return:StayEndpoint|null;uncertain:boolean;structured:boolean;names?:readonly string[];checkoutBy?:number;checkinAt?:number;estimates:readonly {name:string;amountMinor:number;currency:string;basis:'total'|'night'}[]};
/** Snapshot only user-confirmed locations; do not include private hotel notes, addresses or payment credentials. */
export function staySimulation(date:string,anchors?:StayDayAnchors,stays:readonly StayDraft[]=[],choice:StayDayChoice={}):StaySimulation|undefined{
 if(!anchors&&!stays.length)return undefined;
 const eligible=(d:'start'|'return')=>stays.filter(s=>s.checkIn&&s.checkOut&&(d==='start'?s.checkIn<date&&date<=s.checkOut:s.checkIn<=date&&date<s.checkOut));
 const incompleteDates=stays.some(s=>!s.checkIn||!s.checkOut);
 const uncertain=Boolean(anchors?.needsChoice)||incompleteDates&&(choice.start!==null||choice.return!==null)||(['start','return'] as const).some(d=>choice[d]!==null&&eligible(d).length>0&&!anchors?.[d]);
 const start=anchors?.start??null, end=anchors?.return??null;
 const matchedStart=stays.find(s=>s.id===start?.stayId), matchedEnd=stays.find(s=>s.id===end?.stayId);
 const checkoutBy=matchedStart?.checkOut===date?dayTimeSlot(matchedStart.checkOutTime??'')?.from:undefined;
 const checkinAt=matchedEnd?.checkIn===date?dayTimeSlot(matchedEnd.checkInTime??'')?.from:undefined;
 const relevant=stays.filter(s=>s.checkIn&&s.checkOut&&s.checkIn<=date&&date<=s.checkOut);
 return {start,return:end,uncertain,structured:stays.length>0||Boolean(start||end),names:stays.map(s=>s.name),checkoutBy,checkinAt,estimates:relevant.flatMap(s=>s.estimate?[{name:s.name,amountMinor:s.estimate.amountMinor,currency:s.estimate.currency,basis:s.estimate.basis??'total'}]:[])};
}
export function stayStamp(c:SimulationContext){return JSON.stringify(c.stay??null);}
export const stayIncomplete='Accommodation location or selection is not confirmed. The activity suggestion is only a preview until you check the hotel in My Itinerary.';
export const hotelClock=(minute:number)=>String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
export function hotelRouteActivity(endpoint:StayEndpoint,direction:'start'|'return',used:readonly EditableActivity[]):EditableActivity{
 let id='what-if-hotel:'+direction+':'+endpoint.stayId;
 while(used.some(item=>item.id===id))id+=':';
 return {id,title:(direction==='start'?'Depart from ':'Return to ')+endpoint.name,category:'Accommodation',time:direction==='start'?'00:00':'23:59',estimate:null,
 place:{id,name:endpoint.name,latitude:endpoint.point[0],longitude:endpoint.point[1]}};
}
export function stayRouteRows(items:EditableActivity[],stay:StaySimulation|undefined,includeStart:boolean){
 const start=includeStart&&stay?.start?hotelRouteActivity(stay.start,'start',items):null;
 const end=stay?.return?hotelRouteActivity(stay.return,'return',items):null;
 return {items:[...(start?[start]:[]),...items,...(end?[end]:[])],start,return:end};
}
export function stayEstimateLabels(stay:StaySimulation|undefined){
 return stay?.estimates.map(s=>`${s.name}: ${new Intl.NumberFormat(undefined,{style:'currency',currency:s.currency,currencyDisplay:'code'}).format(s.amountMinor/10**currencyDecimals(s.currency))}${s.basis==='night'?' per night':' whole stay'}`)??[];
}
/** Exact co-location needs no provider request. No guessed distances or travel times. */
export async function hotelLeg(item:EditableActivity,endpoint:StayEndpoint,date:string,lookup:WalkLookup,signal:AbortSignal,direction:'start'|'return'):Promise<WalkLeg|null>{
 const p=coordinate(item.place?.latitude,item.place?.longitude);if(!p)return null;
 const point:WalkPoint=[p.lat,p.lng],hotel:WalkPoint=endpoint.point;
 if(point[0]===hotel[0]&&point[1]===hotel[1])return {seconds:0,metres:0,source:'co-located'};
 try{
  const leg=await lookup({origin:direction==='start'?hotel:point,destination:direction==='start'?point:hotel,date,time:walkingReferenceTime},signal);
  signal.throwIfAborted();
  return leg&&Number.isFinite(leg.seconds)&&leg.seconds>0&&Number.isFinite(leg.metres)&&leg.metres>0&&leg.source.trim()?leg:null;
 }catch(error){signal.throwIfAborted();return null;}
}
