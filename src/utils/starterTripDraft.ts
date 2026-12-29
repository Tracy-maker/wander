import {normalizeEventCity,type EventCity} from './eventCities.mjs';
import {coordinate,safeLink} from './mapData.mjs';
import {isSavedTripCity} from './itineraryDestination.ts';
import {validateEditableItinerary,type EditableItinerary} from './pipItinerary.mjs';
import {validateTripPreferences,type TripPreferences} from './pipTripPreferences.ts';
import {budgetModes,type BudgetMode} from './budgetAllocation.ts';
import {supportedBudgetCurrency} from './budgetCurrencyChoice.ts';
import {validateBudgetScope,type BudgetScope} from './budgetScope.ts';
import type {StarterDiscoverPlace} from './starterDiscovery.ts';

export const starterTripDraftKey='wander.trip.starter-draft.v1';
export type StarterBudgetChoice='later'|'free'|'amount';
export type StarterReview={plan:EditableItinerary;overlapKey:string;budgetChoice:StarterBudgetChoice;openPip?:boolean;automatic?:boolean;discoveryDate?:string;draftApplied?:boolean};
type Discovery={kind:'idle'}|{kind:'places';places:StarterDiscoverPlace[]};
export type StarterTripDraft={
 context:string;departureCity:string;departureLocation:EventCity|null;destination:string;confirmedCity:EventCity|null;
 days:string;seedDay:string;startDate:string;endDate:string;custom:boolean;
 optionalArrival:{mode:''|'open'|'after';time:string};
 revisedDates:{destination:string;departure:string;arrival:string}|null;
 transfer:{key:string;choice:string;time:string;day:string};
 budgetChoice:StarterBudgetChoice;chosenCode:string;budgetScope:BudgetScope;budgetMode:BudgetMode;budgetInput:string;
 travelerCount:number;preferences:TripPreferences;accommodation:string;chosenDays:Record<string,string>;
 discovery:Discovery;review:StarterReview|null;
};
const maxLength=512_000;
function object(value:unknown):Record<string,unknown>{return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};}
function str(value:unknown,max=100){return typeof value==='string'&&value.length<=max?value:'';}
function option<T extends string>(value:unknown,options:readonly T[],fallback:T):T{
 return typeof value==='string'&&options.includes(value as T)?value as T:fallback;
}
function city(value:unknown,label:string){const candidate=normalizeEventCity(value);return candidate&&isSavedTripCity(label,candidate)?candidate:null;}
function places(value:unknown):StarterDiscoverPlace[]{
 if(!Array.isArray(value))return [];
 return value.slice(0,4).flatMap(row=>{
  const p=object(row),point=coordinate(p.lat,p.lng),id=str(p.id,300),name=str(p.name,180),source=str(p.source,120);
  if(!point||!id||!name||!source||p.kind!=='attraction')return [];
  return [{id,name,...point,kind:'attraction' as const,source,address:str(p.address,220),url:safeLink(p.url)}];
 });
}
function review(value:unknown):StarterReview|null{
 const r=object(value);
 if(!r.plan||typeof r.overlapKey!=='string'||r.overlapKey.length>30000)return null;
 try{
  const plan=validateEditableItinerary(r.plan);
  const automatic=r.automatic===true;
  return {plan,overlapKey:r.overlapKey,budgetChoice:option(r.budgetChoice,['later','free','amount'],'later'),automatic,
   // Never repeat external requests just because the tab was reloaded.
   openPip:false,draftApplied:r.draftApplied===true&&(!automatic||plan.days.some(day=>day.items.some(stop=>stop.place))),
   ...(str(r.discoveryDate,10)?{discoveryDate:str(r.discoveryDate,10)}:{})};
 }catch{return null;}
}
/** Session only, not a saved journey or a cloud-sync record. Restore validated
 * fields in the same tab; never auto-save, replay discovery, or bypass review. */
export function readStarterTripDraft(storage:Pick<Storage,'getItem'>,context:string):StarterTripDraft|null{
 try{
  const raw=storage.getItem(starterTripDraftKey);
  if(!raw||raw.length>maxLength)return null;
  const r=object(JSON.parse(raw));
  if(r.context!==context)return null;
  const departureCity=str(r.departureCity),destination=str(r.destination),optional=object(r.optionalArrival),revised=object(r.revisedDates),transfer=object(r.transfer),chosenCode=supportedBudgetCurrency(r.chosenCode),discovery=object(r.discovery);
  const chosenDays=Object.fromEntries(Object.entries(object(r.chosenDays)).slice(0,52).flatMap(([key,value])=>key.length<=300&&typeof value==='string'&&/^(?:auto|[1-9]\d{0,2}|)$/.test(value)?[[key,value]]:[]));
  const travelerCount=typeof r.travelerCount==='number'&&Number.isInteger(r.travelerCount)&&r.travelerCount>=1&&r.travelerCount<=6?r.travelerCount:1;
  return {context,departureCity,departureLocation:city(r.departureLocation,departureCity),destination,confirmedCity:city(r.confirmedCity,destination),
   days:str(r.days,3),seedDay:str(r.seedDay,3),startDate:str(r.startDate,10),endDate:str(r.endDate,10),custom:r.custom===true,
   optionalArrival:{mode:option(optional.mode,['','open','after'],''),time:str(optional.time,5)},
   revisedDates:revised.destination&&revised.departure&&revised.arrival?{destination:str(revised.destination),departure:str(revised.departure,10),arrival:str(revised.arrival,10)}:null,
   transfer:{key:str(transfer.key,5000),choice:option(transfer.choice,['','transfer','separate'],''),time:str(transfer.time,5),day:option(transfer.day,['','open','plan'],'')},
   budgetChoice:option(r.budgetChoice,['later','free','amount'],'later'),chosenCode,budgetScope:validateBudgetScope(r.budgetScope,chosenCode,travelerCount)??{},budgetMode:option(r.budgetMode,budgetModes,'balanced'),
   budgetInput:str(r.budgetInput,40),travelerCount,preferences:validateTripPreferences(r.preferences)??{food:'',sight:'',pace:'balanced'},
   accommodation:str(r.accommodation,200),chosenDays,discovery:discovery.kind==='places'?{kind:'places',places:places(discovery.places)}:{kind:'idle'},review:review(r.review)};
 }catch{return null;}
}
export function writeStarterTripDraft(storage:Pick<Storage,'setItem'>,draft:StarterTripDraft){
 const value=JSON.stringify(draft);
 if(value.length>maxLength)throw Error('Draft exceeds this tab’s recovery limit.');
 storage.setItem(starterTripDraftKey,value);
}
