import {coordinate} from './mapData.mjs';
import {MAX_DAY_STOPS,MAX_TRIP_STOPS,tripDate,validDate,type EditableActivity,type EditableItinerary,type SavedItinerary} from './pipItinerary.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import type {Expense} from './tripPlan.mjs';
import type {TripLifecycle} from './tripLifecycle.ts';
import {whatIfDay,whatIfStopStarted} from './whatIfDay.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import type {SimulationContext} from './whatIfSimulation.ts';
import type {WalkLookup,WalkPoint,WalkLeg} from './walkLessSimulation.ts';
import {walkingReferenceTime} from './walkingNetworkEvidence.ts';
import {recentMappedRainHours} from './rainVisitEvidence.ts';
import {distanceKm,fetchGlobalPlaceFeed,recentAttractionPlaces,type MappedPlace} from './discovery.ts';
import {isSavedTripCity} from './itineraryDestination.ts';
import type {EventCity} from './eventCities.mjs';
import {stayRouteRows,stayStamp,type StaySimulation} from './whatIfStayEvidence.ts';
import {itinerarySlot,isUnpinnedMealSlot,minutesOutsideMeals} from './whatIfMealWindows.ts';

type Life=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
type Evidence={city:EventCity;expenses:readonly Expense[];notBefore?:number;places?:readonly MappedPlace[];sourceStay?:StaySimulation;isWeatherSuitable?:(date:string,from:number,until:number)=>boolean};
export type DeferredMove=Readonly<{stopId:string;date:string;dayId:string;from:string;until:string;stopTitle:string;walkingMinutes:number;dayWalkingMinutes:number;beforeWalkingMinutes?:number;geoapify?:boolean;hoursSource:string;estimatedAdmission:number;currency:string;departHotel?:string;returnHotel?:string;departAt?:string;returnAt?:string;checkInAt?:string;mealDetourUnverified?:boolean}>;
type Proof={stamp:string;from:number;latestDeparture:number;weatherFrom:number;weatherUntil:number;weatherRequired:boolean;after:Pick<EditableItinerary,'days'|'whatIfDeferred'>;expiry:number};
const proofs=new WeakMap<DeferredMove,Proof>();
const planStamp=(plan:SavedItinerary,life:Life,c:SimulationContext,expenses:readonly Expense[],sourceStay?:StaySimulation)=>JSON.stringify([plan,life,c.dayId,c.localToday,[...c.lockedIds].sort(),expenses,stayStamp(c),sourceStay??null]);
const clock=(m:number)=>[Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':');
const point=(stop:EditableActivity):WalkPoint|null=>{
 const p=coordinate(stop.place?.latitude,stop.place?.longitude);
 return p?[p.lat,p.lng]:null;
};
const same=(a:WalkPoint,b:WalkPoint)=>a[0]===b[0]&&a[1]===b[1];
const safeWalking=(plan:SavedItinerary)=>!plan.transport.trim()||/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim());

/** The source date is already deferred, not being removed again. Ignore its
 * elapsed historical clock, but never a visit record, reservation or payment. */
function checkedSource(plan:SavedItinerary,life:Life,c:SimulationContext,stopId:string,expenses:readonly Expense[]){
 const rows=plan.whatIfDeferred??[];
 const row=rows.find(x=>!x.hidden&&x.stop.id===stopId);
 const ids=plan.days.flatMap(day=>day.items.map(s=>s.id));
 const valid=Boolean(row&&validDate(row.originalDate)&&
  plan.days.some((_,i)=>tripDate(plan.startDate,i)===row.originalDate));
 if(!row||!valid||new Set(plan.days.map(d=>d.id)).size!==plan.days.length||
  new Set(ids).size!==ids.length||new Set(rows.map(x=>x.stop.id)).size!==rows.length||
  ids.some(id=>rows.some(x=>x.stop.id===id))||
  stopChangeProtection(row.stop,life,c,plan,row.originalDate,expenses,{ignoreElapsed:true}))return null;
 return row;
}

type Slot=NonNullable<ReturnType<typeof itinerarySlot>>;
function schedule(items:readonly EditableActivity[]):Slot[]|null {
 const slots:Slot[]=[];
 for(const item of items){
  const slot=itinerarySlot(item),prior=slots.at(-1);
  // A start-only visit cannot prove when the traveler can leave it.
  if(!slot||slot.until<=slot.from||prior&&prior.until>slot.from)return null;
  slots.push(slot);
 }
 return slots;
}

type WalkMetric={minutes:number;geoapify:boolean;departure?:number;returnAt?:number;firstDeparture?:number};
type CheckedLeg={minutes:number;geoapify:boolean};
type Lookup=(origin:WalkPoint,destination:WalkPoint)=>Promise<CheckedLeg|null>;

/** The target's unchanged route must also be feasible. On an active day,
 * start at the last already-started mapped visit, not the hotel from which
 * the traveler left earlier. Reserve meal windows, never invent their pins. */
async function checkedDay(plan:SavedItinerary,date:string,c:SimulationContext,items:EditableActivity[],lookup:Lookup):Promise<WalkMetric|null>{
 const slots=schedule(items);
 if(!slots)return null;
 const arrival=plan.arrival?.date===date&&plan.arrival.planThatDay?dayTimeSlot(plan.arrival.time??''):undefined;
 if(plan.arrival?.date===date&&plan.arrival.planThatDay&&(!arrival||arrival.until>(slots[0]?.from??1440)))return null;
 const now=date===c.localToday?c.localMinute!:0;
 const earliest=Math.max(now,arrival?.until??0);
 const firstFuture=items.findIndex(item=>!whatIfStopStarted(item,date,c));
 let lastStarted=firstFuture<0?items.length-1:firstFuture-1;
 while(lastStarted>=0&&isUnpinnedMealSlot(items[lastStarted]))lastStarted--;
 const remaining=items.slice(Math.max(0,lastStarted));
 const route=stayRouteRows(remaining,c.stay,lastStarted<0);
 const spatial=route.items.flatMap((item,index)=>isUnpinnedMealSlot(item)?[]:[{item,index,pin:point(item)}]);
 if(spatial.some(row=>!row.pin))return null;
 if(!spatial.length)return {minutes:0,geoapify:false};
 if(route.start&&c.stay?.checkoutBy!==undefined&&earliest>c.stay.checkoutBy)return null;
 let total=0,geoapify=false,departure:number|undefined,returnAt:number|undefined,firstDeparture:number|undefined;
 for(let i=1;i<spatial.length;i++){
  const left=spatial[i-1],right=spatial[i];
  const leg=await lookup(left.pin!,right.pin!);
  if(!leg)return null;
  total+=leg.minutes;geoapify||=leg.geoapify;
  const before=itinerarySlot(left.item)!,after=itinerarySlot(right.item)!;
  const between=route.items.slice(left.index+1,right.index);
  const start=Math.max(left.item===route.start?earliest:before.until,earliest);
  if(left.item===route.start){
   // A meal with no mapped location cannot certify a hotel departure time.
   if(between.some(isUnpinnedMealSlot))return null;
   departure=Math.min(after.from-leg.minutes,c.stay?.checkoutBy??1439);
   if(departure<start)return null;
   firstDeparture=departure;
  }else if(right.item===route.return){
   const end=Math.max(start,...between.map(item=>itinerarySlot(item)!.until));
   returnAt=end+leg.minutes;
   if(returnAt>1439)return null;
  }else{
   const available=minutesOutsideMeals(between,start,after.from);
   if(available===null||available<leg.minutes)return null;
   if(i===1&&!between.some(isUnpinnedMealSlot))firstDeparture=after.from-leg.minutes;
  }
 }
 return {minutes:total,geoapify,departure,returnAt,firstDeparture};
}

/** A bounded search for a new visit between existing places or confirmed
 * accommodation endpoints. No changes are made until the traveler confirms. */
export async function suggestDeferredMove(plan:SavedItinerary,life:Life,c:SimulationContext,stopId:string,e:Evidence,lookup:WalkLookup,signal:AbortSignal):Promise<DeferredMove|null>{
 const target=whatIfDay(plan,life,c),row=checkedSource(plan,life,c,stopId,e.expenses);
 if(!target||!row||!isSavedTripCity(plan.destination,e.city,true)||!safeWalking(plan)||
  c.stay?.uncertain||(plan.accommodation.trim()&&!c.stay?.structured)||
  target.day.items.length>=MAX_DAY_STOPS||plan.days.reduce((sum,d)=>sum+d.items.length,0)>=MAX_TRIP_STOPS)return null;
 const {day,date}=target;
 if(date<row.originalDate||day.items.some(item=>item.place?.id&&item.place.id===row.stop.place?.id))return null;
 const duration=dayTimeSlot(row.stop.time),pin=point(row.stop);
 if(!pin||!duration||duration.until<=duration.from||
  // Destination timezone, calendar and forecast cannot certify a different city.
  distanceKm(e.city,{lat:pin[0],lng:pin[1]})>25)return null;
 const ask=Math.max(date===c.localToday?c.localMinute!+1:0,e.notBefore??0);
 const slots=schedule(day.items);
 if(!slots||!Number.isInteger(ask)||ask<0||ask>=1440)return null;
 const arrival=plan.arrival?.date===date&&plan.arrival.planThatDay?dayTimeSlot(plan.arrival.time??''):undefined;
 if(plan.arrival?.date===date&&plan.arrival.planThatDay&&!arrival)return null;
 const appearance=(places:readonly MappedPlace[])=>places.find(p=>{
  const visit=p.deferredVisit??p.rainVisit;
  const entity=p.id.replace(/^photon:N:/,'node/').replace(/^photon:W:/,'way/').replace(/^photon:R:/,'relation/');
  return p.id===row.stop.place?.id&&!p.dissolved&&!p.historical&&visit?.entity===entity&&p.admission==='free'&&
   distanceKm({lat:pin[0],lng:pin[1]},p)<=.08&&distanceKm({lat:pin[0],lng:pin[1]},visit)<=.08;
 });
 // A former ticket estimate is not evidence for a different date.
 if((row.stop.estimate??0)>0)return null;
 let mapped=appearance(e.places??recentAttractionPlaces(e.city,e.city.name));
 if(!mapped&&e.places===undefined){
  // One nearby discovery read, using the current provider/cache. Never treat
  // a stale or degraded result as new venue evidence.
  try{
   const label=row.stop.category+' '+row.stop.title;
   const category=/\b(?:beach)\b/i.test(label)?'beaches':/\b(?:zoo|aquarium|family|theme park)\b/i.test(label)?'family':
    /\b(?:museum|gallery|culture|indoor)\b/i.test(label)?'culture':/\b(?:park|nature|outdoor|garden)\b/i.test(label)?'nature':'landmarks';
   const feed=await fetchGlobalPlaceFeed('attractions',{lat:pin[0],lng:pin[1]},'',signal,2,e.city.name,category);
   if(!feed.stale)mapped=appearance(feed.places);
  }catch{signal.throwIfAborted();}
 }
 const venue=recentMappedRainHours(mapped?.deferredVisit??mapped?.rainVisit,e.city,c.localToday,date);
 if(!venue)return null;
 const opens=dayTimeSlot(venue.hours.opens)?.from,closes=venue.hours.closes==='24:00'?1440:dayTimeSlot(venue.hours.closes)?.from;
 if(opens===undefined||closes===undefined)return null;
 const length=duration.until-duration.from;
 const legs=new Map<string,Promise<CheckedLeg|null>>();
 const minutes:Lookup=(origin,destination)=>{
  if(same(origin,destination))return Promise.resolve({minutes:0,geoapify:false});
  const key=JSON.stringify([origin,destination]);
  const cached=legs.get(key);if(cached)return cached;
  if(legs.size>=12)return Promise.resolve(null);
  const pending=(async()=>{
   try{
    const leg:WalkLeg|null=await lookup({origin,destination,date,time:walkingReferenceTime},signal);
    signal.throwIfAborted();
    return leg?.source.trim()&&Number.isFinite(leg.seconds)&&leg.seconds>0&&Number.isFinite(leg.metres)&&leg.metres>0?{minutes:Math.ceil(leg.seconds/60),geoapify:leg.source==='geoapify'}:null;
   }catch(error){signal.throwIfAborted();return null;}
  })();
  legs.set(key,pending);return pending;
 };
 // Existing between-visit slots first; hotel boundaries only when confirmed.
 const positions=[...day.items.slice(1).map((_,index)=>index+1),0,...(day.items.length?[day.items.length]:[])];
 let checked=0;
 for(const i of positions){
  signal.throwIfAborted();
  const before=slots[i-1],next=slots[i];
  const now=date===c.localToday?c.localMinute!:0;
  const lower=Math.max(ask,opens,arrival?.until??0,before?.until??0);
  if(lower+length>Math.min(next?.from??1439,closes))continue;
  const origin=i===0?c.stay?.start?.point:point(day.items[i-1]);
  const destination=i===day.items.length?c.stay?.return?.point:point(day.items[i]);
  if(!origin||!destination)continue;
  if(i===0&&c.stay?.checkoutBy!==undefined&&Math.max(now,arrival?.until??0)>c.stay.checkoutBy)continue;
  if(++checked>3)break;
  const [incoming,outgoing]=await Promise.all([minutes(origin,pin),minutes(pin,destination)]);
  signal.throwIfAborted();
  if(incoming===null||outgoing===null)continue;
  const from=Math.max(lower,Math.max(before?.until??0,now,arrival?.until??0)+incoming.minutes),until=from+length;
  const returned=until+outgoing.minutes;
  if(until>closes||returned>(next?.from??1439)||until>=1440)continue;
  const departure=i===0?Math.min(from-incoming.minutes,c.stay?.checkoutBy??1439):from-incoming.minutes;
  if(departure<Math.max(now,arrival?.until??0))continue;
  if((row.kind==='rain'||e.isWeatherSuitable!==undefined)&&e.isWeatherSuitable?.(date,departure,returned)!==true)continue;
  const stop={...row.stop,time:clock(from)+'–'+clock(until)};
  if(stopChangeProtection(stop,life,c,plan,date,e.expenses))continue;
  const items=[...day.items.slice(0,i),stop,...day.items.slice(i)];
  const after=await checkedDay(plan,date,c,items,minutes);
  signal.throwIfAborted();
  if(!after)continue;
  const baseline=await checkedDay(plan,date,c,day.items,minutes);
  signal.throwIfAborted();
  const result:DeferredMove=Object.freeze({stopId,date,dayId:day.id,from:clock(from),until:clock(until),stopTitle:stop.title,
   walkingMinutes:incoming.minutes+outgoing.minutes,dayWalkingMinutes:after.minutes,beforeWalkingMinutes:baseline?.minutes,
   ...(after.geoapify||baseline?.geoapify?{geoapify:true}:{}),hoursSource:venue.url,estimatedAdmission:0,currency:plan.currency,
   ...(after.departure!==undefined&&c.stay?.start?{departHotel:c.stay.start.name,departAt:clock(after.departure)}:{}),
   ...(after.returnAt!==undefined&&c.stay?.return?{returnHotel:c.stay.return.name,returnAt:clock(after.returnAt),...((c.stay.checkinAt!==undefined)?{checkInAt:clock(c.stay.checkinAt)}:{})}:{}),
   ...(items.some(isUnpinnedMealSlot)?{mealDetourUnverified:true}:{})});
  proofs.set(result,{stamp:planStamp(plan,life,c,e.expenses,e.sourceStay),from,
   latestDeparture:Math.min(departure,after.firstDeparture??1439),weatherFrom:departure,weatherUntil:returned,weatherRequired:row.kind==='rain'||e.isWeatherSuitable!==undefined,expiry:Date.now()+5*60_000,
   after:{days:plan.days.map(d=>d===day?{...d,items}:d),whatIfDeferred:plan.whatIfDeferred?.filter(x=>x.stop.id!==stopId)}});
  return result;
 }
 return null;
}

export function confirmDeferredMove(plan:SavedItinerary,life:Life,c:SimulationContext,expenses:readonly Expense[],preview:DeferredMove,confirmed:boolean,checkWeather?:(date:string,from:number,until:number)=>boolean,sourceStay?:StaySimulation){
 const proof=proofs.get(preview),target=whatIfDay(plan,life,c),row=checkedSource(plan,life,c,preview.stopId,expenses);
 if(!confirmed||!row||!proof||Date.now()>proof.expiry||target?.day.id!==preview.dayId||
  proof.stamp!==planStamp(plan,life,c,expenses,sourceStay)||
  (target.date===c.localToday&&(whatIfStopStarted({...row.stop,time:clock(proof.from)},target.date,c)||c.localMinute!>proof.latestDeparture))||
  (proof.weatherRequired&&checkWeather?.(target.date,proof.weatherFrom,proof.weatherUntil)!==true))return null;
 return structuredClone(proof.after);
}
