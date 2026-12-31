import {workspaceLocalStorage} from './deviceWorkspaceScope.ts';
import {validateTripPreferences,type TripPreferences} from './pipTripPreferences.ts';
import {coordinate,safeLink} from './mapData.mjs';
import {eventDates,eventDatesLabel,eventHoursForDate,eventOccursOn,eventListedClock} from './tripPlan.mjs';
import type {EventDates} from './tripPlan.mjs';
import {assertSmallTripParty,tripTravelerCount} from './tripParty.ts';
import {validateBudgetAllocation,type BudgetAllocation} from './budgetAllocation.ts';
import {validateBudgetScope,type BudgetScope} from './budgetScope.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import {foreignActivityEstimate,sameCurrencyActivityEstimate} from './activityEstimate.ts';
import {readTripLifecycleForWrite} from './tripLifecycle.mjs';
import {assertJourneyCanBecomeActive} from './journeyCapacity.ts';
import {normalizeEventCity,type EventCity} from './eventCities.mjs';
import {isSavedTripCity,readRememberedTripCity} from './itineraryDestination.mjs';

export interface ConfirmedPlace {
 id: string;
 name: string;
 latitude: number;
 longitude: number;
}
export type ScheduledEvent=EventDates&{id:string;source?:string;url?:string};
export interface ItineraryActivity {
 title: string;
 time: string;
 category: string;
 estimate: number | null;
 /** A traveler explicitly identified this same-currency estimate as optional and unpaid. */
 optionalUnpaidEstimateCurrency?: string;
 /** Evidence describes a saved estimate or listed admission only, not a booking or live price. */
 priceEvidence?:{kind:'listed-free-admission'|'user-estimate';source:string;recordedAt?:string;placeId?:string};
 place?: ConfirmedPlace;
 eventListing?:ScheduledEvent;
}
export interface ItineraryDraft {
 source?: 'manual';
 destination: string;
 departureCity?: string;
 name: string;
 startDate: string;
 accommodation: string;
 transport: string;
 currency: string;
 budget: number;
 /** Only a locally confirmed or explicitly supplied party size is retained. */
 travelerCount?: number;
 budgetAllocation?: BudgetAllocation;
 budgetScope?: BudgetScope;
 planningPreferences?:TripPreferences;
 conversation: {role: 'Pip' | 'You'; text: string}[];
 days: {day: number; items: ItineraryActivity[]}[];
}
export type EditableActivity = ItineraryActivity & {id: string};
export const DEFERRED_KINDS=['rain','sleep','walk','spend','time','skip'] as const;
export type DeferredKind=typeof DEFERRED_KINDS[number];
export type DeferredStop={stop:EditableActivity;originalDate:string;kind:DeferredKind;hidden?:true};
export const MAX_DEFERRED_STOPS=400;
export type EditableDay = {id: string; day: number; items: EditableActivity[]};
export type TripArrival = {date:string; planThatDay:boolean; time?:string; departureDate?:string};
function readTripArrival(value:unknown,startDate:string):TripArrival|undefined{
 const a=value as Partial<TripArrival>|null;
 if(!a||!validDate(a.date)||a.date!==startDate||typeof a.planThatDay!=='boolean')return;
 const time=typeof a.time==='string'&&/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(a.time)?a.time:undefined;
 if(a.planThatDay&&!time)return;
 const departureDate=validDate(a.departureDate)&&a.departureDate<=a.date?a.departureDate:undefined;
 return {date:a.date,planThatDay:a.planThatDay,...(time?{time}:{}),...(departureDate?{departureDate}:{})};
}
export type TripBudgetIntent = 'free' | 'later' | 'zero';
export type EditableItinerary = Omit<ItineraryDraft, 'days' | 'conversation'> & {
 days: EditableDay[];
 /** The traveler-confirmed city, carried with the trip across devices. */
 destinationCity?: EventCity;
 /** Confirmed origin identity, when explicitly selected; legacy labels remain valid. */
 departureLocation?: EventCity;
 travelerCount?: number;
 budgetIntent?: TripBudgetIntent;
 arrival?: TripArrival;
 whatIfDeferred?: DeferredStop[];
 conversation?: ItineraryDraft['conversation'];
};
export type PortableItinerary = Omit<EditableItinerary, 'conversation'> & {id: string; createdAt: string};
export type SavedItinerary = EditableItinerary & {id: string; createdAt?: unknown};
export type ItineraryPatch = Partial<EditableItinerary> | ((current: SavedItinerary) => Partial<EditableItinerary>);

type StarterOptions = {destination: unknown; departureCity?: unknown; startDate: unknown; days: number; currency: string; budget: number; travelerCount?: number; budgetIntent?: TripBudgetIntent; budgetAllocation?:BudgetAllocation;destinationCity?:EventCity;departureLocation?:EventCity};
type ReadStorage = Pick<Storage, 'getItem'>;
type WriteStorage = Pick<Storage, 'getItem' | 'setItem'>;
type RawActivity = Partial<Record<keyof EditableActivity, unknown>>;
type RawDay = Partial<Record<keyof EditableDay, unknown>>;
type RawTrip = Partial<Record<keyof ItineraryDraft | 'id' | 'createdAt', unknown>>;
export const itineraryKey='wander.pip.itineraries.v1';
export const itinerariesChanged='wander:itineraries-changed';
export const MAX_TRIP_DAYS=180;
export const MAX_TRANSPORT_NOTE_LENGTH=400;
// A trip-level transport note can contain several modes and transfers. Preserve
// normal notes end-to-end; if an unexpected long provider/imported note exceeds
// the shared bound, mark the shortened text rather than cut silently mid-word.
function boundedTransportNote(value:unknown){
 const note=typeof value==='string'?value:'';
 if(note.length<=MAX_TRANSPORT_NOTE_LENGTH)return note;
 const prefix=note.slice(0,MAX_TRANSPORT_NOTE_LENGTH-1).replace(/[\uD800-\uDBFF]$/u,'');
 const boundary=prefix.search(/\s+\S*$/u);
 return (boundary>=MAX_TRANSPORT_NOTE_LENGTH-30?prefix.slice(0,boundary):prefix).trimEnd()+'…';
}
export const DEVICE_TRIP_LIMIT=12;
export class DeviceTripLimitError extends Error {
 readonly count: number;
 constructor(count: number) {
  super('This device has reached its '+DEVICE_TRIP_LIMIT+' saved-trip limit. Your existing trips are unchanged.');
  this.count=count;
 }
}
export function fullDeviceTripStorage(storage?: ReadStorage): DeviceTripLimitError | null {
 const count=readItineraries(storage).length;
 return count>=DEVICE_TRIP_LIMIT?new DeviceTripLimitError(count):null;
}
export function pipTripLimitMessage({count}:DeviceTripLimitError,{draft=false,chinese=false}={}){
 if(chinese)return '这台设备已保存 '+count+' 趟行程。请先到 My Trip 删除一趟，再'+(draft?'保存这份草稿。草稿仍在。':'规划新行程。');
 return 'You already have '+count+' saved trips on this device. Delete one in My Trip before '+(draft?'saving this draft. Your draft is still here.':'planning a new trip.');
}

// Natural requests such as “plan one day in Tokyo” are still new travel
// plans, not unrestricted travel chat. Normalise only this explicit pattern;
// preserve the original request in the conversation and avoid inferring dates.
export function normalizePipDayPlanRequest(text:string){
 const words=['a','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen'];
 const prefix=/^((?:(?:please|can you|could you|would you|help me)\s+)*(?:plan|draft|create|make|generate)\s+)(?:(?:me|my)\s+)?(\d{1,3}|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen)[- ]days?\s+(in|to|around)\s+(?=[\p{L}\p{M}])/iu;
 if(!prefix.test(text.trim()))return text;
 const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
 return text.trim().replace(prefix,(_m,verb:string,amount:string,where:string)=>{
  const n=words.indexOf(amount.toLowerCase());
  return verb+(n===0?1:n>0?n:Number(amount))+'-day trip '+where+' ';
 }).replace(/\bon\s+(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b/iu,
  (_m,day:string,month:string,year:string)=>'starting '+year+'-'+String(months.indexOf(month.toLowerCase())+1).padStart(2,'0')+'-'+day.padStart(2,'0'))
 .replace(/\b(one|two|three|four|five|six)\s+travell?ers?\b/iu,(_m,count:string)=>words.indexOf(count.toLowerCase())+' travelers')
 .replace(/\bdeparting\s+(?!from\b|on\b|at\b)(?=[\p{L}\p{M}])/iu,'departing from ');
}
// Keep the browser’s capacity check aligned with the server’s plan intent.
export function isPipTripCreationRequest(text:string){
 const q=normalizePipDayPlanRequest(text).trim();
 // Suggestions about a saved trip or destination are not new trip plans.
 const advice=/^(?:(?:please|can you|could you|would you)\s+)*(?:(?:suggest|give me)\s+(?:some |a few |good |the best )?(?:places|things|restaurants|activities|tips|ideas|recommendations|advice)\b|make\s+(?:changes|edits|updates|adjustments)\b)/iu.test(q);
 return !advice&&/^(?:(?:please|can you|could you|would you|i want you to|i['’]d like you to)\s+)*(?:plan|make|draft|create|build|suggest|give me|put together|generate|help me (?:plan|make|create)).{0,75}\b(?:trip|itinerary|travel plan)\b|^(?:(?:请|帮我|麻烦(?:你)?|能不能|可以帮我|我想让你)\s*)*(?:规划|安排|做|制定|设计|生成|列).{0,30}(?:行程|旅行|旅游)/iu.test(q);
}
export const MAX_DAY_STOPS=60;
export const MAX_TRIP_STOPS=400;

function confirmedPlace(value: unknown): ConfirmedPlace | undefined {
 const raw=value as Partial<Record<keyof ConfirmedPlace, unknown>> | null | undefined;
 const q=coordinate(raw?.latitude,raw?.longitude);
 if(!q||typeof raw?.id!=='string'||!raw.id||typeof raw.name!=='string'||!raw.name.trim())return undefined;
 return {id:raw.id.slice(0,300),name:raw.name.trim().slice(0,180),latitude:q.lat,longitude:q.lng};
}

export function scheduledEvent(value:unknown):ScheduledEvent|undefined{
 if(!value||typeof value!=='object')return undefined;
 const row=value as Partial<Record<keyof ScheduledEvent,unknown>>;
 const dates=eventDates(row);
 if(!dates||typeof row.id!=='string'||!row.id.startsWith('event:')||row.id.length>300)return undefined;
 const source=typeof row.source==='string'?row.source.trim().slice(0,160):'';
 const url=typeof row.url==='string'&&row.url.length<=750?safeLink(row.url):null;
 const {listedTime,...dateEvidence}=dates;
 return {...dateEvidence,...(source&&listedTime?{listedTime}:{}),id:row.id,...(source?{source}:{}),...(url?{url}:{})};
}
function identity(raw: unknown,fallback: string,used: Set<string>){
 let id=typeof raw==='string'&&/^[A-Za-z0-9:_-]{1,64}$/.test(raw)&&!used.has(raw)?raw:fallback;
 for(let suffix=1;used.has(id);suffix++)id=fallback+'-'+suffix;
 used.add(id);
 return id;
}
export function newItineraryItemId(){
 return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+':'+Math.random().toString(36).slice(2);
}

function normalizeActivity(a:RawActivity|null,editable:boolean,allowConfirmedPlaces:boolean){
 if(typeof a?.title!=='string'||!a.title.trim()||typeof a.time!=='string')throw Error('Invalid activity');
 const place=allowConfirmedPlaces?confirmedPlace(a.place):undefined;
 const eventListing=editable?scheduledEvent(a.eventListing):undefined;
 const estimate=typeof a.estimate==='number'&&Number.isFinite(a.estimate)&&a.estimate>=0?a.estimate:null;
 const estimateCurrency=a.optionalUnpaidEstimateCurrency;
 const rawEvidence=a.priceEvidence as ItineraryActivity['priceEvidence']|undefined;
 const recordedAt=typeof rawEvidence?.recordedAt==='string'&&Number.isFinite(Date.parse(rawEvidence.recordedAt))?new Date(rawEvidence.recordedAt).toISOString():undefined;
 const priceEvidence=editable&&rawEvidence&&typeof rawEvidence.source==='string'&&rawEvidence.source.trim()&&((rawEvidence.kind==='listed-free-admission'&&estimate===null&&place&&rawEvidence.placeId===place.id)||(rawEvidence.kind==='user-estimate'&&estimate!==null))?{kind:rawEvidence.kind,source:rawEvidence.source.trim().slice(0,120),...(rawEvidence.kind==='listed-free-admission'?{placeId:place!.id}:{}),...(recordedAt?{recordedAt}:{})}:undefined;
 const checkedEstimate=editable&&estimate!==null&&estimate>0&&typeof estimateCurrency==='string'&&/^[A-Z]{3}$/.test(estimateCurrency)?estimateCurrency:undefined;
 return {rawId:a.id,...(place?{place}:{}),...(eventListing?{eventListing}:{}),title:a.title.slice(0,180),time:a.time.slice(0,30),category:String(a.category||'Activity').slice(0,40),
  estimate,...(priceEvidence?{priceEvidence}:{}),...(checkedEstimate?{optionalUnpaidEstimateCurrency:checkedEstimate}:{})};
}
function readDeferred(value:unknown,activeIds:Set<string>,allowConfirmedPlaces:boolean):DeferredStop[]{
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>MAX_DEFERRED_STOPS)throw Error('The places for later list could not be read.');
 const used=new Set(activeIds);
 return value.map(value=>{
  const row=value as {stop?:RawActivity;originalDate?:unknown; kind?:unknown; hidden?:unknown}|null;
  if(!row?.stop||!validDate(row.originalDate)||typeof row.kind!=='string'||!(DEFERRED_KINDS as readonly string[]).includes(row.kind)||
   (row.hidden!==undefined&&row.hidden!==true))throw Error('A place for later could not be read.');
  const {rawId,...item}=normalizeActivity(row.stop,true,allowConfirmedPlaces);
  if(item.eventListing||typeof rawId!=='string'||!/^[A-Za-z0-9:_-]{1,64}$/.test(rawId)||used.has(rawId))throw Error('A place for later could not be read.');
  used.add(rawId);
  return {stop:{id:rawId,...item},originalDate:row.originalDate,kind:row.kind as DeferredKind,...(row.hidden?{hidden:true as const}:{})};
 });
}

function normalize(value: unknown,{editable=false,allowConfirmedPlaces=false}={}){
 const p=value as RawTrip | null | undefined;
 const maxDays=editable?MAX_TRIP_DAYS:14,maxStops=editable?MAX_DAY_STOPS:12;
 if(!p||typeof p.destination!=='string'||!p.destination.trim()||typeof p.budget!=='number'||!Number.isFinite(p.budget)||(editable?p.budget<0:p.budget<=0)||
    typeof p.currency!=='string'||!/^[A-Z]{3}$/.test(p.currency)||!Array.isArray(p.days)||p.days.length<1||p.days.length>maxDays)throw Error('Invalid itinerary');
 // Missing old dates retain their historical default, but an explicit
 // invalid saved date must not turn into today's date on an unrelated edit.
 if(editable&&p.startDate!==undefined&&p.startDate!==null&&p.startDate!==''&&!validDate(p.startDate))
  throw Error('Saved trip start date could not be read. No changes were saved.');
 const startDate=validDate(p.startDate)?p.startDate:localDate();
 if(editable&&!validDate(tripDate(startDate,p.days.length-1)))throw Error('Choose an earlier start date so every day has a date.');
 let stopCount=0;
 const days=(p.days as (RawDay | null)[]).map((d,i)=>{
  if(!d||!Array.isArray(d.items)||(!editable&&!d.items.length)||d.items.length>maxStops)throw Error('Invalid day');
  stopCount+=d.items.length;
  if(editable&&stopCount>MAX_TRIP_STOPS)throw Error('This itinerary has too many stops.');
  return {rawId:d.id,day:i+1,items:(d.items as (RawActivity | null)[]).map(a=>normalizeActivity(a,editable,allowConfirmedPlaces))};
 });
 const conversation: ItineraryDraft['conversation']=Array.isArray(p.conversation)?(p.conversation as ({role?: unknown; text?: unknown} | null)[])
  .slice(-20).flatMap(m=>m&&typeof m.text==='string'?[{role:m.role==='Pip'?'Pip':'You',text:m.text.slice(0,3000)}]:[]):[];
 const source=p.source==='manual'?{source:'manual' as const}:{};
 const departureCity=typeof p.departureCity==='string'?p.departureCity.trim().slice(0,100):'';
 return {...source,...(departureCity?{departureCity}:{}),destination:p.destination.slice(0,120),name:String(p.name||p.destination+' adventure').slice(0,100),startDate,
  accommodation:String(p.accommodation||'').slice(0,200),transport:boundedTransportNote(p.transport),
  conversation,currency:p.currency,budget:p.budget,days };
}

// The original provider contract stays strict and contains no local IDs.
export function validateItinerary(value: unknown,{allowConfirmedPlaces=false}={}): ItineraryDraft {
 const {days,...trip}=normalize(value,{allowConfirmedPlaces});
 return {...trip,days:days.map(({day,items})=>({day,items:items.map(({rawId: _id,...item})=>item)}))};
}

// Read/edit/sync/export accept an empty day and longer itineraries.
export function validateEditableItinerary(value: unknown,{allowConfirmedPlaces=true}={}): EditableItinerary {
 const {days,...trip}=normalize(value,{editable:true,allowConfirmedPlaces});
 const saved=value as {travelerCount?:unknown;budgetIntent?:unknown;budgetAllocation?:unknown;budgetScope?:unknown;planningPreferences?:unknown;arrival?:unknown;whatIfDeferred?:unknown;destinationCity?:unknown;departureLocation?:unknown};
 const travelerCount=tripTravelerCount(saved.travelerCount);
 // Old zero budgets did not distinguish these choices. Do not guess for them,
 // and clear a zero-budget choice if the traveler later sets a positive amount.
 const budgetIntent=trip.budget===0&&(saved.budgetIntent==='free'||saved.budgetIntent==='later'||saved.budgetIntent==='zero')?saved.budgetIntent:undefined;
 const budgetAllocation=validateBudgetAllocation(saved.budgetAllocation);
 const budgetScope=validateBudgetScope(saved.budgetScope,trip.currency,travelerCount);
 const planningPreferences=validateTripPreferences(saved.planningPreferences);
 const arrival=readTripArrival(saved.arrival,trip.startDate);
 const location=normalizeEventCity(saved.destinationCity);
 const destinationCity=location&&isSavedTripCity(trip.destination,location)?location:undefined;
 const origin=normalizeEventCity(saved.departureLocation);
 const departureLocation=origin&&trip.departureCity&&isSavedTripCity(trip.departureCity,origin)?origin:undefined;
 const usedDays=new Set<string>(),usedStops=new Set<string>();
 const editableDays=days.map(({rawId,day,items},i)=>({id:identity(rawId,'day-'+i,usedDays),day,
  items:items.map(({rawId:itemId,...item},j)=>({id:identity(itemId,'stop-'+i+'-'+j,usedStops),...item}))}));
 const deferred=readDeferred(saved.whatIfDeferred,usedStops,allowConfirmedPlaces);
 return {...trip,...(destinationCity?{destinationCity}:{}),...(departureLocation?{departureLocation}:{}),...(arrival?{arrival}:{}),...(travelerCount>1?{travelerCount}:{}),...(budgetIntent?{budgetIntent}:{}),...(budgetAllocation?{budgetAllocation}:{}),...(budgetScope?{budgetScope}:{}),...(planningPreferences?{planningPreferences}:{}),
  days:editableDays,...(deferred.length?{whatIfDeferred:deferred}:{})};
}

function storedRows(storage: ReadStorage): unknown[]{
 const raw=storage.getItem(itineraryKey);
 let rows: unknown;
 try{rows=raw===null?[]:JSON.parse(raw);}catch{throw Error('Saved trips could not be read. No changes were made.');}
 if(!Array.isArray(rows))throw Error('Saved trips could not be read. No changes were made.');
 return rows;
}

function readableRows(rows: unknown[],storage?:ReadStorage){
 const seen=new Set<string>(),plans: {index: number; plan: SavedItinerary; raw: RawTrip}[]=[];
 rows.forEach((value,index)=>{
  const row=value as RawTrip | null | undefined;
  if(typeof row?.id!=='string'||!row.id.trim()||row.id==='preview'||seen.has(row.id))return;
  try{
   let editable=validateEditableItinerary(row);
   if(storage&&!editable.destinationCity){
    const city=readRememberedTripCity(row.id,editable.destination,storage);
    // Validate in the same canonical order as a portable saved record.
    // Review/undo fingerprints must not change merely because a legacy
    // city moves from the cache into the saved trip on its first edit.
    if(city&&isSavedTripCity(editable.destination,city))editable=validateEditableItinerary({...editable,destinationCity:city});
   }
   const plan={...editable,id:row.id,createdAt:row.createdAt};
   plans.push({index,plan,raw:row});
   seen.add(row.id);
  }catch{/* A broken record must not hide the other trips. */}
 });
 return plans;
}
export function inspectSavedItineraries(storage?: ReadStorage): {plans:SavedItinerary[]; unreadable:boolean}{
 try{
  const source=storage??workspaceLocalStorage();
  const rows=storedRows(source);
  const plans=readableRows(rows,source).map(row=>row.plan);
  return {plans,unreadable:plans.length!==rows.length};
 }catch{return {plans:[],unreadable:true};}
}
export function readItineraries(storage?: ReadStorage): SavedItinerary[]{
 return inspectSavedItineraries(storage).plans;
}
function writeItineraries(storage: WriteStorage,rows: unknown[]){
 storage.setItem(itineraryKey,JSON.stringify(rows));
 if(typeof window!=='undefined')window.dispatchEvent(new Event(itinerariesChanged));
}
export function saveItinerary(storage: WriteStorage,draft: ItineraryDraft | EditableItinerary,{allowConfirmedPlaces=false,reviewedDraft=false}={}): SavedItinerary {
 const rows=storedRows(storage);
 const count=readableRows(rows).length;
 if(count>=DEVICE_TRIP_LIMIT)throw new DeviceTripLimitError(count);
 // Provider responses remain strict; only the explicit local review flow may
 // save a user-edited empty day (or other editable structure).
 const strictDraft=draft.source==='manual'||reviewedDraft?draft:validateItinerary(draft,{allowConfirmedPlaces});
 assertSmallTripParty(draft.travelerCount);
 const {conversation: _privateConversation,...clean}=validateEditableItinerary({...strictDraft,travelerCount:draft.travelerCount,budgetAllocation:validateBudgetAllocation(draft.budgetAllocation),budgetScope:validateBudgetScope(draft.budgetScope,draft.currency,draft.travelerCount),planningPreferences:validateTripPreferences(draft.planningPreferences)},{allowConfirmedPlaces});
 if((strictDraft as Partial<EditableItinerary>).arrival&&!clean.arrival)throw Error('Confirm arrival details before saving this trip.');
 assertArrivalChanges(undefined,clean);
 assertScheduledEventChanges({...clean,days:[]},clean);
 const plan={...clean,id:newItineraryItemId(),createdAt:new Date().toISOString()};
 assertJourneyCanBecomeActive(undefined,plan,readableRows(rows,storage).map(({plan})=>plan),storage);
 writeItineraries(storage,[plan,...rows]);
 return plan;
}
export function itineraryTotals(plan: Pick<ItineraryDraft,'days'|'budget'|'currency'>){
 const items=plan.days.flatMap(d=>d.items),estimates=items.map(a=>sameCurrencyActivityEstimate(a,plan.currency));
 const estimated=estimates.reduce<number>((sum,a)=>sum+(a??0),0);
 return {estimated,unknown:estimates.filter(a=>a===null).length,foreign:items.filter(a=>foreignActivityEstimate(a,plan.currency)).length,remaining:plan.budget-estimated};
}

export function localDate(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
export function validDate(s: unknown): s is string{return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;}
export function tripDate(start: unknown,index: number){const d=new Date((validDate(start)?start:localDate())+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+index);return d.toISOString().slice(0,10);}
export function deleteItinerary(storage: WriteStorage,id: string){
 const rows=storedRows(storage);
 if(tripCopySnapshot(rows,id)===null)return;
 writeItineraries(storage,rows.filter(row=>(row as RawTrip | null)?.id!==id));
}

// Recheck fixed-date events before writing any dates or stops. Keep pre-existing historical
// rows editable if the change does not move them, and leave every trip intact on failure.
export function assertScheduledEventChanges(previous:EditableItinerary,next:EditableItinerary){
 const previousStops=new Map(previous.days.flatMap((day,index)=>day.items.map(item=>[item.id,{date:tripDate(previous.startDate,index),time:item.time}] as const)));
 for(const [index,day] of next.days.entries()){
  const date=tripDate(next.startDate,index);
  const occurrences=new Map<string,boolean>();
  for(const item of day.items){
   if(!item.eventListing)continue;
   const previousStop=previousStops.get(item.id),changedDate=previousStop?.date!==date;
   if(changedDate&&!eventOccursOn(item.eventListing,date))
    throw Error('“'+item.title+'” is not listed for '+date+'. Listed dates: '+eventDatesLabel(item.eventListing)+'. No changes were saved.');
   const eventZone=item.eventListing.listedTime?.zone??item.eventListing.verifiedSchedule?.zone;
   if(eventZone&&next.destinationCity?.zone&&eventZone!==next.destinationCity.zone&&
      (changedDate||previousStop?.time!==item.time||previous.destinationCity?.zone!==next.destinationCity.zone))
    throw Error('The listed event uses another local timezone. Confirm its location in Agenda. No changes were saved.');
   const fixed=eventListedClock(item.eventListing);
   if(fixed&&(changedDate||previousStop?.time!==item.time)){
    const clock=dayTimeSlot(fixed),slot=dayTimeSlot(item.time);
    if(!slot||!clock||slot.from!==clock.from||clock.until!==clock.from&&slot.until!==clock.until)
     throw Error('“'+item.title+'” is listed at '+fixed+' local time. Keep the listed time or choose another event. No changes were saved.');
   }
   const hours=eventHoursForDate(item.eventListing,date);
   if(hours&&item.time.trim()&&(changedDate||previousStop?.time!==item.time)){
    const slot=dayTimeSlot(item.time),opens=dayTimeSlot(hours.opens),closes=dayTimeSlot(hours.closes);
    // An explicit clock or time range must fit the verified same-day
    // interval; an unparsed label is not evidence of an admissible time.
    if(!slot||!opens||!closes||slot.from<opens.from||slot.from>=closes.from||slot.until>closes.from)
     throw Error('“'+item.title+'” can be visited '+hours.opens+'–'+hours.closes+' local time. No changes were saved.');
   }
   if(occurrences.has(item.eventListing.id)&&(changedDate||occurrences.get(item.eventListing.id)))
    throw Error('“'+item.title+'” is already planned on '+date+'. No changes were saved.');
   occurrences.set(item.eventListing.id,changedDate);
  }
  // Compare only actual local time labels. A fixed event may not be silently
  // displaced by a newly added stop. Keep pre-existing historical conflicts
  // untouched and never reschedule other bookings on the traveler's behalf.
  for(const item of day.items){
   const fixed=eventListedClock(item.eventListing),slot=dayTimeSlot(fixed);
   if(!slot)continue;
   for(const other of day.items){
    if(other.id===item.id)continue;
    const otherTime=dayTimeSlot(other.time);
    if(!otherTime)continue;
    const overlaps=slot.from===otherTime.from||(slot.from<otherTime.from?otherTime.from<slot.until:slot.from<otherTime.until);
    if(!overlaps)continue;
    const a=previousStops.get(item.id),b=previousStops.get(other.id);
    if(a?.date===date&&a.time===item.time&&b?.date===date&&b.time===other.time)continue;
    throw Error('“'+item.title+'” overlaps “'+other.title+'”. Keep booked activities and adjust only flexible stops before adding or changing this event. No changes were saved.');
   }
  }
 }
}

// Recheck the actual arrival day at the storage boundary for every editor
// (manual, bulk move, Pip draft and adjustment). Legacy stops are not
// rewritten or blocked if their day and time were not touched.
export function assertArrivalChanges(previous:EditableItinerary|undefined,next:EditableItinerary){
 const arrival=next.arrival;
 if(previous?.arrival&&previous.startDate!==next.startDate&&!arrival)
  throw Error('Confirm the arrival details for the new start date. No changes were saved.');
 if(previous?.arrival&&!arrival)throw Error('Arrival details could not be confirmed. No changes were saved.');
 if(!arrival)return;
 const day=next.days[0];
 const oldDay=previous?.startDate===next.startDate&&previous.days[0].id===day.id?previous.days[0]:undefined;
 const sameWindow=Boolean(oldDay&&previous?.arrival?.planThatDay===arrival.planThatDay&&previous?.arrival?.time===arrival.time);
 const arrivalMinute=arrival.time?dayTimeSlot(arrival.time)?.from:undefined;
 for(const stop of day.items){
  if(sameWindow&&oldDay?.items.some(item=>item.id===stop.id&&item.time===stop.time))continue;
  if(!arrival.planThatDay)throw Error('Arrival day is left open. Move “'+stop.title+'” to a later day before saving.');
  const time=stop.time.trim();
  if(!time)continue; // Keep it on the list, but do not schedule it.
  const slot=dayTimeSlot(time);
  if(!slot)throw Error('Enter an exact local time for “'+stop.title+'” on arrival day, or leave its time blank.');
  if(arrivalMinute!==undefined&&slot.from<arrivalMinute)
   throw Error('“'+stop.title+'” starts before arrival at '+arrival.time+'. Choose a later time.');
 }
}

export function updateItinerary(storage: WriteStorage,id: string,patch: ItineraryPatch): SavedItinerary {
 const rows=storedRows(storage);
 tripCopySnapshot(rows,id);
 const entry=readableRows(rows,storage).find(({plan})=>plan.id===id);
 if(!entry)throw Error('Trip not found');
 // Read the current lifecycle at the mutation boundary. A form in another
 // tab may still look editable after this trip is archived. Corrupt lifecycle
 // records are not permission to rewrite an existing plan.
 if(readTripLifecycleForWrite(id,storage).stage==='finished')throw Error('This trip has been archived. Reopen it before editing.');
 const old=entry.plan;
 const changes=typeof patch==='function'?patch(old):patch;
 if(Object.hasOwn(changes,'travelerCount')&&changes.travelerCount!==old.travelerCount)assertSmallTripParty(changes.travelerCount);
 const {conversation: _conversation, ...clean}=validateEditableItinerary({...old,...changes});
 const next={...clean,id:old.id,createdAt:old.createdAt};
 assertScheduledEventChanges(old,next);
 assertArrivalChanges(old,next);
 if(old.startDate!==next.startDate||old.days.length!==next.days.length||old.destination!==next.destination||old.destinationCity?.zone!==next.destinationCity?.zone){
  assertJourneyCanBecomeActive(old,next,readableRows(rows,storage).map(({plan})=>plan),storage);
 }
 // Do not write new chat history, purge old chat, or rewrite unrelated records.
 rows[entry.index]={...next,...(Object.prototype.hasOwnProperty.call(entry.raw,'conversation')?{conversation:entry.raw.conversation}:{})};
 writeItineraries(storage,rows);
 return {...next,conversation:old.conversation};
}
function tripCopySnapshot(rows: unknown[],id: string): string|null{
 const matches=rows.filter(row=>row&&typeof row==='object'&&(row as RawTrip).id===id);
 if(matches.length>1||(matches.length===1&&!readableRows(matches).length))throw Error('This device already has an unreadable copy of this trip. No changes were made.');
 return matches.length?JSON.stringify(matches[0]):null;
}

export function inspectTripCopy(storage: ReadStorage,id: string){
 return tripCopySnapshot(storedRows(storage),id);
}

export function copyItineraryToDevice(storage: WriteStorage,trip: PortableItinerary,limit=DEVICE_TRIP_LIMIT,expected?:{localCopy:string|null}){
 const rows=storedRows(storage);
 const localCopy=tripCopySnapshot(rows,trip.id);
 if(expected&&localCopy!==expected.localCopy)
  throw Error('This device already has a changed copy of this trip. Check your local trip before trying again. No changes were made.');
 const readable=readableRows(rows);
 const old=readable.find(({plan})=>plan.id===trip.id);
 if(!old&&readable.length>=limit)throw Error('This device has reached its '+limit+' saved-trip limit. Your existing trips are unchanged.');
 assertJourneyCanBecomeActive(old?.plan,trip,readable.map(({plan})=>plan),storage);
 if(old){
  rows[old.index]={...trip,...(Object.prototype.hasOwnProperty.call(old.raw,'conversation')?{conversation:old.raw.conversation}:{})};
 }else rows.unshift(trip);
 writeItineraries(storage,rows);
}

export function formatTripCity(value:string){
 return value.trim().replace(/\s+/g,' ').replace(/(^|[\s,.'’\-])(\p{Ll})/gu,(_,separator:string,letter:string)=>separator+letter.toUpperCase());
}

export function buildStarterItinerary({destination,departureCity,startDate,days,currency,budget,travelerCount,budgetIntent,budgetAllocation,destinationCity,departureLocation}: StarterOptions){
 if(typeof destination!=='string'||!destination.trim())throw Error('Enter a destination.');
 if(!validDate(startDate))throw Error('Choose a valid start date.');
 if(!Number.isInteger(days)||days<1||days>MAX_TRIP_DAYS)throw Error('Choose 1 to '+MAX_TRIP_DAYS+' days.');
 assertSmallTripParty(travelerCount);
 return validateEditableItinerary({source:'manual',destination:formatTripCity(destination),name:formatTripCity(destination).split(',')[0]+' adventure',departureCity:typeof departureCity==='string'?formatTripCity(departureCity):undefined,startDate,currency,budget,travelerCount,budgetIntent,budgetAllocation,destinationCity,departureLocation,days:Array.from({length:days},()=>({items:[]}))});
}
