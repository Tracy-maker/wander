import {validDate} from './pipItinerary.mjs';
import {validatedStaySearchScope,type StaySearchScope} from './stayLocation.ts';
import {LOCAL_CURRENCIES} from './tripCurrency.mjs';

const maxRows=30, maxMinor=1_000_000_000_000;
const record=(value:unknown):Record<string,unknown>|null=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
const named=(value:unknown,max:number)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max?value.trim():null;
const idOk=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9:_-]{1,120}$/.test(value);
const optionalDate=(v:unknown)=>v==null||v===''?null:validDate(v)?v:undefined;

export type StayPoint={name:string;latitude:number;longitude:number;confirmation:'user-confirmed'};
export type StayEstimate={kind:'estimate';amountMinor:number;currency:string;basis?:'total'|'night'};
export type StayDraft={id:string;name:string;checkIn:string|null;checkOut:string|null;point:StayPoint|null;estimate:StayEstimate|null;address?:string;checkInTime?:string;checkOutTime?:string;notes?:string;paymentIds?:string[];searchScope?:StaySearchScope};
type Result={ok:true;stays:StayDraft[]}|{ok:false;row?:number;reason:'not-a-list'|'too-many'|'identity'|'dates'|'location'|'estimate'|'details'};

function pointFrom(value:unknown):StayPoint|null|undefined{
 if(value==null)return null;
 const row=record(value), name=named(row?.name,160),lat=row?.latitude,lng=row?.longitude;
 if(!name||row?.confirmation!=='user-confirmed'||typeof lat!=='number'||typeof lng!=='number'||
  !Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)return undefined;
 return {name,latitude:lat,longitude:lng,confirmation:'user-confirmed'};
}
function estimateFrom(value:unknown):StayEstimate|null|undefined{
 if(value==null)return null;
 const row=record(value), n=row?.amountMinor, currency=row?.currency;
 if(row?.kind!=='estimate'||typeof n!=='number'||!Number.isSafeInteger(n)||n<0||n>maxMinor||
  typeof currency!=='string'||!LOCAL_CURRENCIES.includes(currency))return undefined;
 const basis=row?.basis;
 if(basis!==undefined&&basis!=='total'&&basis!=='night')return undefined;
 return {kind:'estimate',amountMinor:n,currency,...(basis===undefined?{}:{basis})};
}

function optionalDetail(value:unknown,max:number):string|undefined|null {
 if(value==null||typeof value==='string'&&!value.trim())return undefined;
 return named(value,max);
}
const validClock=(v:string)=>/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v);

/** Validates stay-planning records without booking or recording payment. */
export function validateStayDrafts(value:unknown):Result{
 if(value==null)return {ok:true,stays:[]};
 if(!Array.isArray(value))return {ok:false,reason:'not-a-list'};
 if(value.length>maxRows)return {ok:false,reason:'too-many'};
 const stays:StayDraft[]=[],ids=new Set<string>(),assignedPayments=new Set<string>();
 for(let row=0;row<value.length;row++){
  const input=record(value[row]),id=input?.id,name=named(input?.name,160);
  if(!idOk(id)||!name||ids.has(id))return {ok:false,row,reason:'identity'};
  const checkIn=optionalDate(input?.checkIn),checkOut=optionalDate(input?.checkOut);
  if(checkIn===undefined||checkOut===undefined||checkIn&&checkOut&&checkIn>=checkOut)return {ok:false,row,reason:'dates'};
  const point=pointFrom(input?.point);
  if(point===undefined)return {ok:false,row,reason:'location'};
  const estimate=estimateFrom(input?.estimate);
  if(estimate===undefined)return {ok:false,row,reason:'estimate'};
  const address=optionalDetail(input?.address,320),notes=optionalDetail(input?.notes,1200),checkInTime=optionalDetail(input?.checkInTime,5),checkOutTime=optionalDetail(input?.checkOutTime,5);
  if(address===null||notes===null||checkInTime===null||checkOutTime===null||checkInTime&&!validClock(checkInTime)||checkOutTime&&!validClock(checkOutTime))return {ok:false,row,reason:'details'};
  const paymentIds: string[]=[];
  if(input?.paymentIds!==undefined){
   if(!Array.isArray(input.paymentIds)||input.paymentIds.length>100)return {ok:false,row,reason:'details'};
   for(const payment of input.paymentIds){
    if(typeof payment!=='string'||payment.length<1||payment.length>200||payment.trim()!==payment||/[\u0000-\u001f\u007f]/.test(payment)||assignedPayments.has(payment))return {ok:false,row,reason:'details'};
    assignedPayments.add(payment);paymentIds.push(payment);
   }
  }
  const searchScope=input?.searchScope==null?null:validatedStaySearchScope(input.searchScope);
  if(input?.searchScope!=null&&!searchScope)return {ok:false,row,reason:'location'};
  ids.add(id);
  stays.push({id,name,checkIn,checkOut,point,estimate,...(address?{address}:{}),...(notes?{notes}:{}),...(checkInTime?{checkInTime}:{}),...(checkOutTime?{checkOutTime}:{}),...(paymentIds.length?{paymentIds}:{}),...(searchScope?{searchScope}:{})});
 }
 return {ok:true,stays};
}
type DayStayChoice={stayId:string;date:string;direction:'start'|'return'};

/** Requires a user-selected stay; never guesses from names or overlapping nights. */
export function resolveStayDayEndpoint(value:unknown, choice:DayStayChoice|null){
 if(!choice||!validDate(choice.date)||!['start','return'].includes(choice.direction))return null;
 const result=validateStayDrafts(value);
 if(!result.ok)return null;
 const stay=result.stays.find(row=>row.id===choice.stayId);
 if(!stay?.checkIn||!stay.checkOut||!stay.point)return null;
 // Start from where you spent the previous night; return to where the next
 // night begins. Checkout-day starts and check-in-day returns are valid.
 const {date,direction}=choice;
 const eligible=direction==='start'?stay.checkIn<date&&date<=stay.checkOut:stay.checkIn<=date&&date<stay.checkOut;
 return eligible?{stayId:stay.id,name:stay.point.name,point:[stay.point.latitude,stay.point.longitude] as [number,number]}:null;
}

type DayActivityPoint={name:string;point:readonly [number,number]};
type DayStayAnchors={startStayId?:string;returnStayId?:string};

/** Session-only route input. Never persists a stay, changes order, or calls a provider. */
export function composeStayAnchoredDay(value:unknown,date:string,activities:readonly DayActivityPoint[],anchors:DayStayAnchors={}){
 if(!validDate(date)||!activities.length||activities.length>16||!activities.every(a=>named(a.name,160)
  &&Array.isArray(a.point)&&a.point.length===2&&a.point.every(Number.isFinite)
  &&Math.abs(a.point[0])<=90&&Math.abs(a.point[1])<=180))return {ok:false,reason:'invalid-day'} as const;
 const start=anchors.startStayId?resolveStayDayEndpoint(value,{stayId:anchors.startStayId,date,direction:'start'}):null;
 const end=anchors.returnStayId?resolveStayDayEndpoint(value,{stayId:anchors.returnStayId,date,direction:'return'}):null;
 if(anchors.startStayId&&!start||anchors.returnStayId&&!end)return {ok:false,reason:'unconfirmed-stay'} as const;
 return {ok:true,points:[...(start?[{...start,role:'start-stay' as const}]:[]),
  ...activities.map(a=>({name:a.name,point:[...a.point] as [number,number],role:'activity' as const})),
  ...(end?[{...end,role:'return-stay' as const}]:[])]} as const;
}
