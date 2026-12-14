/**
 * Pure reference policy for Beta 7 review. Not yet connected to storage or UI.
 * Dates are city-local calendar labels; overlap is a prompt, not a UTC collision.
 */
export type ArrivalPeriod='morning'|'afternoon'|'evening'|'unknown';
export type DayPreference='both'|'food'|'sights';
export type TripWindow={id:string;destination:string;startDate:string;endDate:string;localCurrency?:string};
export type HandoffCandidate={priorTripId:string;destination:string;from:string;to:string;kind:'boundary'|'overlap';currencies:string[];needsCurrencyConfirmation:boolean;currencyUnknown:boolean};
const isoDay=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const isoCurrency=(value:unknown):value is string=>typeof value==='string'&&/^[A-Z]{3}$/.test(value);
function validWindow(w:TripWindow){
 if(!w.id||!w.destination.trim()||!isoDay(w.startDate)||!isoDay(w.endDate)||w.endDate<w.startDate)throw Error('Choose a valid trip and local date range.');
}
export function findTripHandoffs(next:TripWindow,saved:readonly TripWindow[]):HandoffCandidate[]{
 validWindow(next);
 return saved.flatMap(old=>{
  if(old.id===next.id)return [];
  validWindow(old);
  const from=old.startDate>next.startDate?old.startDate:next.startDate;
  const to=old.endDate<next.endDate?old.endDate:next.endDate;
  if(from>to)return [];
  const currencies=[...new Set([old.localCurrency,next.localCurrency].filter(isoCurrency))];
  const currencyUnknown=!isoCurrency(old.localCurrency)||!isoCurrency(next.localCurrency);
  return [{priorTripId:old.id,destination:old.destination,from,to,kind:old.endDate===next.startDate?'boundary' as const:'overlap' as const,currencies,needsCurrencyConfirmation:!currencyUnknown&&currencies.length>1,currencyUnknown}];
 });
}
type Slot={kind:'food'|'sight';label:string;period:Exclude<ArrivalPeriod,'unknown'>};
const pairs:Record<Exclude<ArrivalPeriod,'unknown'>,readonly Slot[]>={
 morning:[{kind:'food',label:'Breakfast',period:'morning'},{kind:'sight',label:'Morning sight',period:'morning'}],
 afternoon:[{kind:'food',label:'Lunch',period:'afternoon'},{kind:'sight',label:'Afternoon sight',period:'afternoon'}],
 evening:[{kind:'food',label:'Dinner',period:'evening'},{kind:'sight',label:'Evening sight',period:'evening'}]
};
export type DayPolicy={status:'ready'|'clarify'|'free';slots:Slot[]};
/**
 * Return semantic suggestions, never fixed venue or clock time. A caller must
 * check real opening hours, local arrival/transport buffers and user constraints.
 * An exact late arrival is intentionally handled by the review layer, not guessed.
 */
export function defaultDayPolicy(input:{arrivalDay:boolean;arrivalPeriod?:ArrivalPeriod;planArrival?:boolean;preference?:DayPreference;feasible?:boolean}):DayPolicy{
 const pref=input.preference??'both';
 if(input.arrivalDay){
  if(input.planArrival===false)return {status:'free',slots:[]};
  if(input.planArrival!==true||!input.arrivalPeriod||input.arrivalPeriod==='unknown'||input.feasible===false)return {status:'clarify',slots:[]};
 }
 const base=input.arrivalDay?pairs[input.arrivalPeriod as Exclude<ArrivalPeriod,'unknown'>]:[...pairs.morning,...pairs.afternoon,...pairs.evening];
 return {status:'ready',slots:base.filter(s=>pref==='both'||(pref==='food'?s.kind==='food':s.kind==='sight')).map(s=>({...s}))};
}
export type HandoffPayment={id:string;itineraryId?:string;day:string;currency:string;minorAmount:number};
/** Each payment is counted once, by its original currency. No implicit FX. */
export function originalCurrencyTotals(rows:readonly HandoffPayment[],day:string,tripId?:string){
 if(!isoDay(day))throw Error('Choose a valid payment date.');
 const seen=new Set<string>(),totals:Record<string,number>={};
 for(const row of rows){
  if(!row.id||seen.has(row.id))throw Error('Duplicate or missing payment ID.');
  seen.add(row.id);
  if(!isoDay(row.day)||!isoCurrency(row.currency)||!Number.isSafeInteger(row.minorAmount)||row.minorAmount<=0)throw Error('Invalid original payment.');
  if(row.day!==day||(tripId!==undefined&&row.itineraryId!==tripId))continue;
  const next=(totals[row.currency]??0)+row.minorAmount;
  if(!Number.isSafeInteger(next))throw Error('Payment total exceeds supported precision.');
  totals[row.currency]=next;
 }
 return totals;
}
