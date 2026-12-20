import {validateStayDrafts, type StayDraft} from './stayDraft.ts';

export const tripStaysChanged='wander-trip-stays-changed';
const prefix='wander.trip.stays.v1.';
const maxEnvelope=160_000;
type Reader=Pick<Storage,'getItem'>;
type Writer=Pick<Storage,'getItem'|'setItem'>;
type Success={ok:true;stays:StayDraft[];revision:string|null};
type Failure<R extends string>={ok:false;reason:R};
const bad=<R extends string>(reason:R):Failure<R>=>({ok:false,reason});
const validIdentity=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=150&&value.trim()===value&&!/[\u0000-\u001f\u007f]/.test(value);
function keyFor(tripId:string,ownerId?:string|null){
 if(!validIdentity(tripId)||ownerId!=null&&!validIdentity(ownerId))return null;
 try{return `${prefix}${ownerId!=null?`user:${encodeURIComponent(ownerId)}`:'guest'}:${encodeURIComponent(tripId)}`;}catch{return null;}
}
export function isTripStaysStorageKey(key:string){
 return key.startsWith(prefix)&&/^(guest|user:[^:]+):[^:]+$/.test(key.slice(prefix.length));
}
function encode(tripId:string,stays:StayDraft[]){return JSON.stringify({schema:1,kind:'wanderwhiz-accommodation',tripId,stays});}
function decode(text:string,tripId:string):Success|Failure<'invalid'|'trip-mismatch'>{
 if(typeof text!=='string'||text.length>maxEnvelope||!validIdentity(tripId))return bad('invalid');
 try{
  const data=JSON.parse(text);
  if(!data||data.schema!==1||data.kind!=='wanderwhiz-accommodation'||!Array.isArray(data.stays)||!validIdentity(data.tripId))return bad('invalid');
  if(data.tripId!==tripId)return bad('trip-mismatch');
  const result=validateStayDrafts(data.stays);
  if(!result.ok)return bad('invalid');
  return {ok:true,stays:result.stays,revision:text};
 }catch{return bad('invalid');}
}
export function readTripStays(storage:Reader,tripId:string,ownerId?:string|null):Success|Failure<'storage'|'invalid'>{
 const key=keyFor(tripId,ownerId);
 if(!key)return bad('invalid');
 try{
  const raw=storage.getItem(key);
  if(raw===null)return {ok:true,stays:[],revision:null};
  const loaded=decode(raw,tripId);
  return loaded.ok?loaded:bad('invalid');
 }catch{return bad('storage');}
}
export function hasOverlappingStays(stays:readonly StayDraft[]){
 return stays.some((left,i)=>stays.slice(i+1).some(right=>
  !!(left.checkIn&&left.checkOut&&right.checkIn&&right.checkOut&&left.checkIn<right.checkOut&&right.checkIn<left.checkOut)));
}
export function saveTripStays(storage:Writer,tripId:string,stays:unknown,options:{allowOverlap?:boolean;ownerId?:string|null;expectedRevision?:string|null}={}):Success|Failure<'invalid'|'storage'|'overlap'|'conflict'>{
 const key=keyFor(tripId,options.ownerId);
 if(!key||!Array.isArray(stays))return bad('invalid');
 const current=readTripStays(storage,tripId,options.ownerId);
 if(!current.ok)return current;
 if(options.expectedRevision!==undefined&&current.revision!==options.expectedRevision)return bad('conflict');
 const result=validateStayDrafts(stays);
 if(!result.ok)return bad('invalid');
 if(hasOverlappingStays(result.stays)&&!options.allowOverlap)return bad('overlap');
 const text=encode(tripId,result.stays);
 if(text.length>maxEnvelope)return bad('invalid');
 try{
  if(text!==current.revision)storage.setItem(key,text);
  return {ok:true,stays:result.stays,revision:text};
 }catch{return bad('storage');}
}
/** A separate portable file: does not expose UID, v1 trip data or payments. */
export function exportTripStays(storage:Reader,tripId:string,ownerId?:string|null){
 const current=readTripStays(storage,tripId,ownerId);
 return current.ok?{...current,text:encode(tripId,current.stays)}:current;
}
/** Preview only; callers must obtain explicit confirmation and save separately. */
export function reviewTripStaysImport(text:string,tripId:string){return decode(text,tripId);}
export function stayCostEstimate(stay:StayDraft){
 const nights=stay.checkIn&&stay.checkOut?(Date.parse(stay.checkOut)-Date.parse(stay.checkIn))/86_400_000:null;
 const safeNights=nights!==null&&Number.isSafeInteger(nights)&&nights>0?nights:null;
 const estimate=stay.estimate;
 const amount=estimate?.basis==='night'?(safeNights===null?null:estimate.amountMinor*safeNights):estimate?.amountMinor??null;
 return {nights:safeNights,totalMinor:amount!==null&&Number.isSafeInteger(amount)&&amount>=0?amount:null,currency:estimate?.currency??null};
}
