import {dayTimeSlot} from './tripClockTime.ts';
import {editTripStop,slotsOverlap} from './itineraryEditor.ts';
import {tripDate,type EditableDay,type EditableActivity,type SavedItinerary} from './pipItinerary.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import {visitMinutes,localClock} from './whatIfTimeDraft.ts';
import {coordinate} from './mapData.mjs';
import {distanceKm,recentAttractionPlaces} from './discovery.ts';
import {recentMappedRainHours} from './rainVisitEvidence.ts';
import {cachedWalkingDay} from './walkingNetworkEvidence.ts';
import type {EventCity} from './eventCities.mjs';
import {whatIfStopStarted} from './whatIfDay.ts';
import type {SimulationContext} from './whatIfSimulation.ts';
import type {TripLifecycle} from './tripLifecycle.ts';
import type {Expense} from './tripPlan.mjs';

type Life=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type StopTimeEntry={stop:EditableActivity;time:string};
type Scope={life:Life;context:SimulationContext;expenses:readonly Expense[]};
type Undo={tripId:string;startDate:string;before:EditableDay;after:EditableDay;ids:string[]};
const stable=(value:unknown):string=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v);
const selected=(plan:SavedItinerary,scope:Scope)=>{
 const index=plan.days.findIndex(day=>day.id===scope.context.dayId);
 if(index<0||scope.life.stage==='finished')return null;
 const date=tripDate(plan.startDate,index);
 if(date<scope.context.localToday||scope.life.reviewedDates.includes(date))return null;
 return {day:plan.days[index],date};
};
const protection=(plan:SavedItinerary,item:EditableActivity,date:string,scope:Scope)=>
 stopChangeProtection(item,scope.life,scope.context,plan,date,scope.expenses,{ignoreElapsed:true});
export function missingTimeEntryIds(plan:SavedItinerary,scope:Scope){
 const found=selected(plan,scope);
 return found?found.day.items.filter(item=>!item.time.trim()&&!protection(plan,item,found.date,scope)).map(item=>item.id):[];
}
// Repair of an existing clock is never automatic: only explicitly selected
// future flexible stops may participate. Today's starts, bookings, paid,
// must-visit, visited and reviewed history remain protected.
export function replannableTimeEntryIds(plan:SavedItinerary,scope:Scope){
 const found=selected(plan,scope);
 return found&&found.date>scope.context.localToday?found.day.items.filter(item=>!!item.time.trim()&&!protection(plan,item,found.date,scope)).map(item=>item.id):[];
}
function checkedReplanIds(plan:SavedItinerary,scope:Scope,ids:readonly string[]){
 const eligible=new Set(replannableTimeEntryIds(plan,scope));
 if(new Set(ids).size!==ids.length||ids.some(id=>!eligible.has(id)))throw Error('A selected saved time is protected, changed or not on a future day. Review the selection again.');
 return new Set(ids);
}
type Hours={opens:string;closes:string;url:string};
export type TimeDraftEvidence={hours?:Readonly<Record<string,Hours>>;routeMinutes?:(from:EditableActivity,to:EditableActivity)=>number|undefined};
export type ItineraryTimeDraft={times:Record<string,string>;unplaced:{id:string;title:string;reason:string}[];order:string[];notes:string[];hours:Record<string,Hours>;travelBefore:Record<string,{kind:'checked'|'buffer';minutes:number}>;clearIds:string[]};
const point=(item:EditableActivity|undefined)=>coordinate(item?.place?.latitude,item?.place?.longitude);
const placeKey=(id:string)=>id.replace(/^attraction:/,'').replace(/^photon:([NWR]):(\d+)$/,(_,kind:string,n:string)=>({N:'node',W:'way',R:'relation'} as Record<string,string>)[kind]+'/'+n);
const nameKey=(name:string)=>name.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
const themePark=(item:EditableActivity)=>/\b(?:theme park|amusement park|disneyland|disneysea|disney adventure world|universal studios)\b/i.test(item.category+' '+item.title);
const length=(item:EditableActivity)=>themePark(item)?360:visitMinutes(item.category);
const clockMinute=(value:string)=>value==='24:00'?1440:dayTimeSlot(value)?.from;
const planningWindow=(item:EditableActivity)=>{
 const category=item.category+' '+item.title;
 // These are intentionally conservative *planning* windows, not claimed
 // venue hours. Never schedule a generic museum/landmark in late evening.
 if(/\b(?:restaurant|food|dinner|lunch|breakfast|meal)\b/i.test(category))return {opens:7*60,closes:21*60};
 return {opens:9*60,closes:18*60};
};

/** Reuse only already cached exact place and route evidence. Ordinary saved
 * stops do not persist opening hours; no API call or inferred opening hour
 * can be created by this function. */
export function timeDraftEvidence(plan:SavedItinerary,scope:Scope,city:EventCity|null):TimeDraftEvidence{
 const found=selected(plan,scope),hours:Record<string,Hours>={};
 if(found&&city){
  const cached=recentAttractionPlaces(city,city.name);
  for(const item of found.day.items){
   const p=point(item);if(!p||!item.place)continue;
   const matches=cached.filter(row=>!row.historical&&!row.dissolved&&placeKey(row.id)===placeKey(item.place!.id)&&
    nameKey(row.name)===nameKey(item.place!.name)&&distanceKm(p,row)<=.08);
   const evidence=matches.flatMap(row=>{
    const mapped=row.deferredVisit??row.rainVisit;
    if(!mapped||placeKey(row.id)!==mapped.entity||distanceKm(p,mapped)>.08)return [];
    const checked=recentMappedRainHours(mapped,city,scope.context.localToday,found.date);
    return checked?[{...checked.hours,url:checked.url}]:[];
   });
   if(evidence.length&&evidence.every(value=>stable(value)===stable(evidence[0])))hours[item.id]=evidence[0];
  }
 }
 return {hours,routeMinutes:(from,to)=>{
  if(!found||!city||plan.transport.trim()&&!/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim()))return;
  const a=point(from),b=point(to);if(!a||!b)return;
  if(a.lat===b.lat&&a.lng===b.lng)return 0;
  const leg=cachedWalkingDay([[a.lat,a.lng],[b.lat,b.lng]],found.date);
  if(leg&&Number.isFinite(leg.seconds)&&leg.seconds>0)return Math.ceil(leg.seconds/60);
 }};
}

export function suggestItineraryTimeDraft(plan:SavedItinerary,scope:Scope,start:number,manual:Readonly<Record<string,string>>={},evidence:TimeDraftEvidence={},selectedReplanIds:readonly string[]=[]):ItineraryTimeDraft{
 if(selectedReplanIds.length){
  const selectedIds=checkedReplanIds(plan,scope,selectedReplanIds);
  const virtual={...plan,days:plan.days.map(day=>day.id!==scope.context.dayId?day:{...day,items:day.items.map(item=>selectedIds.has(item.id)?{...item,time:''}:item)})};
  const proposal=suggestItineraryTimeDraft(virtual,scope,start,manual,evidence);
  // Unplaced selected existing clocks are only *proposed* for clearing.
  // Their actual values survive unless the traveller explicitly confirms.
  const clearIds=selectedReplanIds.filter(id=>!proposal.times[id]&&!(manual[id]&&dayTimeSlot(manual[id])));
  return {...proposal,clearIds,notes:[...proposal.notes,'Only explicitly selected flexible saved times were reconsidered.',
   ...(clearIds.length?['Selected visits that cannot fit need a decision: keep the stop and clear its unsuitable time, or keep its original clock unchanged.']:[])]};
 }
 const found=selected(plan,scope),result:ItineraryTimeDraft={times:{},unplaced:[],order:found?.day.items.map(i=>i.id)??[],notes:[],hours:{},travelBefore:{},clearIds:[]};
 if(!found||!Number.isInteger(start)||start<0||start>=1440)return result;
 const {day,date}=found;
 const eligible=new Set(missingTimeEntryIds(plan,scope));
 const draft=(item:EditableActivity)=>dayTimeSlot(manual[item.id]??item.time);
 const flexible=(item:EditableActivity)=>eligible.has(item.id)&&!Object.hasOwn(manual,item.id)&&!whatIfStopStarted(item,date,scope.context);
 const arrival=plan.arrival?.date===date&&plan.arrival.planThatDay?dayTimeSlot(plan.arrival.time??''):undefined;
 const hoursFor=(item:EditableActivity)=>{
  const hours=evidence.hours?.[item.id],opens=hours&&clockMinute(hours.opens),closes=hours&&clockMinute(hours.closes);
  if(hours&&opens!==undefined&&closes!==undefined&&opens<closes&&hours.url.startsWith('https://')){
   result.hours[item.id]=hours;return {opens,closes,checked:true};
  }
  return {...planningWindow(item),checked:false};
 };
 const leg=(from:EditableActivity|undefined,to:EditableActivity|undefined)=>{
  if(!from||!to)return {minutes:0,unknown:false,far:false};
  const minutes=evidence.routeMinutes?.(from,to);
  if(typeof minutes==='number'&&Number.isFinite(minutes)&&minutes>=0)return {minutes:Math.ceil(minutes),unknown:false,far:false};
  const a=point(from),b=point(to);
  // A straight-line separation is only a reason to check travel. It is
  // never converted into route minutes or a claim about actual distance.
  return {minutes:20,unknown:true,far:!!a&&!!b&&distanceKm(a,b)>5};
 };
 const addUnplaced=(item:EditableActivity,reason:string)=>result.unplaced.push({id:item.id,title:item.title,reason});
 const known=day.items.flatMap(item=>{const slot=draft(item);return slot?[slot]:[];});
 let cursor=Math.max(start,arrival?.until??0,date===scope.context.localToday?(scope.context.localMinute??1439)+1:0);
 let anchor:EditableActivity|undefined;
 let unknownTransfers=false,unknownHours=false,estimatedNeighbor=false;
 if(arrival===null){for(const item of day.items.filter(flexible))addUnplaced(item,'Arrival time is missing. Confirm your arrival or choose another day.');return result;}
 for(let i=0;i<day.items.length;){
  const item=day.items[i];
  if(!flexible(item)){
   const slot=draft(item);
   if(slot){cursor=Math.max(cursor,slot.until===slot.from?slot.from+length(item):slot.until);anchor=item;if(slot.from===slot.until)estimatedNeighbor=true;}
   else if(!item.time.trim()&&!Object.hasOwn(manual,item.id))addUnplaced(item,'Protected, started, or otherwise unavailable for an automatic time suggestion. Review this stop separately.');
   i++;continue;
  }
  let end=i+1;while(end<day.items.length&&flexible(day.items[end]))end++;
  const group=day.items.slice(i,end),nextAnchor=day.items[end],nextSlot=nextAnchor?draft(nextAnchor):null;
  const limit=nextSlot?.from??1439;
  const schedule=(order:EditableActivity[])=>{
   const times:Record<string,string>={},unplaced:ItineraryTimeDraft['unplaced']=[];
   let endAt=cursor,previous=anchor,uncheckedWalk=false,uncheckedHours=false;
   const occupied=[...known];
   for(const stop of order){
    const window=hoursFor(stop),duration=length(stop),incoming=leg(previous,stop),outgoing=leg(stop,nextAnchor);
    let reason='';
    if(themePark(stop)&&(!window.checked||incoming.unknown||nextAnchor&&outgoing.unknown))reason='Allow substantial time for a theme park. Opening hours or travel are unconfirmed; plan it on another day.';
    else if(incoming.far||outgoing.far)reason='A neighboring stop is more than 5 km away on the map and the walking connection is not checked. Review travel or plan this stop on another day.';
    const from=Math.max(endAt+incoming.minutes,window.opens),until=from+duration;
    if(!reason&&(until>window.closes||until+outgoing.minutes>limit||until>1439||occupied.some(slot=>slotsOverlap(slot,{from,until}))))
     reason=window.checked?'No full visit fits the sourced opening window and saved schedule. Choose another day or review the times.':'No full visit fits the conservative daytime planning window and saved schedule. Hours are unverified; choose another day or review the times.';
    if(reason){unplaced.push({id:stop.id,title:stop.title,reason});continue;}
    times[stop.id]=localClock(from)+'–'+localClock(until);occupied.push({from,until});
    uncheckedWalk||=incoming.unknown||!!nextAnchor&&outgoing.unknown;uncheckedHours||=!window.checked;endAt=until;previous=stop;
   }
   return {times,unplaced,endAt,previous,uncheckedWalk,uncheckedHours,order};
  };
  const original=schedule(group);
  // Only reorder a contiguous group of originally blank flexible visits.
  // A verified closing time may justify trying an earlier position. Choose
  // the alternative only if it actually fits more visits; no geometric
  // nearest-neighbor route guess, and no fixed/manual clock moved.
  const earlier=[...group].sort((a,b)=>{
   const x=hoursFor(a),y=hoursFor(b);return (x.checked?x.closes:Infinity)-(y.checked?y.closes:Infinity)||group.indexOf(a)-group.indexOf(b);
  });
  const candidate=group.some((row,n)=>row.id!==earlier[n].id)?schedule(earlier):original;
  let chosen=Object.keys(candidate.times).length>Object.keys(original.times).length?candidate:original;
  let routeImproved=false;
  const score=(order:EditableActivity[])=>{
   const path=[...(anchor?[anchor]:[]),...order,...(nextAnchor?[nextAnchor]:[])];
   if(path.length<2)return undefined;
   const transfers=path.slice(1).map((to,n)=>leg(path[n],to));
   return transfers.some(value=>value.unknown)?undefined:transfers.reduce((n,value)=>n+value.minutes,0);
  };
  // A bounded adjacent-swap comparison is allowed only when the complete
  // group's original and candidate route connections already exist in the
  // exact cache. No new requests or geometric travel-time estimates.
  if(group.length<=9&&Object.keys(original.times).length===group.length){
   const baseline=score(group);
   let best=score(chosen.order);
   if(baseline!==undefined&&best!==undefined){
    for(let n=0;n<group.length-1;n++){
     const swap=[...group];[swap[n],swap[n+1]]=[swap[n+1],swap[n]];
     const minutes=score(swap);
     if(minutes===undefined||minutes>=best)continue;
     const alternative=schedule(swap);
     if(Object.keys(alternative.times).length!==group.length)continue;
     chosen=alternative;best=minutes;routeImproved=true;
    }
   }
  }
  Object.assign(result.times,chosen.times);result.unplaced.push(...chosen.unplaced);
  result.order.splice(i,group.length,...chosen.order.map(stop=>stop.id));
  cursor=chosen.endAt;anchor=chosen.previous;unknownTransfers||=chosen.uncheckedWalk;unknownHours||=chosen.uncheckedHours;
  if(routeImproved)result.notes.push('Already checked walking connections support a shorter order within this visit group. Review the proposed order before saving.');
  else if(chosen===candidate&&chosen!==original)result.notes.push('An earlier sourced closing window makes more visits fit. Review the proposed order before saving.');
  i=end;
 }
 // The source list can append every blank visit after an evening meal.
 // Try the genuinely open daytime gaps *between* already timed anchors.
 // This moves only the unplaced, originally blank flexible visit; existing
 // times, manual choices and protected anchors keep their relative order.
 const byId=new Map(day.items.map(stop=>[stop.id,stop]));
 const resolvedSlot=(stop:EditableActivity)=>{
  const slot=dayTimeSlot(result.times[stop.id]??manual[stop.id]??stop.time);
  return slot&&slot.from===slot.until?{from:slot.from,until:slot.from+length(stop)}:slot;
 };
 let inserted=0;
 for(const pending of [...result.unplaced]){
  const stop=byId.get(pending.id);if(!stop||!flexible(stop))continue;
  const window=hoursFor(stop),duration=length(stop),originalPosition=result.order.indexOf(stop.id);
  const anchors=result.order.map(id=>byId.get(id)!).filter(item=>!flexible(item)||!!result.times[item.id]);
  for(let n=0;n<anchors.length-1;n++){
   const previous=anchors[n],next=anchors[n+1],a=resolvedSlot(previous),b=resolvedSlot(next);
   if(!a||!b||result.order.indexOf(next.id)>=originalPosition)continue;
   const incoming=leg(previous,stop),outgoing=leg(stop,next);
   if(incoming.far||outgoing.far||themePark(stop)&&(!window.checked||incoming.unknown||outgoing.unknown))continue;
   const from=Math.max(start,arrival?.until??0,date===scope.context.localToday?(scope.context.localMinute??1439)+1:0,a.until+incoming.minutes,window.opens);
   const until=from+duration;
   if(until>window.closes||until+outgoing.minutes>b.from||until>1439||
    day.items.some(item=>{const occupied=resolvedSlot(item);return occupied&&slotsOverlap(occupied,{from,until});}))continue;
   result.times[stop.id]=localClock(from)+'–'+localClock(until);
   result.unplaced=result.unplaced.filter(row=>row.id!==stop.id);
   result.order.splice(result.order.indexOf(stop.id),1);
   result.order.splice(result.order.indexOf(next.id),0,stop.id);
   unknownTransfers||=incoming.unknown||outgoing.unknown;unknownHours||=!window.checked;
   inserted++;break;
  }
 }
 // Describe only the incoming connection of a final suggested timed stop,
 // using the final order after earlier-gap insertions. Ignore unplaced
 // visits entirely and do not invent a route for the first timed stop.
 let before:EditableActivity|undefined;
 for(const id of result.order){
  const stop=byId.get(id)!;
  const slot=resolvedSlot(stop);if(!slot)continue;
  if(before&&Object.hasOwn(result.times,id)){
   const transfer=leg(before,stop),previous=resolvedSlot(before);
   // A far unchecked connection, or insufficient actual gap, is not a
   // usable buffer and must never be presented as a checked route.
   if(!transfer.far&&previous&&slot.from-previous.until>=transfer.minutes)
    result.travelBefore[id]={kind:transfer.unknown?'buffer':'checked',minutes:transfer.minutes};
  }
  before=stop;
 }
 if(inserted)result.notes.push('Open daytime gaps before later appointments were reused for '+inserted+' untimed '+(inserted===1?'visit':'visits')+'. Confirm the proposed order before saving; saved times and bookings do not change.');
 if(unknownHours)result.notes.push('Unverified venue hours use a conservative daytime planning window (not actual opening hours). Check official hours before saving.');
 if(unknownTransfers)result.notes.push('Unchecked connections reserve a 20-minute planning buffer for review, not an actual travel estimate. Check travel time, map pins and opening hours before saving.');
 if(estimatedNeighbor)result.notes.push('Start-only neighboring visits use typical lengths for planning only; their saved clocks stay unchanged.');
 return result;
}
export function proposeItineraryTimes(plan:SavedItinerary,scope:Scope,start:number,manual:Readonly<Record<string,string>>={}){
 return suggestItineraryTimeDraft(plan,scope,start,manual).times;
}

export function applyMissingTimes(plan:SavedItinerary,scope:Scope,expected:EditableDay,startDate:string,rows:readonly StopTimeEntry[],reviewedOrder?:readonly string[],selectedReplanIds:readonly string[]=[],clearIds:readonly string[]=[]){
 const found=selected(plan,scope);
 if(!found||plan.startDate!==startDate||stable(found.day)!==stable(expected))throw Error('This day changed. Reopen the time editor before saving.');
 const selectedIds=checkedReplanIds(plan,scope,selectedReplanIds);
 const eligible=new Set([...missingTimeEntryIds(plan,scope),...selectedIds]),ids=rows.map(row=>row.stop.id);
 const explicitlyClear=new Set(clearIds);
 if(new Set(clearIds).size!==clearIds.length||clearIds.some(id=>!selectedIds.has(id)||ids.includes(id)))
  throw Error('Only explicitly selected future flexible saved times may be cleared. No times were saved.');
 if(!rows.length&&!clearIds.length||new Set(ids).size!==ids.length||rows.some(row=>!eligible.has(row.stop.id)||!dayTimeSlot(row.time)||
  stable(found.day.items.find(item=>item.id===row.stop.id))!==stable(row.stop)))
  throw Error('One or more stops are protected, already timed, or have invalid times. No times were saved.');
 const entries=[...rows,...found.day.items.filter(item=>explicitlyClear.has(item.id)).map(stop=>({stop,time:''}))];
 ids.push(...clearIds);
 // A selected saved time not changed/cleared remains a timed anchor, and
 // cannot move merely because it had been selected in a prior draft.
 const reorderEligible=new Set([...missingTimeEntryIds(plan,scope),...ids.filter(id=>selectedIds.has(id))]);
 let days=entries.reduce((next,row)=>editTripStop(next,expected.id,row.stop.id,{time:row.time},row.stop),plan.days);
 if(reviewedOrder){
  const original=found.day.items.map(item=>item.id),allIds=new Set(original);
  // Flexible blank rows may be inserted into open daytime gaps. Timed or
  // protected anchors must retain their exact identities and mutual order;
  // their visual row index can change only because a blank was inserted.
  const anchors=(order:readonly string[])=>order.filter(id=>!reorderEligible.has(id));
  if(reviewedOrder.length!==original.length||new Set(reviewedOrder).size!==original.length||
   reviewedOrder.some(id=>!allIds.has(id))||stable(anchors(reviewedOrder))!==stable(anchors(original)))
   throw Error('The proposed order would reorder a timed or protected stop. No times were saved.');
  const current=days.find(day=>day.id===expected.id)!.items;
  days=days.map(day=>day.id===expected.id?{...day,items:reviewedOrder.map(id=>current.find(item=>item.id===id)!)}:day);
 }
 const after=days.find(day=>day.id===expected.id)!;
 return {days,undo:{tripId:plan.id,startDate:plan.startDate,before:structuredClone(found.day),after:structuredClone(after),ids:[...new Set([...ids,...found.day.items.filter((item,i)=>reorderEligible.has(item.id)&&after.items[i]?.id!==item.id).map(item=>item.id)])]} satisfies Undo};
}
export type ItineraryTimeUndo=Undo;
export function undoMissingTimes(plan:SavedItinerary,scope:Scope,undo:Undo){
 const found=selected(plan,scope);
 if(!found||plan.id!==undo.tripId||plan.startDate!==undo.startDate||stable(found.day)!==stable(undo.after)||
  found.day.items.some(item=>undo.ids.includes(item.id)&&(protection(plan,item,found.date,scope)||whatIfStopStarted(item,found.date,scope.context))))
  throw Error('The day or its protected stops changed. The saved times were not undone.');
 return plan.days.map(day=>day.id===found.day.id?structuredClone(undo.before):day);
}
