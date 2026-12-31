// Shared, bounded schedule optimizer for the existing What If scenarios.
// No route, venue hours, cost, or visit duration is invented here. The existing
// reviewScenario gate verifies the resulting route and controls Apply/Undo.
import {coordinate} from './mapData.mjs';
import {dayTimeSlot} from './tripClockTime.ts';
import {whatIfDay,whatIfStopStarted,protectedWhatIfDay} from './whatIfDay.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import {isUnpinnedMealSlot,itinerarySlot} from './whatIfMealWindows.ts';
import {proposeSleepAdjustment} from './whatIfTiming.ts';
import {hotelLeg} from './whatIfStayEvidence.ts';
import {walkingReferenceTime} from './walkingNetworkEvidence.ts';
import type {WalkLeg,WalkLookup} from './walkLessSimulation.ts';
import type {EditableActivity,SavedItinerary} from './pipItinerary.ts';
import type {SimulationContext} from './whatIfSimulation.ts';
import type {ScenarioProposal} from './whatIfReview.ts';
import type {TripLifecycle} from './tripLifecycle.ts';

type Life=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type AdaptiveRequest=
 | {kind:'sleep';start:number;finishBy:number;flexibleEnd?:boolean}
 | {kind:'time';finishBy:number;returnToStay?:boolean}
 | {kind:'skip';stopId:string};
const clock=(minute:number)=>String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
const valid=(n:number)=>Number.isInteger(n)&&n>=0&&n<=1439;
const no=(reason:string):ScenarioProposal=>({status:'unavailable',reason});
const food=/^(?:food|meal|breakfast|lunch|dinner|restaurant|cafe|café|snack)$/i;
const walking=(plan:SavedItinerary)=>!plan.transport?.trim()||/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim());

// Favor saved interests and meal stops over optional sightseeing. Must-do,
// elapsed, booked, paid and explicit locks are excluded earlier, not ranked.
export function adaptiveRemovalOrder(items:readonly EditableActivity[],preferredIds:readonly string[]){
 const preferred=new Set(preferredIds);
 const priority=(item:EditableActivity)=>Number(preferred.has(item.id))*4+Number(food.test(item.category))*2;
 return [...items].sort((a,b)=>priority(a)-priority(b)||
  ((itinerarySlot(b)?.until??0)-(itinerarySlot(b)?.from??0))-((itinerarySlot(a)?.until??0)-(itinerarySlot(a)?.from??0))||
  a.id.localeCompare(b.id));
}

export async function proposeAdaptiveDay(plan:SavedItinerary,life:Life,c:SimulationContext,request:AdaptiveRequest,
 lookup:WalkLookup,signal:AbortSignal,preferredIds:readonly string[]=[]):Promise<ScenarioProposal>{
 const selected=whatIfDay(plan,life,c);
 if(!selected)return no(protectedWhatIfDay);
 const {date,day}=selected,original=day.items;
 if(!original.length)return no('Add activities to this day first.');
 const allIds=plan.days.flatMap(d=>d.items.map(i=>i.id));
 if(new Set(allIds).size!==allIds.length||new Set(plan.days.map(d=>d.id)).size!==plan.days.length)return no('The saved day could not be identified safely.');
 const slotById=new Map(original.map(i=>[i.id,itinerarySlot(i)] as const));
 if(original.some(i=>!slotById.get(i.id)||(!isUnpinnedMealSlot(i)&&slotById.get(i.id)!.until===slotById.get(i.id)!.from)))
  return no('A visit is missing its start or end time. Review the schedule before optimizing it.');
 const movable=(item:EditableActivity)=>c.movableIds.includes(item.id)&&!stopChangeProtection(item,life,c,plan,date);
 const first=original.find(i=>!isUnpinnedMealSlot(i)&&!whatIfStopStarted(i,date,c));
 if(!first)return no('There are no future visits left to adjust today.');
 const firstTime=slotById.get(first.id)!.from;
 const start=request.kind==='sleep'?request.start:firstTime;
 const deadline=request.kind==='skip'?Math.max(...original.map(i=>slotById.get(i.id)!.until)):request.finishBy;
 if(!valid(start)||!valid(deadline)||start>=deadline||(request.kind==='sleep'&&start<=firstTime))return no('Choose a valid start and a later finish time.');
 const active=date===c.localToday;
 if(active&&deadline<=c.localMinute!)return no('Choose a finish time later than now at your destination.');
 // A reserved meal remains protected, but a later meal cannot silently
 // disappear from the requested end-of-day calculation. Unlike Skip,
 // Sleep more and Less time have explicit clock limits.
 if(request.kind!=='skip'){
  const outsideMeal=original.find(i=>isUnpinnedMealSlot(i)&&!whatIfStopStarted(i,date,c)&&slotById.get(i.id)!.until>deadline);
  if(outsideMeal)return no('The protected stop (meal break) '+outsideMeal.title+' ('+outsideMeal.time+') extends beyond '+clock(deadline)+'. Choose a later finish to keep it.');
  const fixedOutside=original.find(i=>!isUnpinnedMealSlot(i)&&!whatIfStopStarted(i,date,c)&&!movable(i)&&
   (slotById.get(i.id)!.from<start||slotById.get(i.id)!.until>deadline));
  if(fixedOutside)return no('The requested '+(request.kind==='sleep'?'start '+clock(start)+' and finish '+clock(deadline):'finish '+clock(deadline))+
   ' cannot fit protected stop '+fixedOutside.title+' ('+fixedOutside.time+'). Keep this stop unchanged and choose another time.');

 }
 const arrival=plan.arrival?.date===date&&plan.arrival.planThatDay?dayTimeSlot(plan.arrival.time??''):undefined;
 if(arrival===null)return no('Check the local arrival time first.');
 // Stay return participates only when selected. The existing review also
 // checks all selected accommodation transfers before a plan may be saved.
 const needsReturn=request.kind==='time'?request.returnToStay!==false:request.kind==='sleep';
 const omitted=new Set<string>();
 const skipIndex=request.kind==='skip'?original.findIndex(i=>i.id===request.stopId):-1;
 if(request.kind==='skip'){
  const target=original.find(i=>i.id===request.stopId);
  if(!target||!movable(target))return no('That visit is fixed, already started, paid, or otherwise protected.');
  omitted.add(target.id);
 }
 const remaining=original.filter(i=>!whatIfStopStarted(i,date,c)&&!isUnpinnedMealSlot(i));
 if(request.kind==='time'&&remaining.every(i=>slotById.get(i.id)!.until<=deadline)&&!c.stay?.return)
  return no('The saved plan already finishes by '+clock(deadline)+'.');
 // Shared operation uses the caller's comparison-level cache and quota cap.
 // Memoize here too, including failures, and never issue over twelve unique legs.
 const legs=new Map<string,Promise<WalkLeg|null>>();
 const checked:WalkLookup=(q,s)=>{
  const key=JSON.stringify([q.origin,q.destination,q.date,q.time]);
  const prior=legs.get(key);if(prior)return prior;
  if(legs.size>=12)return Promise.resolve(null);
  const work=lookup(q,s).catch(error=>{s.throwIfAborted();return null;});
  legs.set(key,work);return work;
 };
 let missingRoutes=false,protectedConflict=false;
 async function route(a:EditableActivity,b:EditableActivity){
  const p=coordinate(a.place?.latitude,a.place?.longitude),q=coordinate(b.place?.latitude,b.place?.longitude);
  if(!walking(plan)||!p||!q||p.lat===q.lat&&p.lng===q.lng)return null;
  const result=await checked({origin:[p.lat,p.lng],destination:[q.lat,q.lng],date,time:walkingReferenceTime},signal);
  return result&&Number.isFinite(result.seconds)&&result.seconds>0&&Number.isFinite(result.metres)&&result.metres>0?Math.ceil(result.seconds/60):null;
 }
 async function schedule(excluded:Set<string>):Promise<EditableActivity[]|null>{
  const retained=original.filter(i=>!excluded.has(i.id));
  if(!retained.some(i=>!isUnpinnedMealSlot(i)&&!whatIfStopStarted(i,date,c)))return null;
  let lastEnd=0,anchor:EditableActivity|undefined,anchorEnd=0,mealMinutes=0;
  const next:EditableActivity[]=[];
  for(const item of retained){
   signal.throwIfAborted();
   const slot=slotById.get(item.id)!;
   if(whatIfStopStarted(item,date,c)){
    next.push(item);lastEnd=slot.until;
    if(!isUnpinnedMealSlot(item)){anchor=item;anchorEnd=slot.until;mealMinutes=0;}
    else if(anchor)mealMinutes+=slot.until-slot.from;
    continue;
   }
   if(isUnpinnedMealSlot(item)){
    // A generated meal break is a reserved time window, not a known venue
    // or a zero-cost activity. Keep it, even if an optional visit is deferred.
    if(slot.from<lastEnd){protectedConflict=true;return null;}
    next.push(item);lastEnd=slot.until;if(anchor)mealMinutes+=slot.until-slot.from;continue;
   }
   const duration=slot.until-slot.from;
   let earliest=Math.max(lastEnd,start,arrival?.until??0,active?c.localMinute!+1:0);
   if(anchor){
    const transport=await route(anchor,item);
    if(transport===null){missingRoutes=true;return null;}
    earliest=Math.max(earliest,Math.max(anchorEnd,active?c.localMinute!+1:0)+mealMinutes+transport);
   }else if(c.stay?.start&&request.kind==='sleep'){
    if(!walking(plan)){missingRoutes=true;return null;}
    const leg=await hotelLeg(item,c.stay.start,date,checked,signal,'start');
    if(!leg){missingRoutes=true;return null;}
    if(c.stay.checkoutBy!==undefined&&start>c.stay.checkoutBy){protectedConflict=true;return null;}
    earliest=Math.max(earliest,start+Math.ceil(leg.seconds/60));
   }
   // A requested skip does not opportunistically retime earlier stops.
   const fixed=!movable(item)||request.kind==='skip'&&original.indexOf(item)<skipIndex;
   const from=fixed?slot.from:earliest;
   const until=fixed?slot.until:from+duration;
   if(fixed&&from<earliest){protectedConflict=true;return null;}
   // Never shift a protected event or silently shorten an actual visit.
   if(until>deadline||until>1439){if(fixed)protectedConflict=true;return null;}
   const changed=from!==slot.from||until!==slot.until;
   next.push(changed?{...item,time:clock(from)+'–'+clock(until)}:item);
   lastEnd=until;anchor=item;anchorEnd=until;mealMinutes=0;
  }
  if(needsReturn&&c.stay?.return&&anchor){
   if(!walking(plan)){missingRoutes=true;return null;}
   const leg=await hotelLeg(anchor,c.stay.return,date,checked,signal,'return');
   if(!leg){missingRoutes=true;return null;}
   if(Math.max(lastEnd,anchorEnd)+Math.ceil(leg.seconds/60)>deadline)return null;
  }
  return next;
 }
 const ranked=adaptiveRemovalOrder(remaining.filter(item=>movable(item)&&!omitted.has(item.id)),preferredIds);
 // Start with every stop. If it cannot fit, defer low-priority stops in order.
 // Try at most four low-priority stops individually or cumulatively
 // and cap route calls independently of itinerary length/provider availability.
 const candidates:Set<string>[]=[new Set(omitted)];
 if(request.kind!=='skip'){
  const shortList=ranked.slice(0,4);
  const options=shortList.map(i=>[i]);
  for(let i=2;i<=shortList.length;i++)options.push(shortList.slice(0,i));
  const preferred=new Set(preferredIds),rank=(items:EditableActivity[])=>items.filter(i=>preferred.has(i.id)).length,
   meals=(items:EditableActivity[])=>items.filter(i=>food.test(i.category)).length;
  options.sort((a,b)=>rank(a)-rank(b)||meals(a)-meals(b)||a.length-b.length);
  for(const option of options)candidates.push(new Set([...omitted,...option.map(i=>i.id)]));
 }
 function clockOnlyPreview():ScenarioProposal|null{
  if(!missingRoutes||request.kind!=='sleep')return null;
  const partial=proposeSleepAdjustment(plan,life,c,start,preferredIds);
  if(partial.status!=='ready'||!partial.items.every(i=>isUnpinnedMealSlot(i)||whatIfStopStarted(i,date,c)||(itinerarySlot(i)?.until??1440)<=deadline))return null;
  return {...partial,scheduleFinishBy:deadline,previewOnly:'Route timing is not verified. This is a schedule-only preview, not a confirmed finish time.',
   details:[...(partial.details??[]),'The new walking connections must be checked before applying.']};
 }
 let result:EditableActivity[]|null=null;
 for(const [index,exclusions] of candidates.entries()){
  result=await schedule(exclusions);
  if(result)break;
  // Provider absence is not evidence that a stop should be removed. If the
  // existing visits still fit on the clock, show that incomplete comparison
  // before considering optional omissions for actual time constraints.
  if(index===0){const fallback=clockOnlyPreview();if(fallback)return fallback;}
 }
 if(!result){
  const fallback=clockOnlyPreview();if(fallback)return fallback;
  if(missingRoutes&&request.kind!=='skip'){
   // Preserve still-valid saved visit times as a partial suggestion; without
   // verified connections this is explicitly not a deadline or travel promise.
   const retained=original.filter(i=>{
    const t=slotById.get(i.id)!;
    if(whatIfStopStarted(i,date,c)||isUnpinnedMealSlot(i)||!movable(i))return true;
    return t.from>=start&&t.until<=deadline;
   });
   const dropped=original.filter(i=>!retained.includes(i));
   const fixedOutside=retained.some(i=>!whatIfStopStarted(i,date,c)&&!isUnpinnedMealSlot(i)&&
    (slotById.get(i.id)!.from<start||slotById.get(i.id)!.until>deadline));
   if(dropped.length&&retained.some(i=>!isUnpinnedMealSlot(i)&&!whatIfStopStarted(i,date,c))&&!fixedOutside){
    return {status:'ready',items:retained,scheduleFinishBy:deadline,summary:'Keep the visits within your chosen time window; route timing is still pending.',
     details:['The saved times stay unchanged.','Set aside: '+dropped.map(i=>i.title).join(', ')+'.','Connections and the requested finish are not verified.'],
     previewOnly:'Not all connections could be checked; this plan is only a preview, not a verified finish time.'};
   }
  }
  return no(protectedConflict?'No verified schedule fits those times while keeping fixed bookings, protected visits and meal breaks. Try a different time.':
   missingRoutes?'I couldn’t verify the required connections. Try another time or check the map locations; your original plan stays unchanged.':
   'Not enough verified time for a complete visit within these limits. Try a different time.');
 }

 const removed=original.filter(i=>!result!.some(x=>x.id===i.id));
 const changed=result.filter(i=>i.time!==original.find(x=>x.id===i.id)?.time);
 if(!removed.length&&!changed.length)return no('Your saved day already fits these limits.');
 const firstVisit=result.find(i=>!isUnpinnedMealSlot(i)&&!whatIfStopStarted(i,date,c));
 const ending=result.filter(i=>!isUnpinnedMealSlot(i)).at(-1);
 const summary=request.kind==='skip'?'Skip '+removed.map(i=>i.title).join(', ')+'.':
 request.kind==='sleep'?'Start at '+clock(start)+(request.flexibleEnd?'; keep the finish flexible.':'; finish by '+clock(deadline)+'.'):
 'Finish by '+clock(deadline)+' with '+result.filter(i=>!isUnpinnedMealSlot(i)).length+' visits.';
 return {status:'ready',items:result,summary,
  ...(request.kind!=='skip'?{scheduleFinishBy:deadline}:{}),
  ...(request.kind!=='skip'&&needsReturn?{finishBy:deadline}:{}),
  details:[...(firstVisit?['First remaining visit: '+firstVisit.time+'.']:[]),...(ending?['Last visit: '+ending.time+'.']:[]),
   ...(removed.length?['Keep for later: '+removed.map(i=>i.title).join(', ')+'.']:[]),
   'Known route durations and saved visit lengths were used. Fixed plans and recorded spending are unchanged.',
   'Opening hours of rescheduled venues must be checked before applying.']};
}

/** Bounded schedule-window alternative when full route-aware reflow cannot
 * handle an incomplete day. Preserve complete in-window visits and fixed
 * records. Move a flexible early visit only if its existing duration fits the
 * next saved time boundary; otherwise propose setting it aside. No travel time
 * is guessed. The common review still checks connections and opening hours.
 */
export function proposeClockWindowDraft(plan:SavedItinerary,life:Life,c:SimulationContext,
 request:Extract<AdaptiveRequest,{kind:'sleep'|'time'}>):ScenarioProposal{
 const selected=whatIfDay(plan,life,c);if(!selected)return no(protectedWhatIfDay);
 const {date,day}=selected,original=day.items;
 const start=request.kind==='sleep'?request.start:date===c.localToday?c.localMinute!+1:0;
 const end=request.finishBy;
 if(!valid(start)||!valid(end)||start>=end)return no('Choose a valid start and a later finish time.');
 const slots=original.map(itinerarySlot);
 const lateMeal=original.find((item,i)=>isUnpinnedMealSlot(item)&&!whatIfStopStarted(item,date,c)&&(!slots[i]||slots[i]!.until>end));
 if(lateMeal)return no('The protected stop (meal break) '+lateMeal.title+' ('+(lateMeal.time||'time not set')+') cannot be kept within the requested finish. Choose a later finish or check its time.');
 const movable=(item:EditableActivity)=>c.movableIds.includes(item.id)&&!stopChangeProtection(item,life,c,plan,date);
 const completed=(item:EditableActivity)=>whatIfStopStarted(item,date,c);
 const target=clock(request.kind==='sleep'?start:end);
 const fixedOutside=original.find((item,i)=>!completed(item)&&!isUnpinnedMealSlot(item)&&!movable(item)&&
  (!slots[i]||slots[i]!.from<start||slots[i]!.until>end));
 if(fixedOutside){const slot=itinerarySlot(fixedOutside);return no('The requested '+(request.kind==='sleep'?'start':'finish')+' '+target+' cannot be verified with protected stop '+fixedOutside.title+(slot?' ('+fixedOutside.time+')':' (time not set)')+'. It must stay unchanged. Choose another time.');}
 const result:EditableActivity[]=[],removed:EditableActivity[]=[],shifted:EditableActivity[]=[];
 let previousEnd=0,unknownProtected=false;
 for(const [i,item] of original.entries()){
  const slot=slots[i];
  if(completed(item)||isUnpinnedMealSlot(item)||!movable(item)){
   result.push(item);
   if(slot)previousEnd=Math.max(previousEnd,slot.until);
   if(!completed(item)&&!isUnpinnedMealSlot(item)&&(!slot||slot.until===slot.from))unknownProtected=true;
   continue;
  }
  if(!slot||slot.from===slot.until){removed.push(item);continue;}
  const from=Math.max(slot.from,start,previousEnd),until=from+(slot.until-slot.from);
  const nextStart=slots.slice(i+1).find(next=>next!==null)?.from??end;
  // Do not invent a later arrival after a saved stop; a full verified route
  // may achieve more, but this fallback deliberately preserves saved windows.
  if(until>Math.min(end,nextStart)){removed.push(item);continue;}
  const next=from===slot.from?item:{...item,time:clock(from)+'–'+clock(until)};
  result.push(next);previousEnd=until;if(next!==item)shifted.push(item);
 }
 const remaining=result.filter(item=>!completed(item)&&!isUnpinnedMealSlot(item));
 if(!remaining.length)return no('No remaining visit can fit within the requested time without changing a protected stop. Choose a different time.');
 if(!shifted.length&&!removed.length)return no('No different schedule could be established for the requested time. Review the missing details or choose another time.');
 const first=itinerarySlot(remaining[0]),last=itinerarySlot(remaining.at(-1)!);
 if(!first||first.from<start||!last||last.until>end)return no('The requested time window cannot be established while keeping protected stops. Choose another time.');
 const subject=request.kind==='sleep'?'First remaining visit at '+clock(first.from):'Last remaining visit ends at '+clock(last.until);
 return {status:'ready',items:result,summary:subject+' · schedule alternative',
  details:['Saved visit lengths and clock gaps only; routes and opening hours must be checked separately.',
   ...(shifted.length?['Move: '+shifted.map(item=>item.title).join(', ')+'.']:[]),
   ...(removed.length?['Set aside: '+removed.map(item=>item.title).join(', ')+'.']:[]),
   'Fixed, booked, already-started and recorded payments remain unchanged.'],
  scheduleFinishBy:end,
  ...(request.kind==='sleep'||request.returnToStay!==false?{finishBy:end}:{}),
  ...(unknownProtected||c.stay?.start&&request.kind==='sleep'?{previewOnly:'A protected visit duration or departure time still needs checking. The requested window is not verified.'}:{})};
}

/** A walking-distance goal may justify deferring optional visits. Existing
 * all-stop route reordering remains available. Compare only fully verified
 * day/remaining-day walking totals; never advertise a partial route as total.
 * Use a handful of candidates and a single shared provider-call budget. */
export async function proposeWalkGoal(plan:SavedItinerary,life:Life,c:SimulationContext,
 goalMetres:number,lookup:WalkLookup,signal:AbortSignal,preferredIds:readonly string[]=[],goalMinutes?:number){
 const selected=whatIfDay(plan,life,c);
 if(!selected)return no(protectedWhatIfDay);
 if(!Number.isFinite(goalMetres)||goalMetres<0||goalMetres>100000||
   goalMinutes!==undefined&&(!Number.isFinite(goalMinutes)||goalMinutes<=0||goalMinutes>1440)||
   goalMetres===0&&goalMinutes===undefined)return no('Choose a positive walking reduction goal.');
 if(!walking(plan))return no('This comparison checks walking only. Your transport mode will not be changed.');
 const {day,date}=selected;
 const candidates=adaptiveRemovalOrder(day.items.filter(i=>c.movableIds.includes(i.id)&&!stopChangeProtection(i,life,c,plan,date)),preferredIds);
 const preferred=new Set(preferredIds);
 // Choose promising detours by map geometry purely as a search prescreen;
 // only provider route evidence can establish or display a saving.
 const point=(i:EditableActivity|undefined)=>coordinate(i?.place?.latitude,i?.place?.longitude);
 const {distanceKm}=await import('./discovery.ts');
 const detour=(i:EditableActivity)=>{
  const mapped=day.items.filter(s=>!isUnpinnedMealSlot(s)),n=mapped.indexOf(i);
  const p=point(i),a=point(mapped[n-1]),b=point(mapped[n+1]);
  const distance=(x:NonNullable<ReturnType<typeof point>>,y:NonNullable<ReturnType<typeof point>>)=>distanceKm({lat:x.lat,lng:x.lng},{latitude:y.lat,longitude:y.lng});
  return p?(a?distance(a,p):0)+(b?distance(p,b):0)-(a&&b?distance(a,b):0):0;
 };
 const ranked=candidates.sort((a,b)=>Number(preferred.has(a.id))-Number(preferred.has(b.id))||
  Number(food.test(a.category))-Number(food.test(b.category))||detour(b)-detour(a));
 const {reviewScenario}=await import('./whatIfReview.ts');
 const checked=new Map<string,Promise<WalkLeg|null>>();
 const bounded:WalkLookup=(q,s)=>{
  const key=JSON.stringify([q.origin,q.destination,q.date,q.time]);
  const prior=checked.get(key);if(prior)return prior;
  if(checked.size>=12)return Promise.resolve(null);
  const work=lookup(q,s).catch(error=>{s.throwIfAborted();return null;});
  checked.set(key,work);return work;
 };
 let best:Awaited<ReturnType<typeof reviewScenario>>|undefined;
 let partial:Extract<Awaited<ReturnType<typeof reviewScenario>>,{status:'ready'}>|undefined;
 let bestGain=0,bestSeconds=0,bestPreferred=Infinity,bestRemoved=Infinity;
 const subsets=ranked.slice(0,3).map(i=>[i]);
 if(ranked.length>=2)subsets.push(ranked.slice(0,2));
 for(const removed of subsets){
  signal.throwIfAborted();
  const items=day.items.filter(i=>!removed.includes(i));
  if(items.filter(i=>!isUnpinnedMealSlot(i)).length<2)continue;
  const proposal={status:'ready',items,summary:(goalMinutes===undefined?'Walk less by saving ':'Walk for less time by saving ')+removed.map(i=>i.title).join(', ')+' for later.',
   details:['Walking mode stays unchanged. Known route connections and saved time windows are checked.','Deferred stops can be rescheduled; no new destinations or transport charges are added.']} as const;
  const review=await reviewScenario(plan,life,c,{...proposal,details:[...proposal.details]},bounded,signal);
  if(review.status==='ready'&&review.partialRoute&&(review.partialRoute.before.verified||review.partialRoute.after.verified)&&!partial)partial=review;
  if(review.status!=='ready'||review.block||!review.before||!review.after||!review.after.fits)continue;
  const gain=review.before.metres-review.after.metres,seconds=review.before.seconds-review.after.seconds;
  if(goalMinutes!==undefined?seconds<=0:gain<=0)continue;
  const fav=removed.filter(i=>preferred.has(i.id)).length;
  const met=goalMinutes!==undefined?seconds>=goalMinutes*60:gain>=goalMetres;
  const oldMet=goalMinutes!==undefined?bestSeconds>=goalMinutes*60:bestGain>=goalMetres;
  const benefit=goalMinutes!==undefined?seconds:gain,oldBenefit=goalMinutes!==undefined?bestSeconds:bestGain;
  if(!best||met&&!oldMet||met===oldMet&&(met?
   fav<bestPreferred||fav===bestPreferred&&(removed.length<bestRemoved||removed.length===bestRemoved&&benefit>oldBenefit):
   benefit>oldBenefit)){
   best=review;bestGain=gain;bestSeconds=seconds;bestPreferred=fav;bestRemoved=removed.length;
  }
 }
 if(best?.status!=='ready'){
  if(partial)return {...partial.proposal,summary:'Possible walking alternative · some connections need review.',previewOnly:'The walking reduction is not verified. Check the remaining connections before applying.',details:['Some route connections are available; we cannot claim whole-day savings.',...(partial.proposal.details??[])]};
  return no('No safely shortened walking option was verified within the comparison limit. Try another goal or review map pins.');
 }
 // Return the exact checked proposal with its valid review proof intact. The
 // result's summary is presentation only; save still verifies the fresh trip.
 const met=goalMinutes!==undefined?bestSeconds>=goalMinutes*60:bestGain>=goalMetres;
 const chosen={...best.proposal,summary:best.proposal.summary+(met?'':' This improves the walk but does not meet your full goal.'),
  details:[...(best.proposal.details??[]),...(best.mealDetourUnverified?['The reduction is for verified connections between mapped stops only; meal detours and whole-day walking cannot be confirmed.']:[])]};
 return chosen;
}
