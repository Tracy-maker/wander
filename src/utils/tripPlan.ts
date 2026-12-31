import {verifiedSchedule,localEventHours,verifiedScheduleDates} from './eventHours.ts';
import type {VerifiedSchedule} from './eventHours.ts';
import {coordinate,safeLink} from './mapData.mjs';
import {distanceKm} from './discovery.mjs';
import {LOCAL_CURRENCIES,currencyDecimals} from './tripCurrency.mjs';
import {favoriteCityFromLabel,normalizeFavoriteCity} from './favoriteCities.mjs';
import type {FavoriteCity} from './favoriteCities.mjs';
export type PlaceKind = 'food' | 'attraction' | 'event';
export type Admission = 'free' | 'paid' | 'unknown';
export type ExpenseCategory = 'Food' | 'Groceries' | 'Tickets' | 'Transport' | 'Fuel' | 'Accommodation' | 'Shopping' | 'Travel fees' | 'Other';
export interface SavedPlace {
  id: string;
  kind: PlaceKind;
  name: string;
  address: string;
  url: string | null;
  latitude: number | null;
  longitude: number | null;
  admission: Admission;
  start: string | null;
  end: string | null;
  listedDates?: string[];
  verifiedSchedule?:VerifiedSchedule;
  listedTime?:ListedEventTime;
  scheduleUnverified?:true;
  source?: string;
  city?: FavoriteCity;
}
export interface Expense {
  id: string;
  name: string;
  amount: number;
  day: string;
  category: ExpenseCategory;
  currency: string;
  itineraryId?: string;
  status?: 'planned';
  plannedAmount?: number;
}
export interface TripState {
  saved: SavedPlace[];
  days: Record<string, string[]>;
  currency: string;
  currencyManual?: boolean;
  budget: number;
  budgets: Record<string, number>;
  expenses: Expense[];
}
type RawSavedPlace = Partial<Record<keyof SavedPlace, unknown>>;
type RawExpense = Partial<Record<keyof Expense, unknown>>;
type RawTripState = Partial<Record<keyof TripState, unknown>>;
type Location = {latitude?: unknown; longitude?: unknown};
type DiscoveryPlace = Location & {id: string | number; name: string; address?: string; officialWebsite?: string; web_url?: string; website?: string | null; guideUrl?: string; admission?: string};
type DiscoveryEvent = Location & {id: string | number; title: string; venue?: string; address?: string; url?: string; cost?: string; source?: string; start?: string; end?: string; listedDates?: string[];verifiedSchedule?:VerifiedSchedule;localStartTime?:string;localEndTime?:string;scheduleUnverified?:true};
type WeatherPreference = 'indoor' | 'outdoor' | 'neutral';
type WeatherInput = {current?: {code?: number | null; wind?: number | null}; days?: {rain?: number | null; high?: number | null}[]};
type CategorySpend = {category: ExpenseCategory; currency: string; amount: number};
export const STORAGE='wanderwhiz.trip.v1';
export const CURRENCIES=LOCAL_CURRENCIES;
export const CATEGORIES: ExpenseCategory[]=['Food','Groceries','Tickets','Transport','Fuel','Accommodation','Shopping','Travel fees','Other'];
export const localDay=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export const validDay=(s: unknown): s is string=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export const actualExpenseDateError=(value:unknown,today=localDay())=>!validDay(value)?
 'Choose a valid date.':value>today?'Actual spending can only be logged for today or an earlier date.':'';

type EventDatesInput={start?: unknown;end?: unknown;listedDates?: unknown;scheduleUnverified?: unknown;verifiedSchedule?:unknown;listedTime?:unknown};
export type ListedEventTime={start:string;end?:string;zone:string};
export type EventDates={start:string;end:string;listedDates?:string[];verifiedSchedule?:VerifiedSchedule;listedTime?:ListedEventTime};
const localClock=(value:unknown):value is string=>typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
function listedEventTime(value:unknown):ListedEventTime|undefined{
 const row=value as Partial<ListedEventTime>|null;
 if(!row||!localClock(row.start)||typeof row.zone!=='string'||row.zone.length>80)return;
 try{new Intl.DateTimeFormat('en',{timeZone:row.zone});}catch{return;}
 return {start:row.start,...(localClock(row.end)&&row.end>row.start?{end:row.end}:{}),zone:row.zone};
}
/** A sourced one-date session only. Opening hours are not a fixed visit interval. */
export function eventListedClock(input:EventDatesInput|undefined):string{
 const time=input?.start===input?.end?listedEventTime(input?.listedTime):undefined;
 return time?time.start+(time.end?'–'+time.end:''):'';
}
export function eventDates(value:EventDatesInput|undefined):EventDates|undefined{
 if(value?.scheduleUnverified===true||!validDay(value?.start))return undefined;
 const start=value.start,end=validDay(value.end)&&value.end>=start?value.end:start;
 const checked=verifiedSchedule(value.verifiedSchedule);
 if(value.verifiedSchedule!==undefined){
  if(!checked||checked.from!==start||checked.to!==end)return;
  return {start,end,verifiedSchedule:checked,listedDates:verifiedScheduleDates(checked)};
 }
 const listedDates=Array.isArray(value.listedDates)
  ?[...new Set(value.listedDates.slice(0,366).filter(validDay).filter(date=>date>=start&&date<=end))].sort():[];
 const time=start===end?listedEventTime(value.listedTime):undefined;
 return {start,end,...(listedDates.length?{listedDates}:{}),...(time?{listedTime:time}:{})};
}
export function eventOccursOn(input:EventDatesInput|undefined,day:string){
 if(input?.scheduleUnverified===true||!validDay(input?.start)||!validDay(day)||day<input.start)return false;
 const end=validDay(input.end)&&input.end>=input.start?input.end:input.start;
 if(input.verifiedSchedule!==undefined){
  const schedule=verifiedSchedule(input.verifiedSchedule);
  return !!schedule&&schedule.from===input.start&&schedule.to===end&&!!localEventHours(schedule,day);
 }
 return day<=end&&(!Array.isArray(input.listedDates)||!input.listedDates.length||input.listedDates.includes(day));
}
export function eventHoursForDate(input:EventDatesInput|undefined,day:string){
 const schedule=verifiedSchedule(input?.verifiedSchedule);
 return schedule&&eventOccursOn(input,day)?localEventHours(schedule,day):undefined;
}
const listingDateFormatter=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
export function eventDatesLabel(input:EventDatesInput|undefined){
 const dates=eventDates(input);
 if(!dates)return '';
 const format=(date:string)=>listingDateFormatter.format(new Date(date+'T12:00:00Z'));
 if(dates.listedDates){
  const runs:{from:string;to:string}[]=[];
  for(const date of dates.listedDates){
   const last=runs.at(-1);
   if(last&&shiftDay(last.to,1)===date)last.to=date;else runs.push({from:date,to:date});
  }
  return runs.map(run=>run.from===run.to?format(run.from):format(run.from)+' – '+format(run.to)).join(', ');
 }
 return dates.start===dates.end?format(dates.start):format(dates.start)+' – '+format(dates.end);
}
const str=(v: unknown,n=200)=>typeof v==='string'?v.trim().slice(0,n):'';
const cost=(v: unknown): Admission=>v==='free'||v==='paid'?v:'unknown';
export function savedItem(input: unknown): SavedPlace | null {const p=input as RawSavedPlace | null | undefined;if(!p||!['food','attraction','event'].includes(p.kind as string)||!str(p.id,300)||!str(p.name))return null;
 const q=coordinate(p.latitude,p.longitude),city=normalizeFavoriteCity(p.city);
 const schedule=p.kind==='event'?verifiedSchedule(p.verifiedSchedule):undefined;
 if(p.kind==='event'&&p.verifiedSchedule!==undefined&&(!schedule||schedule.from!==p.start||schedule.to!==p.end))return null;
 const listedDates=p.kind==='event'&&Array.isArray(p.listedDates)?[...new Set(p.listedDates.slice(0,366).filter(validDay))].sort():[];
 const source=p.kind==='event'?str(p.source,160):'';
 const time=source&&p.scheduleUnverified!==true&&validDay(p.start)&&p.start===p.end&&!schedule?listedEventTime(p.listedTime):undefined;
 return {...(schedule?{verifiedSchedule:schedule}:{}),...(p.kind==='event'&&p.scheduleUnverified===true?{scheduleUnverified:true as const}:{}),...(time?{listedTime:time}:{}),...(city?{city}:{}),...(listedDates.length?{listedDates}:{}),...(source?{source}:{}),id:str(p.id,300),kind:p.kind as PlaceKind,name:str(p.name),address:str(p.address,350),url:safeLink(p.url),latitude:q?.lat??null,longitude:q?.lng??null,admission:cost(p.admission),start:validDay(p.start)?p.start:null,end:validDay(p.end)?p.end:null};}
export const placeItem=(p: DiscoveryPlace,kind: 'food' | 'attraction',city?: FavoriteCity)=>savedItem({city,id:kind+':'+p.id,kind,name:p.name,address:p.address,latitude:p.latitude,longitude:p.longitude,url:p.officialWebsite||p.web_url||p.website||p.guideUrl,admission:p.admission});
// Keep the v1 wire kind and all existing fields intact. New lodging favorites
// reserve a distinct ID namespace; old attraction favorites are never guessed.
const accommodationFavoritePrefix='accommodation:';
export const isAccommodationFavorite=(p:Pick<SavedPlace,'id'|'kind'>|undefined|null)=>
 Boolean(p?.kind==='attraction'&&p.id.startsWith(accommodationFavoritePrefix)&&p.id.length>accommodationFavoritePrefix.length);
export function accommodationFavorite(p:DiscoveryPlace,city?:FavoriteCity){
 const legacy=placeItem(p,'attraction',city),id=String(p.id).trim();
 if(!legacy||!id||accommodationFavoritePrefix.length+id.length>300)return null;
 return savedItem({...legacy,id:accommodationFavoritePrefix+id,admission:'unknown'});
}
const favoriteIdentity=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
/** Only a witnessed exact legacy provider ID + same place is counted as already saved. */
export function matchingLegacyAccommodation(saved:readonly SavedPlace[],stay:SavedPlace|null|undefined){
 if(!stay||!isAccommodationFavorite(stay))return undefined;
 const legacyId='attraction:'+stay.id.slice(accommodationFavoritePrefix.length);
 return saved.find(p=>{
  if(p.id!==legacyId||p.kind!=='attraction'||favoriteIdentity(p.name)!==favoriteIdentity(stay.name))return false;
  if(p.city?.country&&stay.city?.country&&p.city.country!==stay.city.country)return false;
  const a=coordinate(p.latitude,p.longitude),b=coordinate(stay.latitude,stay.longitude);
  return a&&b?distanceKm(a,b)<=0.02:!a&&!b&&!!p.address&&favoriteIdentity(p.address)===favoriteIdentity(stay.address);
 });
}
export const eventItem=(e: DiscoveryEvent,city: {name: string; country?: string;zone?:string})=>savedItem({city:favoriteCityFromLabel(city.name,city.country),id:'event:'+e.id,kind:'event',name:e.title,address:[e.venue,e.address&&!String(e.venue||'').includes(e.address)?e.address:'',city.name].filter(Boolean).join(' · '),latitude:e.latitude,longitude:e.longitude,url:e.url,source:e.source,admission:e.cost,start:e.start,end:e.end,listedDates:e.listedDates,verifiedSchedule:e.verifiedSchedule,scheduleUnverified:e.scheduleUnverified,...(!e.scheduleUnverified&&e.source&&city.zone&&e.start===e.end&&!e.verifiedSchedule?{listedTime:{start:e.localStartTime,end:e.localEndTime,zone:city.zone}}:{})});
const decimals=currencyDecimals;
export function minorUnits(value: unknown,c='AUD'){const s=String(value??'').trim(),d=decimals(c);if(!/^\d{1,10}(\.\d{1,4})?$/.test(s)||((s.split('.')[1]||'').length>d))return null;const [w,f='']=s.split('.');const n=Number(w)*10**d+Number(f.padEnd(d,'0')||0);return validAmount(n)?n:null;}
const validAmount=(n: unknown): n is number=>Number.isSafeInteger(n)&&(n as number)>=0&&(n as number)<=999999999999;
export const emptyTrip=(): TripState=>({saved:[],days:{},currency:'AUD',budget:0,budgets:{},expenses:[]});
export function sanitizeTrip(value: unknown): TripState {const out=emptyTrip();if(!value||typeof value!=='object')return out;const v=value as RawTripState;const seen=new Set<string>();for(const raw of Array.isArray(v.saved)?v.saved.slice(0,200):[]){const p=savedItem(raw);if(p&&!seen.has(p.id)){seen.add(p.id);out.saved.push(p);}}for(const [day,ids] of Object.entries(v.days||{}).slice(0,180)){if(validDay(day)&&Array.isArray(ids))out.days[day]=[...new Set(ids.filter((id): id is string=>seen.has(id)))].slice(0,20);}if(CURRENCIES.includes(v.currency as string)){out.currency=v.currency as string;if(v.currencyManual===true)out.currencyManual=true;}if(validAmount(v.budget))out.budget=v.budget;if(v.budgets&&typeof v.budgets==='object'){for(const [code,n] of Object.entries(v.budgets))if(CURRENCIES.includes(code)&&validAmount(n))out.budgets[code]=n;}else if(out.budget)out.budgets[out.currency]=out.budget;const used=new Set<unknown>();for(const e of (Array.isArray(v.expenses)?v.expenses.slice(0,500):[]) as (RawExpense | null | undefined)[]){if(e&&str(e.id)&&!used.has(str(e.id))&&str(e.name)&&validAmount(e.amount)&&((e.status==='planned'&&e.amount===0&&validAmount(e.plannedAmount)&&e.plannedAmount>0)||(e.status===undefined&&e.plannedAmount===undefined&&e.amount>0))&&validDay(e.day)&&CATEGORIES.includes(e.category as ExpenseCategory)){used.add(str(e.id));out.expenses.push({id:str(e.id),name:str(e.name),amount:e.amount,...(e.status==='planned'?{status:'planned' as const,plannedAmount:e.plannedAmount as number}:{}),day:e.day,category:e.category as ExpenseCategory,currency:CURRENCIES.includes(e.currency as string)?e.currency as string:out.currency,...(typeof e.itineraryId==='string'&&/^[A-Za-z0-9:_-]{1,160}$/.test(e.itineraryId)?{itineraryId:e.itineraryId}:{})});}}return out;}
// A v1 migration may add defaults, but must never silently discard rows.
export function parseStoredTrip(raw:string|null):{record:Record<string,unknown>;trip:TripState}{
 const data:unknown=raw===null?{}:JSON.parse(raw);
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Unrecognized local travel data.');
 const record=data as Record<string,unknown>;
 const known=['saved','expenses','days','currency','currencyManual','budget','budgets'];
 if((Object.keys(record).length>0&&!known.some(key=>Object.hasOwn(record,key)))||
    ['saved','expenses'].some(key=>Object.hasOwn(record,key)&&!Array.isArray(record[key]))||
    ['days','budgets'].some(key=>Object.hasOwn(record,key)&&(!record[key]||typeof record[key]!=='object'||Array.isArray(record[key])))){
  throw Error('Unrecognized local travel data.');
 }
 // Absence of currency on an old receipt is the supported v1 migration.
 // An explicit unknown currency cannot safely be relabeled to the current
 // ledger currency: even the minor-unit scale may be different.
 const unsupportedCurrency=(value:unknown)=>value!==undefined&&value!==null&&value!==''&&!CURRENCIES.includes(value as string);
 if(unsupportedCurrency(record.currency)||(Array.isArray(record.expenses)&&record.expenses.some(value=>unsupportedCurrency((value as RawExpense|null)?.currency))))
  throw Error('A saved currency is not supported. Original spending records were kept.');
 const trip=sanitizeTrip(record);
 const days=record.days as Record<string,unknown>|undefined;
 const budgets=record.budgets as Record<string,unknown>|undefined;
 if((Array.isArray(record.saved)&&trip.saved.length!==record.saved.length)||
    (Array.isArray(record.expenses)&&trip.expenses.length!==record.expenses.length)||
    (days&&Object.entries(days).some(([key,items])=>!Array.isArray(items)||trip.days[key]?.length!==items.length))||
    (budgets&&Object.keys(budgets).length!==Object.keys(trip.budgets).length)||
    (Object.hasOwn(record,'budget')&&!validAmount(record.budget))){
  throw Error('Some saved travel records could not be read without removing data.');
 }
 return {record,trip};
}
export function removeSaved(t: TripState,id: string){return {...t,saved:t.saved.filter(p=>p.id!==id),days:Object.fromEntries(Object.entries(t.days).map(([d,a])=>[d,a.filter(x=>x!==id)]))};}
export function toggleSaved(t: TripState,item: unknown){const p=savedItem(item);if(!p)return t;if(t.saved.some(x=>x.id===p.id))return removeSaved(t,p.id);return t.saved.length>=200?t:{...t,saved:[...t.saved,p]};}
export const canPlan=(item: SavedPlace | undefined,day: string)=>validDay(day)&&!!item&&!isAccommodationFavorite(item)&&(item.kind!=='event'||eventOccursOn(item,day));
export function addStop(t: TripState,day: string,id: string){const p=t.saved.find(x=>x.id===id),ids=t.days[day]||[];if(!canPlan(p,day)||ids.includes(id)||ids.length>=20||(!t.days[day]&&Object.keys(t.days).length>=180))return t;return {...t,days:{...t.days,[day]:[...ids,id]}};}
export function removeStop(t: TripState,day: string,id: string){return {...t,days:{...t.days,[day]:(t.days[day]||[]).filter(x=>x!==id)}};}
export function moveStop(t: TripState,day: string,id: string,delta: number){const ids=[...(t.days[day]||[])],i=ids.indexOf(id),j=i+delta;if(i<0||j<0||j>=ids.length||![-1,1].includes(delta))return t;[ids[i],ids[j]]=[ids[j],ids[i]];return {...t,days:{...t.days,[day]:ids}};}
const point=(p: Location | undefined)=>coordinate(p?.latitude,p?.longitude);
export function nearbyOrder<T extends Location>(items: T[]): T[]{const located=items.filter(point),unknown=items.filter(p=>!point(p));if(!located.length)return items;const ordered=[located.shift()!];while(located.length){const a=point(ordered.at(-1));located.sort((x,y)=>distanceKm(a!,x)-distanceKm(a!,y));ordered.push(located.shift()!);}return [...ordered,...unknown];}
export function routeLink(items: SavedPlace[],mode='walking'){if(!['walking','driving'].includes(mode)||items.length<2||items.length>5||items.some(p=>!point(p)))return null;const coords=items.map(p=>p.latitude+','+p.longitude),origin=coords.shift()!,destination=coords.pop()!;const p=new URLSearchParams({api:'1',origin,destination,travelmode:mode});if(coords.length)p.set('waypoints',coords.join('|'));return 'https://www.google.com/maps/dir/?'+p;}
// Actual amount stays zero for scheduled rows so older clients fail closed
// rather than silently treating an unpaid scheduled expense as a receipt.
export const isPlannedExpense=(e:Expense)=>e.status==='planned';
export const expenseAmount=(e:Expense)=>isPlannedExpense(e)?e.plannedAmount??0:e.amount;
export const isActualExpense=(e:Expense,today=localDay())=>!isPlannedExpense(e)&&e.amount>0&&!actualExpenseDateError(e.day,today);
export function markExpensePaid(e:Expense,today=localDay()):Expense|null{
 if(!isPlannedExpense(e)||actualExpenseDateError(e.day,today)||!validAmount(e.plannedAmount)||e.plannedAmount<=0)return null;
 const {status,plannedAmount,...rest}=e;
 return {...rest,amount:plannedAmount};
}
export const totalSpent=(t: TripState,c=t.currency,today=localDay())=>t.expenses.reduce((n,e)=>n+(isActualExpense(e,today)&&(!c||(e.currency||t.currency)===c)?e.amount:0),0);
export function budgetFor(t: TripState,c: string){return t.budgets?.[c]??0;}
export function changeTripCurrency(t: TripState,c: string){return CURRENCIES.includes(c)&&c!==t.currency?{...t,currency:c,budget:0,budgets:t.budgets||{},expenses:t.expenses.map(e=>({...e,currency:e.currency||t.currency}))}:t;}
export function setCurrencyBudget(t: TripState,c: string,n: unknown){return CURRENCIES.includes(c)&&validAmount(n)?{...t,budget:0,budgets:{...t.budgets,[c]:n}}:t;}
export const money=(n: number,c: string)=>{const d=decimals(c);return new Intl.NumberFormat('en',{style:'currency',currency:c,minimumFractionDigits:d,maximumFractionDigits:d}).format(n/10**d);};
export const amountText=(n: number,c: string)=>String(n/10**decimals(c));
export function weatherPreference(w: WeatherInput | null | undefined): WeatherPreference{if(!w?.current||!Number.isFinite(w.current.code))return 'neutral';const c=w.current,d=w.days?.[0]||{};if([51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99].includes(c.code!)||d.rain!>=60||c.wind!>=35||d.high!>=35)return 'indoor';if([0,1,2].includes(c.code!)&&d.rain!=null&&d.rain<40)return 'outdoor';return 'neutral';}
export function setting(p: {kind?: unknown}){const k=String(p.kind||'').toLowerCase();return ['museum','gallery','aquarium'].includes(k)?'indoor':['park','garden','viewpoint','zoo'].includes(k)?'outdoor':'unknown';}
export function weatherOrder<T extends {kind?: unknown; admission?: unknown}>(items: T[],preference: WeatherPreference,freeFirst=false){if(preference==='neutral')return items;const costs={free:0,unknown:1,paid:2};return [...items].sort((a,b)=>(freeFirst?(costs[cost(a.admission)]-costs[cost(b.admission)]):0)||Number(setting(b)===preference)-Number(setting(a)===preference));}

export function monthCells(month: unknown): (string | null)[]{
 if(typeof month!=='string'||!/^\d{4}-\d{2}$/.test(month)||!validDay(month+'-01'))return [];
 const d=new Date(month+'-01T12:00:00Z'),offset=(d.getUTCDay()+6)%7;
 const end=new Date(d);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
 const days=Array.from({length:end.getUTCDate()},(_,i)=>month+'-'+String(i+1).padStart(2,'0'));
 return [...Array(offset).fill(null),...days,...Array((7-(offset+days.length)%7)%7).fill(null)];
}
export function shiftMonth(month: string,delta: number){const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);return d.toISOString().slice(0,7);}
export function shiftDay(day: string,delta: number){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);}
export function spendingByDay(t: TripState,today=localDay()){const totals: Record<string, Record<string, number>>={};for(const e of t.expenses){const c=e.currency||t.currency;if(!isActualExpense(e,today)||!CURRENCIES.includes(c))continue;const day=totals[e.day]||(totals[e.day]={});day[c]=(day[c]||0)+e.amount;}return totals;}
export function spendingForMonth(t: TripState,month: string,today=localDay()){const totals: Record<string, number>={};for(const [day,amounts] of Object.entries(spendingByDay(t,today)))if(day.startsWith(month+'-'))for(const [c,n] of Object.entries(amounts))totals[c]=(totals[c]||0)+n;return totals;}

export const CATEGORY_ICONS={Food:'🍴',Groceries:'🛒',Tickets:'🎟️',Transport:'🚆',Fuel:'⛽',Accommodation:'🏨',Shopping:'🛍️','Travel fees':'🏷️',Other:'🧾'};
export function dailyCategories(trip: TripState,today=localDay()){const out: Record<string,Record<string,CategorySpend>>={};for(const e of trip.expenses||[]){if(!isActualExpense(e,today)||!CATEGORIES.includes(e.category)||!CURRENCIES.includes(e.currency||trip.currency)||!Number.isSafeInteger(e.amount)||e.amount<=0)continue;const currency=e.currency||trip.currency,day=out[e.day]||(out[e.day]={}),id=e.category+'|'+currency;const row=day[id]||(day[id]={category:e.category,currency,amount:0});row.amount+=e.amount;}return Object.fromEntries(Object.entries(out).map(([day,rows])=>[day,Object.values(rows)]));}

export function amountError(value: unknown,currency: string,allowZero=false){
 const raw=String(value??'').trim();
 if(!raw)return 'Enter an amount in '+currency+'.';
 const n=minorUnits(raw,currency);
 if(n===null)return 'Enter a valid number in '+currency+' (up to '+currencyDecimals(currency)+' decimal places).';
 if(n===0&&!allowZero)return 'Amount must be greater than zero.';
 return '';
}
