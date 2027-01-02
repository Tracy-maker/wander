// Read-only comparison evidence. Incomplete timing, route and price records
// are deliberately not filled with guesses or treated as zero.
import type {EditableActivity} from './pipItinerary.ts';
import type {ReadyReview} from './whatIfReview.ts';
import type {WalkMetric} from './walkLessSimulation.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import {sameCurrencyActivityEstimate} from './activityEstimate.ts';
import {isUnpinnedMealSlot} from './whatIfMealWindows.ts';
import {amountLabel,clockLabel,km,min,savedEstimateLabel,journeyChanges,durationLabel} from './whatIfPresentation.ts';

export type ScenarioKind='rain'|'sleep'|'spend'|'time'|'skip'|'walk';
export type DecisionGoal={type:'walk';metres:number;minutes?:number}|{type:'sleep';minute?:number;delay?:number;finishBy?:number;flexibleEnd?:boolean}|{type:'time';minute:number;returnToStay?:boolean}|{type:'skip';id:string}|{type:'spend';target:number;ceiling?:number;percentage?:number}|{type:'rain'};
export type DecisionRow={label:string;before:string;after:string;delta?:string};
export type TimingDraftEvidence=Readonly<Record<string,{time:string;source:'estimate'|'reviewed-draft';scope?:'suggested'}>>;
type Budget={currency?:string;original:number;suggested:number;savings:number;target?:number};
const breakCategory=/^(?:food|meal|breakfast|lunch|dinner|restaurant|cafe|café|rest|break)$/i;
const transferCategory=/^(?:transport|transfer|flight|train|airport)$/i;

const timingGroup=(item:EditableActivity)=>breakCategory.test(item.category.trim())||isUnpinnedMealSlot(item)?'breaks':transferCategory.test(item.category.trim())?'transfers':'visits';

export function scheduleEvidence(items:readonly EditableActivity[]){
 const slots=items.map(item=>dayTimeSlot(item.time));
 const start=slots[0]?.from;
 const last=slots.at(-1);
 const finish=last&&last.until>last.from?last.until:undefined;
 const fullyTimed=slots.every((slot,i)=>slot&&slot.until>slot.from&&(i===0||slots[i-1]!.until<=slot.from));
 const span=start!==undefined&&finish!==undefined&&finish>=start&&fullyTimed?finish-start:undefined;
 const known={visits:0,breaks:0,transfers:0};
 const unknown={visits:0,breaks:0,transfers:0};
 for(const [i,item] of items.entries()){
  const slot=slots[i],group=timingGroup(item);
  if(slot&&slot.until>slot.from)known[group]+=slot.until-slot.from;
  else unknown[group]++;
 }
 const gap=span===undefined?undefined:span-known.visits-known.breaks-known.transfers;
 return {start,finish,span,...known,unknown,gap};
}

const duration=(value:number|undefined)=>value===undefined?'Not set':durationLabel(value);
const time=(value:number|undefined)=>value===undefined?'Not set':clockLabel(value);
const diff=(before:number|undefined,after:number|undefined,format:(v:number)=>string,lower='less',higher='more')=>before===undefined||after===undefined?undefined:before===after?'No change':format(Math.abs(after-before))+' '+(after<before?lower:higher);
function totalEstimate(items:readonly EditableActivity[],currency:string){
 const price=items.map(i=>sameCurrencyActivityEstimate(i,currency));
 if(price.some(n=>n===null))return undefined;
 const sum=price.reduce<number>((n,v)=>n+(v??0),0);
 return Number.isFinite(sum)?sum:undefined;
}
function comparableBudget(budget:Budget|undefined,currency:string):budget is Budget {
 return !!budget&&[budget.original,budget.suggested,budget.savings].every(n=>Number.isFinite(n)&&n>=0)&&
 (!budget.currency||budget.currency===currency)&&budget.original>=budget.suggested&&
 Math.abs(budget.original-budget.suggested-budget.savings)<1e-7;
}
function percent(before:number,after:number){
 return before>0?Math.round((before-after)/before*1000)/10:undefined;
}

export function decisionComparison(input:{original:readonly EditableActivity[];suggested:readonly EditableActivity[];before:WalkMetric|null;after:WalkMetric|null;currency:string;kind:ScenarioKind;budget?:Budget;routeLabel?:string;draftTiming?:TimingDraftEvidence}){
 const {original,suggested,before,after,currency,budget}=input;
 const a=scheduleEvidence(original),b=scheduleEvidence(suggested);
 const draftItems=suggested.filter(item=>input.draftTiming?.[item.id]);
 const hasDraft=!!draftItems.length;
 const mealOnlyTiming=(input.kind==='sleep'||input.kind==='time')&&!suggested.some(item=>timingGroup(item)==='visits');
 const incomparableTiming=hasDraft||mealOnlyTiming;
 const rows:DecisionRow[]=[];
 const draftNote=hasDraft?' · draft timing':'';
 rows.push({label:'Start',before:time(a.start),after:time(b.start)+(b.start!==undefined?draftNote:''),delta:incomparableTiming?undefined:diff(a.start,b.start,duration,'earlier','later')},
 {label:'Finish',before:time(a.finish),after:time(b.finish)+(b.finish!==undefined?draftNote:''),delta:incomparableTiming?undefined:diff(a.finish,b.finish,duration,'earlier','later')});
 const scheduleRow=(label:string,x:number|undefined,y:number|undefined)=>rows.push({label,before:duration(x),after:duration(y)+(y!==undefined?draftNote:''),delta:incomparableTiming?undefined:diff(x,y,duration)});
 scheduleRow('Scheduled day span',a.span,b.span);
 const bucket=(label:string,group:'visits'|'breaks'|'transfers')=>{
  const draftGroup=draftItems.filter(item=>timingGroup(item)===group);
  const estimate=draftGroup.some(item=>input.draftTiming?.[item.id]?.source==='estimate');
  const fmt=(value:number,unknown:number)=>unknown?(value?durationLabel(value)+' known':'No recorded duration')+' · '+unknown+' without duration':duration(value);
  const note=draftGroup.length?(estimate?' · includes estimated timing':' · includes draft timing'):'';
  rows.push({label,before:fmt(a[group],a.unknown[group]),after:fmt(b[group],b.unknown[group])+note,
   delta:mealOnlyTiming||a.unknown[group]||b.unknown[group]||draftGroup.length?undefined:diff(a[group],b[group],duration)});
 };
 bucket('Scheduled visits','visits');
 bucket('Scheduled meals & rest','breaks');
 if(a.transfers||b.transfers||a.unknown.transfers||b.unknown.transfers)bucket('Scheduled transfers','transfers');
 scheduleRow('Unallocated time between slots',a.gap,b.gap);
 const routeLabel=input.routeLabel??'Walk between stops';
 rows.push({label:routeLabel,before:before?km(before.metres):'Not verified',after:after?km(after.metres):'Not verified',delta:diff(before?.metres,after?.metres,km)});
 rows.push({label:'Walking time (estimated)',before:before?min(before.seconds):'Not verified',after:after?min(after.seconds):'Not verified',delta:diff(before?Math.ceil(before.seconds/60):undefined,after?Math.ceil(after.seconds/60):undefined,duration)});
 if(comparableBudget(budget,currency)){
  const rate=percent(budget.original,budget.suggested);
  rows.push({label:'Estimated stop cost',before:amountLabel(budget.original,currency),after:amountLabel(budget.suggested,currency),delta:diff(budget.original,budget.suggested,n=>amountLabel(n,currency))+(rate!==undefined&&rate>0?' ('+rate+'% of checked optional costs)':'')});
 }else{
  const x=totalEstimate(original,currency),y=totalEstimate(suggested,currency);
  // Even a comparable difference is an estimate, NOT a promise of money saved.
  const rate=x!==undefined&&y!==undefined?percent(x,y):undefined;
  const delta=diff(x,y,n=>amountLabel(n,currency));
  rows.push({label:'Saved cost estimates',before:savedEstimateLabel([...original],currency),after:savedEstimateLabel([...suggested],currency),delta:delta===undefined?undefined:delta+(rate!==undefined&&rate!==0?' ('+Math.abs(rate)+'% of recorded estimates)':'')});
 }
 rows.push({label:'Stops',before:String(original.length),after:String(suggested.length),delta:diff(original.length,suggested.length,n=>String(n),'fewer','more')});
 return {rows,beforeSchedule:a,afterSchedule:b};
}

export function reviewBudget(review:ReadyReview):Budget|undefined{
 return (review.proposal as typeof review.proposal & {budget?:Budget}).budget;
}

/** Explicit target scope: a verified reduction on known walking legs isn't a
 * door-to-door actual travel time; a draft time isn't a confirmed schedule. */
export function decisionGoalStatus(review:ReadyReview,goal:DecisionGoal|null,savedOriginal:readonly EditableActivity[],draftTimes=false,requestedStart?:number){
 if(!goal)return 'Review the comparison before deciding.';
 if(review.proposal.setAsideOnly||review.proposal.preparationOnly)return 'Goal not verified — this only prepares or sets aside visits.';
 if(goal.type==='skip')return review.suggested.some(i=>i.id===goal.id)?'Goal not met — the selected stop is retained.':review.manualOnly?'Selected stop removed in this draft; route not recalculated.':review.block?'Selected stop set aside; the new route or schedule needs review.':'Selected stop set aside; reviewed route and schedule available.';
 if(goal.type==='rain')return review.block?'Weather alternative needs review; not a confirmed safety clearance.':'Weather alternative reviewed; check local warnings and venue hours.';
 if(goal.type==='spend'){
  const budget=reviewBudget(review);
  if(!budget||budget.target===undefined)return 'Savings goal not verified.';
  return (budget.savings>=budget.target?'Goal met':'Goal not met')+' on checked optional costs only. Unknown costs, transport fares and actual payments are excluded.';
 }
 if(goal.type==='walk'){
  if(!review.before||!review.after)return 'Walking reduction cannot be verified.';
  const reached=goal.minutes!==undefined?(review.before.seconds-review.after.seconds)>=goal.minutes*60:review.before.metres-review.after.metres>=goal.metres;
  return (reached?'Goal met':'Goal not met')+' on checked walking legs.'+(review.block?' Schedule still needs review.':'');
 }
 if(!review.suggested.some(item=>timingGroup(item)==='visits'))return 'Timing goal cannot be verified — only meal, rest or transport slots remain; no visit schedule is confirmed.';
 const first=review.remainingOnly?review.remainingStarts?.after:dayTimeSlot(review.suggested.find(i=>!isUnpinnedMealSlot(i))?.time??'')?.from;
 const after=scheduleEvidence(review.suggested);
 const prior=scheduleEvidence(savedOriginal);
 const finish=goal.type==='time'&&goal.returnToStay&&review.accommodation?.return?review.accommodation.afterReturn:after.finish;
 const targetStart=goal.type==='sleep'?(requestedStart??goal.minute??(prior.start!==undefined&&goal.delay!==undefined?prior.start+goal.delay:undefined)):undefined;
 const targetEnd=goal.type==='time'?goal.minute:goal.flexibleEnd?undefined:goal.finishBy;
 if(goal.type==='sleep'&&(first===undefined||targetStart===undefined)||targetEnd!==undefined&&finish===undefined)return 'Timing goal cannot be verified without complete times.';
 if(goal.type==='sleep'&&first!<targetStart!||targetEnd!==undefined&&finish!>targetEnd)return 'Timing goal not met — the proposed schedule misses the requested window.';
 if(after.span===undefined)return 'Timing goal cannot be verified without complete, non-overlapping times.';
 if(draftTimes||review.block||!review.after&&review.suggested.filter(item=>!isUnpinnedMealSlot(item)).length>1)return 'Visit-time draft only — the requested window is not confirmed; timing or route still needs review.';
 return 'Timing goal met in the reviewed schedule; opening hours and actual travel may vary.';
}

type CostEvidence={stopId:string;title:string;amount:number;currency:string;source:string;removed:boolean};
type ChangeEvidence={review?:ReadyReview;goal?:DecisionGoal|null;currency?:string;draftTiming?:TimingDraftEvidence;priorities?:Readonly<Record<string,string>>;protectionReasons?:Readonly<Record<string,string>>};
export function decisionBenefit(review:ReadyReview,kind:ScenarioKind,currency:string,original:readonly EditableActivity[],goal?:DecisionGoal|null,draftTimes=false){
 const retained=original.filter(item=>review.suggested.some(next=>next.id===item.id)).length;
 const retention=retained+' of '+original.length+' activities retained';
 if(review.proposal.preparationOnly||review.proposal.setAsideOnly)return {headline:retention,note:'Preparation only; your goal has not been verified.'};
 if(kind==='spend'){
  const budget=reviewBudget(review);
  if(comparableBudget(budget,currency)&&budget.savings>0)return {headline:amountLabel(budget.savings,currency)+' estimated savings',note:'Checked optional, unpaid costs only. Actual spending stays unchanged.'};
 }
 if(kind==='walk'&&review.before&&review.after){
  const metres=review.before.metres-review.after.metres,seconds=review.before.seconds-review.after.seconds;
  if(goal?.type==='walk'&&goal.minutes!==undefined&&seconds>0)return {headline:min(seconds)+' less estimated walking time',note:'On checked walking legs only; not elapsed travel time.'};
  if(metres>0)return {headline:km(metres)+' less walking',note:'On checked walking legs only; not door-to-door travel.'};
  if(seconds>0)return {headline:min(seconds)+' less estimated walking time',note:'On checked walking legs only; not elapsed travel time.'};
 }
 if((kind==='sleep'||kind==='time')&&!review.manualOnly&&!review.block&&!draftTimes){
  const a=scheduleEvidence(original),b=scheduleEvidence(review.suggested);
  const before=review.remainingOnly?review.remainingStarts?.before:a.start;
  const after=review.remainingOnly?review.remainingStarts?.after:b.start;
  const complete=a.span!==undefined&&b.span!==undefined&&review.suggested.some(i=>timingGroup(i)==='visits')&&
   (!!review.after||review.suggested.filter(i=>!isUnpinnedMealSlot(i)).length<=1);
  if(complete&&kind==='sleep'&&before!==undefined&&after!==undefined&&after>before)
   return {headline:durationLabel(after-before)+' later start',note:'Scheduled start difference, not measured sleep or rest.'};
  if(complete&&kind==='time'&&a.span!>b.span!)
   return {headline:durationLabel(a.span!-b.span!)+' shorter scheduled day',note:'Saved vs suggested time span, not actual travel time.'};
 }
 if(kind==='rain')return {headline:retention,note:'Weather alternative; local warnings and opening hours still apply.'};
 if(kind==='skip'&&goal?.type==='skip'&&!review.suggested.some(i=>i.id===goal.id))
  return {headline:retention,note:review.manualOnly?'Selected stop set aside; other times and route are unchanged.':'Selected stop set aside; the new route and time are compared only where available.'};
 return {headline:retention,note:review.block||draftTimes?'Plan to review; no confirmed saving or timing benefit.':'Compare the checked timings, routes and optional costs below.'};
}

const scenarioReason:Record<ScenarioKind,string>={rain:'weather alternative',sleep:'later-start window',walk:'shorter walking comparison',spend:'optional cost comparison',time:'shorter available day',skip:'selected stop removal'};
export function decisionChanges(original:readonly EditableActivity[],suggested:readonly EditableActivity[],kind:ScenarioKind,evidence:ChangeEvidence={}){
 const changes=journeyChanges(original,suggested);
 const prior=new Map(original.map((item,index)=>[item.id,{item,index}]));
 const originalRetained=original.filter(item=>!changes.skipped.has(item.id)).map(item=>item.id);
 const suggestedRetained=suggested.filter(item=>!changes.added.has(item.id)).map(item=>item.id);
 const costs=(evidence.review?.proposal as {costEvidence?:readonly CostEvidence[]}|undefined)?.costEvidence;
 const oldTime=(stop:EditableActivity)=>dayTimeSlot(stop.time);
 const protectedReason=(item:EditableActivity)=>evidence.protectionReasons?.[item.id]??
   (evidence.priorities?.[item.id]==='Must visit'?'Your requested must-visit activity stays in the plan.':
    item.eventListing?'The dated event stays in the plan.':
    evidence.priorities?.[item.id]==='Fixed'?'The fixed arrangement stays unchanged.':undefined);
 return {
  kept:suggested.filter(i=>!changes.changed.has(i.id)&&!changes.added.has(i.id)),
  keptReasons:suggested.filter(i=>!changes.changed.has(i.id)&&!changes.added.has(i.id)).flatMap(stop=>{
   const reason=protectedReason(stop);
   return reason?[{stop,reason}]:[];
  }),
  changed:suggested.filter(i=>changes.changed.has(i.id)).map(stop=>{
   const previous=prior.get(stop.id)!.item,a=oldTime(previous),b=oldTime(stop);
   const moved=originalRetained.indexOf(stop.id)!==suggestedRetained.indexOf(stop.id);
   const timing=previous.time!==stop.time?(evidence.draftTiming?.[stop.id]||evidence.review?.proposal.estimatedTimeIds?.includes(stop.id)?
    'Proposed visit-time draft: '+(stop.time||'not set')+'; confirm hours and duration.':
    a&&b?'Scheduled '+clockLabel(b.from)+(b.from!==a.from?' instead of '+clockLabel(a.from):'')+' to fit the '+scenarioReason[kind]+'.':
    'Visit time changed to '+(stop.time||'not set')+'; original timing was incomplete.'):'';
   return {stop,reason:[timing,moved?'Changed its relative order in the '+scenarioReason[kind]+'.':''].filter(Boolean).join(' ')||'Adjusted in the '+scenarioReason[kind]+'.'};
  }),
  added:suggested.filter(i=>changes.added.has(i.id)).map(stop=>({stop,reason:kind==='rain'?'Indoor replacement with checked venue and walking evidence.':'Added to the suggested schedule.'})),
  removed:original.filter(i=>changes.skipped.has(i.id)).map(stop=>{
   const cost=costs?.find(row=>row.stopId===stop.id&&row.removed);
   const slot=oldTime(stop),finish=evidence.review?.proposal.scheduleFinishBy,start=evidence.review?.proposal.sleepStart;
   const specificTransfer=evidence.review?.proposal.details?.find(line=>line.includes('Leaving '+stop.title+' for later lets every remaining checked connection fit.'));
   let reason:string;
   if(specificTransfer)reason=specificTransfer;
   else if(kind==='spend'&&cost&&cost.currency===evidence.currency&&Number.isFinite(cost.amount)&&cost.amount>0)
    reason=amountLabel(cost.amount,cost.currency)+' checked optional, unpaid estimate; set aside to reduce estimated cost.';
   else if(kind==='rain')reason='Outdoor visit set aside for the selected weather condition.';
   else if(kind==='skip'&&evidence.goal?.type==='skip'&&evidence.goal.id===stop.id)reason='You selected this stop to set aside.';
   else if(slot&&finish!==undefined&&slot.until>finish)reason='Saved visit ends at '+clockLabel(slot.until)+', after the requested '+clockLabel(finish)+' finish.';
   else if(slot&&start!==undefined&&slot.from<start)reason='Saved visit begins at '+clockLabel(slot.from)+', before your requested '+clockLabel(start)+' start.';
   else if(evidence.review?.proposal.setAsideOnly)reason='Visit time is incomplete; set aside only, not a confirmed scenario benefit.';
   else if(kind==='walk')reason=evidence.review?.before&&evidence.review?.after?'Set aside in the checked walking comparison.':'Set aside for review; a shorter route has not been verified.';
   else if(kind==='spend')reason='Optional activity set aside in the cost comparison.';
   else reason='Flexible activity set aside to fit the '+scenarioReason[kind]+'.';
   return {stop,reason};
  }),
 };
}
