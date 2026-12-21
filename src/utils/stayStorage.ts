import {validateStayDrafts, type StayDraft} from './stayDraft.ts';
import {validDate} from './pipItinerary.mjs';
import type {StayDayChoice} from './stayRouting.ts';

export const tripStaysChanged='wander-trip-stays-changed';
const prefix='wander.trip.stays.v1.';
const maxEnvelope=160_000;
type Reader=Pick<Storage,'getItem'>;
type Writer=Pick<Storage,'getItem'|'setItem'>;
export type StayChoices=Record<string,StayDayChoice>;
type Success={ok:true;stays:StayDraft[];dayChoices:StayChoices;revision:string|null};
type Failure<R extends string>={ok:false;reason:R};
const bad=<R extends string>(reason:R):Failure<R>=>({ok:false,reason});
const validIdentity=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=150&&value.trim()===value&&!/[\u0000-\u001f\u007f]/.test(value);
const validChoice=(value:unknown):value is string|null=>value===null||typeof value==='string'&&/^[A-Za-z0-9:_-]{1,120}$/.test(value);
export function tripStaysStorageKey(tripId:string,ownerId?:string|null){
 if(!validIdentity(tripId)||ownerId!=null&&!validIdentity(ownerId))return null;
 try{return `${prefix}${ownerId!=null?`user:${encodeURIComponent(ownerId)}`:'guest'}:${encodeURIComponent(tripId)}`;}catch{return null;}
}
export function parseTripStaysKey(key:string){
 const match=/^(guest|user:([^:]+)):([^:]+)$/.exec(key.slice(prefix.length));
 if(!key.startsWith(prefix)||!match)return null;
 try{
  const ownerId=match[2]?decodeURIComponent(match[2]):null,tripId=decodeURIComponent(match[3]);
  return tripStaysStorageKey(tripId,ownerId)===key?{ownerId,tripId}:null;
 }catch{return null;}
}
export function isTripStaysStorageKey(key:string){return Boolean(parseTripStaysKey(key));}
function validateChoices(input:unknown):StayChoices|null{
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length>366)return null;
 const choices:StayChoices={};
 for(const [day,value] of Object.entries(input)){
  if(!validDate(day)||!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>k!=='start'&&k!=='return'))return null;
  const c=value as StayDayChoice;
  if(Object.hasOwn(c,'start')&&!validChoice(c.start)||Object.hasOwn(c,'return')&&!validChoice(c.return))return null;
  if(Object.keys(c).length)choices[day]={...c};
 }
 return Object.fromEntries(Object.entries(choices).sort(([a],[b])=>a.localeCompare(b)));
}
export function encodeTripStays(tripId:string,stays:StayDraft[],dayChoices:StayChoices={}){
 return JSON.stringify({schema:2,kind:'wanderwhiz-accommodation',tripId,stays,dayChoices});
}
export function decodeTripStays(text:string,tripId:string):Success|Failure<'invalid'|'trip-mismatch'>{
 if(typeof text!=='string'||new TextEncoder().encode(text).length>maxEnvelope||!validIdentity(tripId))return bad('invalid');
 try{
  const data=JSON.parse(text);
  if(!data||![1,2].includes(data.schema)||data.kind!=='wanderwhiz-accommodation'||!Array.isArray(data.stays)||!validIdentity(data.tripId))return bad('invalid');
  if(data.tripId!==tripId)return bad('trip-mismatch');
  const result=validateStayDrafts(data.stays),dayChoices=validateChoices(data.schema===1?{}:data.dayChoices);
  if(!result.ok||!dayChoices)return bad('invalid');
  return {ok:true,stays:result.stays,dayChoices,revision:text};
 }catch{return bad('invalid');}
}
export function readTripStays(storage:Reader,tripId:string,ownerId?:string|null):Success|Failure<'storage'|'invalid'>{
 const key=tripStaysStorageKey(tripId,ownerId);
 if(!key)return bad('invalid');
 try{
  const raw=storage.getItem(key);
  if(raw===null)return {ok:true,stays:[],dayChoices:{},revision:null};
  const loaded=decodeTripStays(raw,tripId);
  return loaded.ok?loaded:bad('invalid');
 }catch{return bad('storage');}
}
export function hasOverlappingStays(stays:readonly StayDraft[]){
 return stays.some((left,i)=>stays.slice(i+1).some(right=>
  !!(left.checkIn&&left.checkOut&&right.checkIn&&right.checkOut&&left.checkIn<right.checkOut&&right.checkIn<left.checkOut)));
}
type SaveOptions={allowOverlap?:boolean;ownerId?:string|null;expectedRevision?:string|null};
function write(storage:Writer,key:string,tripId:string,stays:StayDraft[],dayChoices:StayChoices,revision:string|null):Success|Failure<'invalid'|'storage'|'conflict'>{
 const text=encodeTripStays(tripId,stays,dayChoices);
 if(new TextEncoder().encode(text).length>maxEnvelope)return bad('invalid');
 try{
  if(storage.getItem(key)!==revision)return bad('conflict');
  if(text!==revision)storage.setItem(key,text);
  return {ok:true,stays,dayChoices,revision:text};
 }catch{return bad('storage');}
}
export function saveTripStays(storage:Writer,tripId:string,stays:unknown,options:SaveOptions={}):Success|Failure<'invalid'|'storage'|'overlap'|'conflict'>{
 const key=tripStaysStorageKey(tripId,options.ownerId);
 if(!key||!Array.isArray(stays))return bad('invalid');
 const current=readTripStays(storage,tripId,options.ownerId);
 if(!current.ok)return current;
 if(options.expectedRevision!==undefined&&current.revision!==options.expectedRevision)return bad('conflict');
 const result=validateStayDrafts(stays);
 if(!result.ok)return bad('invalid');
 if(hasOverlappingStays(result.stays)&&!options.allowOverlap)return bad('overlap');
 return write(storage,key,tripId,result.stays,current.dayChoices,current.revision);
}
export function saveTripStayChoice(storage:Writer,tripId:string,date:string,direction:'start'|'return',value:string|null|undefined,options:Omit<SaveOptions,'allowOverlap'>={}):Success|Failure<'invalid'|'storage'|'conflict'>{
 const key=tripStaysStorageKey(tripId,options.ownerId);
 if(!key||!validDate(date)||!['start','return'].includes(direction)||value!==undefined&&!validChoice(value))return bad('invalid');
 const current=readTripStays(storage,tripId,options.ownerId);
 if(!current.ok)return current;
 if(options.expectedRevision!==undefined&&current.revision!==options.expectedRevision)return bad('conflict');
 if(value!=null&&!current.stays.some(s=>s.id===value))return bad('invalid');
 const choices={...current.dayChoices},day={...choices[date]};
 if(value===undefined)delete day[direction];else day[direction]=value;
 if(Object.keys(day).length)choices[date]=day;else delete choices[date];
 const valid=validateChoices(choices);
 if(!valid)return bad('invalid');
 return write(storage,key,tripId,current.stays,valid,current.revision);
}
/** Owner-scoped deletion. Never touches other accounts, guest copies or expenses. */
export function removeTripStays(storage:Pick<Storage,'removeItem'>,tripId:string,ownerId?:string|null){
 const key=tripStaysStorageKey(tripId,ownerId);
 if(!key)throw Error('Could not remove accommodation.');
 storage.removeItem(key);
}
/** Caller must explicitly ask device owner to copy the guest version; preserve original guest data. */
export function adoptGuestTripStays(storage:Writer,tripId:string,ownerId:string):Success|Failure<'invalid'|'storage'|'conflict'>{
 const key=tripStaysStorageKey(tripId,ownerId);
 if(!key||!ownerId)return bad('invalid');
 const owner=readTripStays(storage,tripId,ownerId),guest=readTripStays(storage,tripId,null);
 if(!owner.ok)return owner;
 if(!guest.ok)return guest;
 if(owner.revision!==null||guest.revision===null)return bad('conflict');
 return write(storage,key,tripId,guest.stays,guest.dayChoices,null);
}
/** Legacy per-trip portable copy: does not expose UID, v1 trip data or payments. */
export function exportTripStays(storage:Reader,tripId:string,ownerId?:string|null){
 const current=readTripStays(storage,tripId,ownerId);
 return current.ok?{...current,text:encodeTripStays(tripId,current.stays,current.dayChoices)}:current;
}
export function reviewTripStaysImport(text:string,tripId:string){return decodeTripStays(text,tripId);}
export function stayCostEstimate(stay:StayDraft){
 const nights=stay.checkIn&&stay.checkOut?(Date.parse(stay.checkOut)-Date.parse(stay.checkIn))/86_400_000:null;
 const safeNights=nights!==null&&Number.isSafeInteger(nights)&&nights>0?nights:null;
 const estimate=stay.estimate;
 const amount=estimate?.basis==='night'?(safeNights===null?null:estimate.amountMinor*safeNights):estimate?.amountMinor??null;
 return {nights:safeNights,totalMinor:amount!==null&&Number.isSafeInteger(amount)&&amount>=0?amount:null,currency:estimate?.currency??null};
}
