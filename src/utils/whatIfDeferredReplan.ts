import {coordinate} from './mapData.mjs';
import {MAX_DAY_STOPS,MAX_TRIP_STOPS,validDate,type EditableActivity,type EditableItinerary,type SavedItinerary} from './pipItinerary.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import type {Expense} from './tripPlan.mjs';
import type {TripLifecycle} from './tripLifecycle.ts';
import {whatIfDay,whatIfStopStarted} from './whatIfDay.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import type {SimulationContext} from './whatIfSimulation.ts';
import type {WalkLookup,WalkPoint} from './walkLessSimulation.ts';
import {walkingReferenceTime} from './walkingNetworkEvidence.ts';
import {recentMappedRainHours} from './rainVisitEvidence.ts';
import {distanceKm,recentAttractionPlaces,type MappedPlace} from './discovery.ts';
import {isSavedTripCity} from './itineraryDestination.ts';
import type {EventCity} from './eventCities.mjs';

type Life=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
type Evidence={city:EventCity;expenses:readonly Expense[];notBefore?:number;places?:readonly MappedPlace[];isWeatherSuitable?:(date:string,from:number,until:number)=>boolean};
export type DeferredMove=Readonly<{stopId:string;date:string;dayId:string;from:string;until:string;stopTitle:string;walkingMinutes:number;geoapify?:boolean;hoursSource:string;estimatedAdmission:number;currency:string}>;
const proofs=new WeakMap<DeferredMove,{stamp:string;from:number;latestDeparture:number;after:Pick<EditableItinerary,'days'|'whatIfDeferred'>;expiry:number}>();
const planStamp=(plan:SavedItinerary,life:Life,c:SimulationContext,expenses:readonly Expense[])=>JSON.stringify([plan,life,c.dayId,c.localToday,[...c.lockedIds].sort(),expenses]);
const clock=(m:number)=>[Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':');
const point=(stop:EditableActivity):WalkPoint|null=>{
 const p=coordinate(stop.place?.latitude,stop.place?.longitude);
 return p?[p.lat,p.lng]:null;
};
/** Check only an insertion between two existing confirmed places. Keep every
 * other visit in place. No selected time when venue hours, routes, or safety
 * evidence are unavailable. Reads cached checked data first; supplied places
 * must come from the existing checked attraction feed, not generated copy. */
export async function suggestDeferredMove(plan:SavedItinerary,life:Life,c:SimulationContext,stopId:string,e:Evidence,lookup:WalkLookup,signal:AbortSignal):Promise<DeferredMove|null>{
 const target=whatIfDay(plan,life,c), row=plan.whatIfDeferred?.find(x=>!x.hidden&&x.stop.id===stopId);
 if(!target||!row||!validDate(row.originalDate)||!isSavedTripCity(plan.destination,e.city,true)||plan.accommodation.trim()||
  (plan.transport.trim()&&!/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim()))||
  target.day.items.length>=MAX_DAY_STOPS||plan.days.reduce((sum,d)=>sum+d.items.length,0)>=MAX_TRIP_STOPS)return null;
 const {day,date}=target;
 if(date<row.originalDate||stopChangeProtection(row.stop,life,c)||e.expenses.some(x=>
  (!x.itineraryId||x.itineraryId===plan.id)&&x.amount>0&&x.category==='Tickets'&&x.day===row.originalDate))return null;
 const duration=dayTimeSlot(row.stop.time), pin=point(row.stop);
 if(!pin||!duration||duration.until<=duration.from)return null;
 const ask=Math.max(date===c.localToday?c.localMinute!+1:0,e.notBefore??0);
 if(!Number.isInteger(ask)||ask<0||ask>=1440||day.items.length<2)return null;
 const slots=day.items.map(item=>dayTimeSlot(item.time));
 for(let i=0;i<slots.length;i++){
  const slot=slots[i],prev=slots[i-1];
  if(!slot||slot.until<=slot.from||(prev&&prev.until>slot.from))return null;
 }
 const appearance=(e.places??recentAttractionPlaces(e.city,e.city.name)).find(p=>
  p.id===row.stop.place?.id&&!p.dissolved&&!p.historical&&p.rainVisit?.entity===p.id&&p.admission==='free'&&
  distanceKm({lat:pin[0],lng:pin[1]},p)<=.08&&
  distanceKm({lat:pin[0],lng:pin[1]},p.rainVisit)<=.08);
 // No trustworthy amount for a different date unless the existing feed shows free
 // admission; a former ticket estimate is not evidence for that new time.
 if(!appearance||(row.stop.estimate??0)>0)return null;
 const venue=recentMappedRainHours(appearance.rainVisit,e.city,c.localToday,date);
 if(!venue)return null;
 const opens=dayTimeSlot(venue.hours.opens)?.from, closes=venue.hours.closes==='24:00'?1440:dayTimeSlot(venue.hours.closes)?.from;
 if(opens===undefined||closes===undefined)return null;
 const length=duration.until-duration.from;
 let checked=0;
 const minutes=async(origin:WalkPoint,destination:WalkPoint)=>{
  if(origin[0]===destination[0]&&origin[1]===destination[1])return {minutes:0,geoapify:false};
  try{
   const leg=await lookup({origin,destination,date,time:walkingReferenceTime},signal);
   return leg?.source.trim()&&Number.isFinite(leg.seconds)&&leg.seconds>0&&Number.isFinite(leg.metres)&&leg.metres>0?{minutes:Math.ceil(leg.seconds/60),geoapify:leg.source==='geoapify'}:null;
  }catch(error){signal.throwIfAborted();return null;}
 };
 for(let i=1;i<day.items.length;i++){
  signal.throwIfAborted();
  const before=slots[i-1]!,next=slots[i]!;
  if(Math.max(before.until,ask,opens)+length>Math.min(next.from,closes))continue;
  const origin=point(day.items[i-1]),destination=point(day.items[i]);
  if(!origin||!destination)continue;
  if(++checked>3)break;
  const [incoming,outgoing]=await Promise.all([minutes(origin,pin),minutes(pin,destination)]);
  signal.throwIfAborted();
  if(incoming===null||outgoing===null)continue;
  const from=Math.max(ask,opens,Math.max(before.until,date===c.localToday?c.localMinute!:0)+incoming.minutes),until=from+length;
  if(until>closes||until+outgoing.minutes>next.from||until>=1440||row.kind==='rain'&&e.isWeatherSuitable?.(date,from,until)!==true)continue;
  const stop={...row.stop,time:clock(from)+'–'+clock(until)};
  if(stopChangeProtection(stop,life,c,plan,date,e.expenses))continue;
  const result:DeferredMove=Object.freeze({stopId,date,dayId:day.id,from:clock(from),until:clock(until),stopTitle:stop.title,
   walkingMinutes:incoming.minutes+outgoing.minutes,...(incoming.geoapify||outgoing.geoapify?{geoapify:true}:{}),hoursSource:venue.url,estimatedAdmission:0,currency:plan.currency});
  proofs.set(result,{stamp:planStamp(plan,life,c,e.expenses),from,latestDeparture:from-incoming.minutes,expiry:Date.now()+5*60_000,after:{
   days:plan.days.map(d=>d===day?{...d,items:[...day.items.slice(0,i),stop,...day.items.slice(i)]}:d),
   whatIfDeferred:plan.whatIfDeferred?.filter(x=>x.stop.id!==stopId),
  }});
  return result;
 }
 return null;
}

export function confirmDeferredMove(plan:SavedItinerary,life:Life,c:SimulationContext,expenses:readonly Expense[],preview:DeferredMove,confirmed:boolean,checkWeather?:(date:string,from:number,until:number)=>boolean){
 const proof=proofs.get(preview), target=whatIfDay(plan,life,c);
 const row=plan.whatIfDeferred?.find(x=>!x.hidden&&x.stop.id===preview.stopId);
 if(!confirmed||!row||!proof||Date.now()>proof.expiry||target?.day.id!==preview.dayId||
  proof.stamp!==planStamp(plan,life,c,expenses)||
  (target.date===c.localToday&&(whatIfStopStarted({...row.stop,time:clock(proof.from)},target.date,c)||c.localMinute!>proof.latestDeparture))||
  (row.kind==='rain'&&checkWeather?.(target.date,proof.from,dayTimeSlot(preview.until)!.from)!==true))return null;
 return structuredClone(proof.after);
}
