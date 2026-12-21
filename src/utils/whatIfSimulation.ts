import {isUnpinnedMealSlot,itinerarySlot} from './whatIfMealWindows.ts';
import {coordinate} from './mapData.mjs';
import {dayTimeSlot} from './tripClockTime.ts';
import {reviewDayTimeConflicts} from './itineraryEditor.ts';
import {type SavedItinerary,type EditableActivity} from './pipItinerary.ts';
import {whatIfDay,whatIfStopStarted,whatIfTransitionOpen} from './whatIfDay.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import type {TripLifecycle} from './tripLifecycle.ts';

export type Scenario='sleep-more'|'slow-down'|'rainy-day'|'save-money'|'walk-less'|'surprise-me';
type Scope=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type SimulationContext={
 dayId:string;
 /** Date in the destination's own timezone, supplied by the caller. */
 localToday:string;
 /** Destination local minute since midnight; required for same-day changes. */
 localMinute?:number;
 /** Timed activities the traveler explicitly declared flexible. Default: none. */
 movableIds:readonly string[];
 /** Include all known bookings or user locks, including any not stored on the activity. */
 lockedIds:readonly string[];
 /** User-confirmed accommodation context for this comparison, never saved as itinerary activities. */
 stay?:import('./whatIfStayEvidence.ts').StaySimulation;
};
export type Preferences={scenarios:readonly Scenario[]; startAtOrAfter?:number; scheduledGap?:number};
const pendingEvidence={
 'rainy-day':['opening-hours','verified-indoor-options'],
 'save-money':['priced-alternatives','shared-fx-snapshot'],
 'walk-less':['verified-network-walking-routes'],
 'surprise-me':['verified-destination-alternatives'],
} as const satisfies Partial<Record<Scenario,readonly string[]>>;
type Change=Readonly<{stopId:string;title:string;before:string;after:string;reason:'sleep-more'|'slow-down'|'preserve-order'}>;
type Ready=Readonly<{status:'ready';tripId:string;dayId:string;date:string;changes:readonly Change[];
 basis:'existing-local-clock-times'; unknown:readonly ['travel-times','opening-hours','prices','weather']}>;
type Result=Ready|
 {status:'unavailable'; missing:readonly string[]}|
 {status:'conflict'; reason:'invalid-selection'|'protected-day'|'uncertain-clock'|'existing-conflict'|'protected-stop'|'out-of-day';stopId?:string}|
 {status:'unchanged'};
type UndoToken=Readonly<{tripId:string;dayId:string}>;
type Proof={original:string;scope:string;context:string;changes:readonly Change[]};
const previews=new WeakMap<Ready,Proof>();
const undos=new WeakMap<UndoToken,{expected:string;scope:string;context:string;changes:readonly Change[]}>();
const fingerprint=(plan:SavedItinerary)=>JSON.stringify(plan);
const scopeOf=(life:Scope)=>JSON.stringify([life.stage,[...new Set(life.visits.map(v=>v.id))].sort(),[...new Set(life.reviewedDates)].sort()]);
const contextOf=(c:SimulationContext)=>JSON.stringify([c.dayId,c.localToday,[...new Set(c.movableIds)].sort(),[...new Set(c.lockedIds)].sort()]);
const clock=(minute:number)=>String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
const count=(n:unknown,low:number,high:number):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=low&&n<=high;
const immutable=(stop:EditableActivity,life:Scope,c:SimulationContext,plan:SavedItinerary,date:string)=>
 !coordinate(stop.place?.latitude,stop.place?.longitude)||!c.movableIds.includes(stop.id)||!!stopChangeProtection(stop,life,c,plan,date);

/**
 * One eligible day, compare scheduled clock times only. This does not
 * validate real-world feasibility. Keeping stop order matches saved itineraries;
 * do not use Pip's geometric ordering as real-world walking evidence.
 */
export function simulateDay(plan:SavedItinerary,life:Scope,c:SimulationContext,p:Preferences):Result {
 const requested=new Set(p.scenarios);
 const known=new Set<Scenario>(['sleep-more','slow-down','rainy-day','save-money','walk-less','surprise-me']);
 const sleep=requested.has('sleep-more'), slow=requested.has('slow-down');
 if(!requested.size||[...requested].some(s=>!known.has(s))||
   (sleep&&!count(p.startAtOrAfter,0,1439))||(slow&&!count(p.scheduledGap,1,1439)))
  return {status:'conflict',reason:'invalid-selection'};
 const pending=[...requested].flatMap(s=>s in pendingEvidence?[...pendingEvidence[s as keyof typeof pendingEvidence]]:[]);
 if(pending.length)return {status:'unavailable',missing:[...new Set(pending)]};
 const selected=whatIfDay(plan,life,c);
 if(!selected)return {status:'conflict',reason:'protected-day'};
 const {day,date}=selected;
 const unique=(ids:string[])=>ids.length===new Set(ids).size;
 if(!unique(plan.days.map(d=>d.id))||!unique(plan.days.flatMap(d=>d.items.map(i=>i.id))))
  return {status:'conflict',reason:'invalid-selection'};
 const existing=reviewDayTimeConflicts(day.items);
 if(existing.uncheckable.length)return {status:'conflict',reason:'uncertain-clock',stopId:existing.uncheckable[0]};
 if(slow&&day.items.slice(0,-1).some(i=>{const t=dayTimeSlot(i.time)!;return t.from===t.until;}))
  return {status:'unavailable',missing:['scheduled-activity-durations']};
 if(existing.conflicts.length)return {status:'conflict',reason:'existing-conflict',stopId:existing.conflicts[0].first};
 const changes:Change[]=[];
 const arrival=plan.arrival?.date===date&&plan.arrival.planThatDay?dayTimeSlot(plan.arrival.time??''):null;
 if(plan.arrival?.date===date&&plan.arrival.planThatDay&&!arrival)return {status:'conflict',reason:'uncertain-clock'};
 let until=-1, priorStart=-1, lastOriginal=-1;
 for(const stop of day.items){
  const original=itinerarySlot(stop)!;
  if(original.from<lastOriginal)return {status:'conflict',reason:'existing-conflict',stopId:stop.id};
  lastOriginal=original.from;
  if(isUnpinnedMealSlot(stop)){
   if(until>original.from||priorStart>=original.from)return {status:'conflict',reason:'protected-stop',stopId:stop.id};
   until=original.until;priorStart=original.from;continue;
  }
  if(whatIfStopStarted(stop,date,c)){until=original.until;priorStart=original.from;continue;}
  const earliest=Math.max(sleep?p.startAtOrAfter!:0,arrival?.until??0);
  const gap=slow?p.scheduledGap!:0;
  const from=Math.max(original.from,earliest,until<0?0:until+gap,priorStart+1);
  const end=from+original.until-original.from;
  if(from!==original.from){
   if(immutable(stop,life,c,plan,date))return {status:'conflict',reason:'protected-stop',stopId:stop.id};
   if(end>1439)return {status:'conflict',reason:'out-of-day',stopId:stop.id};
   const after=original.until===original.from?clock(from):clock(from)+'–'+clock(end);
   changes.push(Object.freeze({stopId:stop.id,title:stop.title,before:stop.time,after,
    reason:sleep&&original.from<p.startAtOrAfter!&&from===p.startAtOrAfter?'sleep-more':slow?'slow-down':'preserve-order'}));
  }
  // Exact start/end are existing values (start-only has no known duration);
  // preserve distinct starts without claiming a real-world transfer minute.
  until=end;priorStart=from;
 }
 const timeById=new Map(changes.map(ch=>[ch.stopId,ch.after]));
 const next=reviewDayTimeConflicts(day.items.map(i=>({id:i.id,time:timeById.get(i.id)??i.time})));
 if(next.conflicts.length)return {status:'conflict',reason:'existing-conflict',stopId:next.conflicts[0].first};
 if(!changes.length)return {status:'unchanged'};
 const preview=Object.freeze({status:'ready',tripId:plan.id,dayId:c.dayId,date,changes:Object.freeze(changes),
  basis:'existing-local-clock-times',unknown:Object.freeze(['travel-times','opening-hours','prices','weather'] as const)} as const);
 previews.set(preview,{original:fingerprint(plan),scope:scopeOf(life),context:contextOf(c),changes:preview.changes});
 return preview;
}

function patch(plan:SavedItinerary,dayId:string,changes:readonly Change[],side:'before'|'after'){
 const byId=new Map(changes.map(ch=>[ch.stopId,ch[side]]));
 return plan.days.map(d=>d.id!==dayId?d:{...d,items:d.items.map(i=>byId.has(i.id)?{...i,time:byId.get(i.id)!}:i)});
}

/**
 * Returns a candidate days patch, never persists. Invoke using a fresh trip,
 * lifecycle, locks and destination date immediately before user-confirmed save.
 */
export function confirmSimulation(plan:SavedItinerary,life:Scope,c:SimulationContext,preview:Ready,confirmed:boolean){
 const proof=previews.get(preview);
 if(!confirmed||!proof||proof.original!==fingerprint(plan)||proof.scope!==scopeOf(life)||proof.context!==contextOf(c))return null;
 const days=patch(plan,preview.dayId,proof.changes,'after');
 const day=plan.days.find(d=>d.id===preview.dayId);
 if(!day||!whatIfTransitionOpen(plan,life,c,day.items,days.find(d=>d.id===preview.dayId)!.items))return null;
 const undo=Object.freeze({tripId:plan.id,dayId:preview.dayId});
 undos.set(undo,{expected:fingerprint({...plan,days}),scope:proof.scope,context:proof.context,changes:proof.changes});
 return {days,undo};
}

/** Exact, in-memory rollback guard. Unrelated intervening edits are never overwritten. */
export function undoSimulation(plan:SavedItinerary,life:Scope,c:SimulationContext,token:UndoToken,confirmed:boolean){
 const proof=undos.get(token);
 if(!confirmed||!proof||proof.expected!==fingerprint(plan)||proof.scope!==scopeOf(life)||proof.context!==contextOf(c))return null;
 const days=patch(plan,token.dayId,proof.changes,'before'), day=plan.days.find(d=>d.id===token.dayId);
 if(!day||!whatIfTransitionOpen(plan,life,c,day.items,days.find(d=>d.id===token.dayId)!.items))return null;
 return {days};
}
