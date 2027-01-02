import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {journeyChanges} from '../../utils/whatIfPresentation';
import type {TimingDraftEvidence} from '../../utils/whatIfDecisionMetrics';
// A single What If scenario's controls, comparison and explicit apply/keep workflow.
import {useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import ScrollablePanel from './ScrollablePanel';
import {ActionButton} from '../design/ActionButton';
import {WhatHappensNext} from './WhatIfGuidance';
import {ScenarioComparison,ScenarioMetrics,ScenarioGoal,ScenarioChanges,ScenarioBenefit} from './WhatIfComparison';
import {whatIfWeather,weatherScenarios,type WeatherConditionId,type WhatIfWeather} from '../../utils/whatIfWeather';
import {isUnpinnedMealSlot,mealDetourNote} from '../../utils/whatIfMealWindows';
import {itineraryDisplayTitle} from '../../utils/itineraryDisplayTitle';
import {suggestTimes,timeIssues,withDraftTimes,provisionalVisitTimes,untimedFlexibleVisits,withDeferredTimingVisits,type TimeEdits} from '../../utils/whatIfTimeDraft';
import {favoriteTripCity} from '../../utils/itineraryFavorites';
import {updateItinerary,type SavedItinerary} from '../../utils/pipItinerary.mjs';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {whatIfStopStarted} from '../../utils/whatIfDay';
import {proposeLessTimeWithStay} from '../../utils/whatIfTiming';
import {proposeAdaptiveDay,proposeClockWindowDraft,proposeWalkGoal} from '../../utils/whatIfAdaptive';
import {stayEstimateLabels} from '../../utils/whatIfStayEvidence';
import {proposeSkip,stopPriority} from '../../utils/whatIfStops';
import {proposeVerifiedRain} from '../../utils/whatIfRainPlaces';
import {eligibleSpendLessStops,proposeSpendLess,savedSpendLessChoices} from '../../utils/whatIfBudget';
import {reviewScenario,reviewManualSkip,confirmScenario,type ReadyReview,type ScenarioReview,type ScenarioProposal} from '../../utils/whatIfReview';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {inTripForecastWindow} from '../../utils/tripWeather';
import {decisionRainForecast,stopWeatherSetting} from '../../utils/tripDecisionEvidence';
import {backupLimitText} from '../../utils/walkingNetworkEvidence';
import {lastEnd,clockLabel,amountLabel} from '../../utils/whatIfPresentation';
import {comparisonLookup,freshContext,readForReview,type Selection,type StaySelection,type Undo} from '../../utils/whatIfContext';
import {deferredStamp,withDeferredStops} from '../../utils/whatIfDeferred';
type Applied=(undo:Undo)=>void;

const sleepOffsets=[[30,'30 min'],[60,'1 hour'],[120,'2 hours']] as const;
type Request={type:'walk';metres:number;minutes?:number}|{type:'rain';outdoor?:string;override?:WeatherConditionId}|{type:'sleep';minute?:number;delay?:number;finishBy?:number;flexibleEnd?:boolean}|{type:'time';minute:number;returnToStay?:boolean}|{type:'skip';id:string}|{type:'spend';target:number;ceiling?:number;percentage?:number;confirmed?:{id:string;amount:number}};
const isOpenMeal=isUnpinnedMealSlot;
export function ChoiceList({label,children}:{label:string;children:ReactNode}){
 return <ScrollablePanel label={label} initialItems={5} mobileItems={4} compactOnMobile><div className="ww-what-if-choices">{children}</div></ScrollablePanel>;
}
export function ScenarioStage({plan,day,date,kind,onApplied,onKeep,userLocks,draft,openHelp,helpVisible,staySelection,autoPreview=true}: {
 plan:SavedItinerary;day:SavedItinerary['days'][number];date:string;kind:'rain'|'sleep'|'spend'|'time'|'skip'|'walk';onApplied:Applied;onKeep:()=>void;userLocks:readonly string[];draft:TimeEdits;openHelp:()=>void;helpVisible:boolean;staySelection:StaySelection;autoPreview?:boolean;
}){
 const localStorage=workspaceLocalStorage();
 const [offset,setOffset]=useState<number|'custom'|null>(null),[custom,setCustom]=useState(''),[target,setTarget]=useState(''),[verified,setVerified]=useState(''),[checkedPrice,setCheckedPrice]=useState('');
 const [walkUnit,setWalkUnit]=useState<'km'|'min'>('km'),[walkAmount,setWalkAmount]=useState('1');
 const [finishMode,setFinishMode]=useState<'original'|'custom'|'flexible'>(()=>lastEnd(day.items)===undefined?'flexible':'original'),[finishTime,setFinishTime]=useState(''),[returnToStay,setReturnToStay]=useState(true),[timeMode,setTimeMode]=useState<'finish'|'duration'>('finish'),[availableMinutes,setAvailableMinutes]=useState(''),[spendMode,setSpendMode]=useState<'saving'|'ceiling'|'percentage'>('saving');
 const [weather,setWeather]=useState<WhatIfWeather|null>(null),[override,setOverride]=useState<WeatherConditionId|undefined>();
 const lastRequest=useRef<Request|null>(null),automatic=useRef(false),initialPreviewStarted=useRef(false);
 const weatherSnapshot=useRef<Awaited<ReturnType<typeof fetchWeather>>|undefined>();
 const [draftTiming,setDraftTiming]=useState<TimingDraftEvidence>({}),[omissionsReviewed,setOmissionsReviewed]=useState(false);
 const [requestedStart,setRequestedStart]=useState<number|undefined>();
 const [manualSkip,setManualSkip]=useState<{review:ReadyReview;raw:string|null;ledger:string|null;selection:Selection}|null>(null);
 const [timingChoice,setTimingChoice]=useState<'estimate'|'defer'>('estimate');
 const [repairOpen,setRepairOpen]=useState<boolean|undefined>();
 const [result,setResult]=useState<ScenarioReview|null>(null),[notice,setNotice]=useState(''),[loading,setLoading]=useState(false),[hours,setHours]=useState(false);
 const [dailyLimit,setDailyLimit]=useState(false);
 const pending=useRef<AbortController|null>(null),proof=useRef<{raw:string|null;ledger:string|null;selection:Selection;draftOnly:boolean}|null>(null);
 const resultRef=useRef<HTMLElement>(null);
 const working=withDraftTimes(plan,day.id,draft).days.find(d=>d.id===day.id)!.items;
 const end=lastEnd(working);
 const originalFinish=working.filter(i=>!isOpenMeal(i)).at(-1);
 const savedFinish=originalFinish&&dayTimeSlot(originalFinish.time);
 const knownFinish=savedFinish&&savedFinish.until>savedFinish.from?savedFinish.until:undefined;
 const lastTimedFinish=working.filter(i=>!isOpenMeal(i)).map(i=>dayTimeSlot(i.time)).filter(t=>t&&t.until>t.from).at(-1)?.until;
 const explicitFinish=dayTimeSlot(finishTime)?.from;
 const base=useMemo(()=>{
  try{return freshContext(plan,{dayId:day.id,movableIds:[],userLocks,...staySelection},localStorage);}catch{return null;}
 },[plan,day.id,userLocks,staySelection.stay]);
 const nextStop=base&&working.find(item=>!isOpenMeal(item)&&!whatIfStopStarted(item,date,base.context));
 const untimed=base?untimedFlexibleVisits(plan,base.life,base.context):[];
 const hasMissing=working.some(item=>!isOpenMeal(item)&&(!dayTimeSlot(item.time)||dayTimeSlot(item.time)!.from===dayTimeSlot(item.time)!.until));
 const savedStart=nextStop?dayTimeSlot(nextStop.time)?.from:undefined;
 const setValue=(value:string)=>{setCustom(value);clearSettings();};
 const support=(delay:number)=>savedStart===undefined||savedStart+delay<1440;
 const start=offset==='custom'?dayTimeSlot(custom)?.from:undefined;
 useEffect(()=>()=>{const controller=pending.current;pending.current=null;controller?.abort();},[]);
 useEffect(()=>{if(result&&!automatic.current)resultRef.current?.focus();},[result]);
 const remaining=day.items.filter(item=>!base?.context.lockedIds.includes(item.id));
 const eligible=kind==='spend'&&base?eligibleSpendLessStops(plan,base.life,{...base.context,movableIds:remaining.map(i=>i.id)},base.expenses):[];
 const savedPrices=savedSpendLessChoices(plan,eligible);
 const hasSavedPrices=savedPrices.length>0;
 const chosen=eligible.find(item=>item.id===verified);
 const checkedAmount=chosen?.estimate??Number(checkedPrice);
 const clear=()=>{setManualSkip(null);setResult(null);setHours(false);setNotice('');setDailyLimit(false);setDraftTiming({});setOmissionsReviewed(false);proof.current=null;};
 // Time/pin repairs can change comparison inputs. Invalidate the old proof
 // and pending lookup, but keep the user's selected scenario preferences.
 const inputStamp=JSON.stringify([day.items,draft,userLocks,staySelection.stay]);
 useLayoutEffect(()=>{const controller=pending.current;pending.current=null;controller?.abort();setLoading(false);clear();},[inputStamp]);
 const clearSettings=()=>{lastRequest.current=null;setRequestedStart(undefined);setRepairOpen(undefined);clear();};
 const cancel=()=>{const controller=pending.current;pending.current=null;controller?.abort();onKeep();};
 function chooseManualSkip(id:string){
  if(pending.current)return;
  clear();if(kind==='skip')lastRequest.current={type:'skip',id};
  try{
   const s=readForReview(plan,{dayId:day.id,movableIds:[],userLocks,...staySelection},localStorage);
   const original=s.latest.days.find(row=>row.id===day.id);
   if(!original||JSON.stringify(original)!==JSON.stringify(day))throw Error('This day changed. Reopen it before editing.');
   const selection={dayId:day.id,userLocks,...staySelection,movableIds:original.items.filter(item=>!s.context.lockedIds.includes(item.id)).map(item=>item.id)};
   const review=reviewManualSkip(s.latest,s.life,{...s.context,...selection},id,s.expenses);
   if(review.status==='unavailable'){setResult(review);return;}
   setManualSkip({review,raw:s.raw,ledger:s.ledger,selection});
  }catch(error){setNotice(error instanceof Error?error.message:'The stop could not be checked.');}
 }

 async function compare(req:Request,auto=false,timing=timingChoice){
  if(pending.current)return;
  lastRequest.current=req;automatic.current=auto;setTimingChoice(timing);setRepairOpen(false);
  if(req.type==='sleep')setRequestedStart(undefined);
  clear();
  const controller=new AbortController();
  pending.current=controller;setLoading(true);
  const timer=window.setTimeout(()=>controller.abort(),60_000);
  try{
   const s=readForReview(plan,{dayId:day.id,movableIds:[],userLocks,...staySelection},localStorage);
   const original=s.latest.days.find(d=>d.id===day.id);
   if(!original||JSON.stringify(original)!==JSON.stringify(day))throw Error('This day changed. Reopen it before comparing.');
   const selection={dayId:day.id,userLocks,...staySelection,movableIds:original.items.filter(item=>!s.context.lockedIds.includes(item.id)).map(item=>item.id)};
   const context={...s.context,...selection};
   if(req.type==='skip'){
    const manual=reviewManualSkip(s.latest,s.life,context,req.id,s.expenses);
    if(manual.status==='ready')setManualSkip({review:manual,raw:s.raw,ledger:s.ledger,selection});
   }
   const city=favoriteTripCity(s.latest);
   const lookup=comparisonLookup(()=>setDailyLimit(true));
   const savedPins=new Set(s.saved.map(place=>place.id));
   const preferredIds=original.items.filter(item=>item.place&&savedPins.has(item.place.id)).map(item=>item.id);
   let inferred:TimeEdits={};
   let working=withDraftTimes(s.latest,day.id,draft);
   const timingDeferred=timing==='defer'?untimedFlexibleVisits(working,s.life,context).filter(i=>req.type!=='skip'||i.id!==req.id):[];
   async function inferTimes(){
    if(timingDeferred.length)working=withDeferredTimingVisits(working,day.id,timingDeferred.map(i=>i.id));
    if(!timeIssues(working.days.find(row=>row.id===day.id)!.items).length)return;
    // A missing route must not prevent a visit-duration suggestion. Actual
    // routes and time gaps are validated independently by reviewScenario.
    if(req.type!=='sleep'&&req.type!=='time'){
     try{inferred=(await suggestTimes(working,s.life,context,540,{},lookup,controller.signal)).edits;}
     catch(err){if(controller.signal.aborted)throw err;}
    }
    inferred=provisionalVisitTimes(working,s.life,context,inferred,540);
    working=withDraftTimes(working,day.id,inferred);
   }
   if(req.type!=='rain'&&(req.type!=='walk'||timing==='defer'))await inferTimes();
   let proposal:ScenarioProposal=await (async()=>{
    if(req.type==='rain'){
     let rawWeather=weatherSnapshot.current;
     if(city&&inTripForecastWindow(city,date,date)&&!req.override){
      try{
       rawWeather=await fetchWeather({lat:city.lat,lng:city.lng},AbortSignal.any([controller.signal,AbortSignal.timeout(5000)]),{hourly:true});
       weatherSnapshot.current=rawWeather;
      }catch{if(controller.signal.aborted)controller.signal.throwIfAborted();}
     }
     const forecast=city&&rawWeather?decisionRainForecast(city,date,rawWeather,new Date()):undefined;
     const evidence=whatIfWeather(city,date,rawWeather,new Date(),req.override);
     setWeather(evidence);
     if(evidence.risk===3)return {status:'unavailable',reason:'Pause affected travel and check the official warnings before deciding what to do.'} as const;
     if(evidence.source==='forecast'&&evidence.risk===0&&!req.outdoor)return {status:'unavailable',reason:'Keep your plan for now. The checked forecast did not flag a disruption.'} as const;
     await inferTimes();
     const candidates=working.days.find(row=>row.id===day.id)?.items??original.items;
     const affectedIds=evidence.windows.length?candidates.filter(item=>{
      const time=dayTimeSlot(item.time);return !!time&&evidence.windows.some(w=>time.from<w.end&&Math.max(time.until,time.from+1)>w.start);
     }).map(item=>item.id):undefined;
     return proposeVerifiedRain(working,s.life,context,{city,forecast,expenses:s.expenses,favorites:s.saved,outdoorId:req.outdoor,affectedIds,conditionLabel:evidence.source==='scenario'?evidence.label+' scenario · hypothetical, not a verified forecast.':evidence.source==='forecast'?evidence.label+' · destination forecast, not a safety clearance.':undefined},lookup,controller.signal);
    }
    if(req.type==='sleep'){
     const first=working.days.find(row=>row.id===day.id)?.items.find(item=>!isOpenMeal(item)&&!whatIfStopStarted(item,date,context)&&dayTimeSlot(item.time));
     const initial=original.items.find(item=>!isOpenMeal(item)&&!whatIfStopStarted(item,date,context)&&dayTimeSlot(item.time));
     const start=first?dayTimeSlot(first.time)?.from:initial?dayTimeSlot(initial.time)?.from:undefined;
     if(req.minute===undefined&&start===undefined)return {status:'unavailable',reason:'I need one starting time before I can suggest a later plan.'} as const;
     const startAt=req.minute??start!+(req.delay??30);setRequestedStart(startAt);
     if(!req.flexibleEnd&&req.finishBy===undefined)return {status:'unavailable',reason:'Choose a finish time for the shorter day.'} as const;
     const goal={kind:'sleep' as const,start:startAt,finishBy:req.flexibleEnd?1439:req.finishBy!,flexibleEnd:req.flexibleEnd};
     const optimized=await proposeAdaptiveDay(working,s.life,context,goal,lookup,controller.signal,preferredIds);
     if(optimized.status==='ready'){const first=optimized.items.find(item=>!isOpenMeal(item)&&!whatIfStopStarted(item,date,context));const from=first?dayTimeSlot(first.time)?.from:undefined;if(from!==undefined&&from>=startAt)return {...optimized,sleepStart:startAt};}
     const fallback=proposeClockWindowDraft(working,s.life,context,goal);
     return fallback.status==='ready'?{...fallback,sleepStart:startAt}:fallback;
    }
    if(req.type==='time'){
     const result=await proposeAdaptiveDay(working,s.life,context,{kind:'time',finishBy:req.minute,returnToStay:req.returnToStay},lookup,controller.signal,preferredIds);
     if(result.status==='ready')return result;
     // Retain an honest schedule-only alternative if verified reflow fails.
     const fallback=await proposeLessTimeWithStay(working,s.life,context,req.minute,lookup,controller.signal);
     return fallback.status==='ready'?{...fallback,scheduleFinishBy:req.minute,previewOnly:'The shortened visits are a draft. The requested route/timing could not be fully optimized.'}:proposeClockWindowDraft(working,s.life,context,{kind:'time',finishBy:req.minute,returnToStay:req.returnToStay});
    }
    if(req.type==='skip'){
     const originalSkip=proposeSkip(working,s.life,context,req.id,s.expenses);
     if(originalSkip.status!=='ready')return originalSkip;
     const result=await proposeAdaptiveDay(working,s.life,context,{kind:'skip',stopId:req.id},lookup,controller.signal,preferredIds);
     return result.status==='ready'?result:{...originalSkip,previewOnly:'The remaining route and arrival times could not be fully recalculated. This is a preview only.'};
    }
    if(req.type==='walk')return proposeWalkGoal(working,s.life,context,req.metres,lookup,controller.signal,preferredIds,req.minutes);
    if(req.type==='spend'){
     return proposeSpendLess(working,s.life,context,req.target,{expenses:s.expenses,preferredIds,ceiling:req.ceiling,percentage:req.percentage,
      ...(req.confirmed?{confirmed:{stopId:req.confirmed.id,amount:req.confirmed.amount,currency:s.latest.currency,optionalAndUnpaid:true as const}}:{})});
    }
    return {status:'unavailable',reason:'Choose a scenario.'} as const;
   })();
   // When timing is still incomplete, retain a useful draft and explain
   // exactly what is missing. Do not treat a partial plan as safe to apply.
   const candidateItems=working.days.find(row=>row.id===day.id)?.items??original.items;
   const canOfferRecovery=!(proposal.status==='unavailable'&&(req.type==='rain'&&proposal.reason.startsWith('Pause affected travel')||(req.type==='sleep'||req.type==='time')&&proposal.reason.includes('protected stop')));
   if(proposal.status==='unavailable'&&canOfferRecovery&&timingDeferred.length&&candidateItems.length&&candidateItems.some(i=>!isOpenMeal(i))){
    proposal={status:'ready',items:candidateItems,summary:'Keep the timed visits and set aside the untimed ones.',details:[proposal.reason,'Set aside: '+timingDeferred.map(i=>i.title).join(', ')+'.'],setAsideOnly:true};
   }
   if(proposal.status==='unavailable'&&canOfferRecovery&&req.type!=='sleep'&&req.type!=='time'&&Object.keys(inferred).length&&candidateItems.length){
    proposal={status:'ready',items:candidateItems,summary:'Review suggested visit times before replanning.',details:[proposal.reason,'These are estimated visit lengths, not opening hours or verified travel times.'],previewOnly:'The scenario goal is not verified. Adjust preferences or review the times and try again.',preparationOnly:true};
   }
   if(proposal.status==='ready'&&timingDeferred.length)proposal={...proposal,details:[...(proposal.details??[]),'Untimed visits set aside: '+timingDeferred.map(i=>i.title).join(', ')+'.']};
   const draftOnly=(Object.keys({...inferred,...draft}).length>0||timingDeferred.length>0)&&proposal.status==='ready'&&proposal.items.some(item=>!original.items.some(before=>before.id===item.id));
   const review=await reviewScenario(draftOnly?working:s.latest,s.life,context,proposal,lookup,controller.signal);
   if(!controller.signal.aborted){proof.current={raw:s.raw,ledger:s.ledger,selection,draftOnly};const draftEvidence:Record<string,TimingDraftEvidence[string]>=Object.fromEntries([...Object.entries(draft).map(([id,time])=>[id,{time,source:'reviewed-draft' as const}]),...Object.entries(inferred).map(([id,time])=>[id,{time,source:'estimate' as const}])]);
    if(review.status==='ready')for(const id of review.proposal.estimatedTimeIds??[]){const item=review.suggested.find(i=>i.id===id);if(item&&!draftEvidence[id])draftEvidence[id]={time:item.time,source:'estimate',scope:'suggested'};}
    setDraftTiming(draftEvidence);setResult(review);}
  }catch(error){
   if(!controller.signal.aborted)setNotice(error instanceof Error?error.message:'This day couldn’t be checked. Try again.');
  }finally{
   window.clearTimeout(timer);
   if(pending.current===controller){pending.current=null;setLoading(false);
    if(controller.signal.aborted)setNotice('The comparison timed out. My Itinerary is unchanged.');}
  }
 }
 useEffect(()=>{
  initialPreviewStarted.current=true;
  if(kind==='sleep'){setOffset(support(60)?60:support(30)?30:null);if(knownFinish===undefined)setFinishMode('flexible');}
  if(kind==='rain'&&autoPreview)void compare({type:'rain'},true);
  if(kind==='spend'&&hasSavedPrices){
   const smallest=Math.min(...savedPrices.map(price=>price.amount));
   setTarget(String(smallest));if(autoPreview)void compare({type:'spend',target:smallest},true);
  }else if(kind==='spend'){
   const recorded=eligible.filter(i=>typeof i.estimate==='number'&&i.estimate>0).sort((a,b)=>a.estimate!-b.estimate!)[0];
   if(recorded){setVerified(recorded.id);setTarget(String(recorded.estimate));}
  }
  if(kind==='time'){
   const anchor=end??working.reduce((latest,stop)=>Math.max(latest,dayTimeSlot(stop.time)?.until??0),0);
   const limit=anchor>=660?anchor-60:1080;
   const first=working.map(stop=>dayTimeSlot(stop.time)?.from).find(minute=>minute!==undefined);
   if(working.length>=2&&(first===undefined||limit>first)&&(base?.context.localToday!==date||limit>(base.context.localMinute??0))){
    setCustom(clockLabel(limit));
   }
  }
 },[kind]);
 function apply(review:ReadyReview,manual=false){
  const checked=manual&&manualSkip?.review===review?{...manualSkip,draftOnly:false}:manual?null:proof.current;
  if(!checked||checked.draftOnly||!manual&&massRemoval&&!omissionsReviewed)return;
  try{
   const {raw,ledger}=readForReview(plan,checked.selection,localStorage);
   if(checked.raw!==raw||checked.ledger!==ledger)throw Error('The trip or spending records changed. Compare again before applying.');
   let rollback:Undo|undefined;
   updateItinerary(localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,checked.selection,localStorage);
    const change=confirmScenario(latest,life,context,review,true,hours);
    if(!change)throw Error('This comparison expired or the trip changed. Compare again before applying.');
    const queue=withDeferredStops(latest,change.days,day.id,manual||review.proposal.setAsideOnly?'skip':kind);
    rollback={kind:'scenario',token:change.token,selection:context,ledger,deferred:{before:latest.whatIfDeferred,after:deferredStamp({whatIfDeferred:queue})}};
    return {days:change.days,whatIfDeferred:queue};
   });
   if(manual){const controller=pending.current;pending.current=null;controller?.abort();setLoading(false);}
   clear();if(rollback)onApplied(rollback);
  }catch(error){setNotice(error instanceof Error?error.message:'No changes were saved.');}
 }
 const draftOnly=proof.current?.draftOnly===true;
 const hasDraft=Object.keys(draft).length>0||Object.keys(draftTiming).length>0;
 const rainCandidates=remaining.filter(item=>stopWeatherSetting(item.category)==='unknown'&&!isOpenMeal(item));
 const severe=kind==='rain'&&weather?.risk===3;
 const deferred=result?.status==='ready'?result.original.filter(stop=>!result.suggested.some(item=>item.id===stop.id)).map(stop=>({stop,kind})):[];
 const changes=result?.status==='ready'?journeyChanges(day.items,result.suggested):null;
 const massRemoval=deferred.length>=3&&deferred.length*2>=day.items.length;
 const priorityEvidence=base?day.items.map(item=>[item.id,stopPriority(item,base.life,base.context,plan,date,base.expenses)] as const):[];
 const priorities=Object.fromEntries(priorityEvidence.flatMap(([id,priority])=>priority.kind==='flexible'?[]:[[id,priority.kind==='must-visit'?'Must visit':'Fixed']]));
 const protectionReasons=Object.fromEntries(priorityEvidence.flatMap(([id,priority])=>priority.reason?[[id,priority.reason]]:[]));
 const chooseOutdoor=kind==='rain'&&!severe&&!loading&&result?.status==='unavailable'&&rainCandidates.length>0;
 const autoComparison=autoPreview&&(kind==='rain'||kind==='spend'&&hasSavedPrices);
 const initialPreviewPending=autoComparison&&!initialPreviewStarted.current;
 const repairExpanded=repairOpen??(!result&&!autoComparison&&kind!=='walk');
 const hasForm=kind!=='rain'&&!result&&!loading&&!manualSkip&&!initialPreviewPending;
 const request=lastRequest.current;
 const goalLabel=request?.type==='sleep'?`${request.delay!==undefined?`${request.delay===120?'2 hours':request.delay===60?'1 hour':`${request.delay} min`} later · `:''}Requested start: ${(requestedStart??request.minute)!<1440?clockLabel((requestedStart??request.minute)!):'Time to confirm'} · ${request.flexibleEnd?'Flexible finish':request.finishBy!==undefined?'Finish by '+clockLabel(request.finishBy):'Finish to confirm'}`:request?.type==='time'?'Finish by '+clockLabel(request.minute):request?.type==='walk'?`Reduce walking by ${request.minutes!==undefined?`${request.minutes} min`:`${request.metres/1000} km`}`:request?.type==='spend'?request.percentage!==undefined?`Save ${request.percentage}% of checked optional costs`:request.ceiling!==undefined?`Known cost limit: ${amountLabel(request.ceiling,plan.currency)}`:`Savings goal: ${amountLabel(request.target,plan.currency)}`:request?.type==='skip'?`Skip ${day.items.find(item=>item.id===request.id)?.title??'the selected stop'}`:request?.type==='rain'?request.override?'Weather simulation: '+(weatherScenarios.find(([id])=>id===request.override)?.[1]??request.override):'Destination forecast or rain preview':undefined;
 const stateLabel=result?.status==='ready'?result.block||draftOnly||result.hoursNeeded&&!hours?'Needs review':'Ready':result?.status==='unavailable'?severe?'No suitable alternative':hasMissing||/check|missing|verify|verified|unconfirmed|choose|try|price|route|time/i.test(result.reason)?'Needs review':'No suitable alternative':null;
 const targetValue=Number(target);
 const requestedDuration=Number(availableMinutes);
 const durationFinish=savedStart!==undefined&&Number.isInteger(requestedDuration)&&requestedDuration>0&&savedStart+requestedDuration<1440?savedStart+requestedDuration:undefined;
 const timeCutoff=timeMode==='duration'?durationFinish:dayTimeSlot(custom)?.from;
 const validSpendGoal=target.trim()!==''&&Number.isFinite(targetValue)&&(spendMode==='ceiling'?targetValue>=0:targetValue>0)&&(spendMode!=='percentage'||targetValue<=100);
 const spendRequest:Extract<Request,{type:'spend'}>={type:'spend',target:spendMode==='percentage'?0:targetValue,...(spendMode==='ceiling'?{ceiling:targetValue}:spendMode==='percentage'?{percentage:targetValue}:{})};
 // An explicit stop removal does not assert the scenario goal, savings, or
 // checked route. It remains available when optimization or pricing fails.
 const manualChoices=(kind==='spend'?eligible:remaining.filter(item=>!isOpenMeal(item))).filter(item=>kind!=='rain'||stopWeatherSetting(item.category)!=='indoor');
 const offerManual=!!base&&kind!=='skip'&&!severe&&!loading&&!manualSkip&&manualChoices.length>0&&(result?.status==='unavailable'||result?.status==='ready'&&!!result.block||!!notice||kind==='spend'&&!hasSavedPrices);
 const hotelEstimates=stayEstimateLabels(staySelection.stay);
 const missingTimes=hasMissing&&!severe&&<section className="ww-what-if-note" aria-label="Missing visit times" aria-busy={loading}>
   <strong>Some visits need times</strong><p>Suggested visit lengths are estimates, not opening hours. We check routes separately. Fixed and already-started stops stay protected.</p>
   {untimed.length>0&&<><p className="ww-small">{untimed.map(i=>itineraryDisplayTitle(i.title).title).join(', ')}</p><div className="ww-what-if-actions">
    <ActionButton disabled={loading} aria-pressed={timingChoice==='estimate'} onClick={()=>{setTimingChoice('estimate');if(lastRequest.current)void compare(lastRequest.current,false,'estimate');}}>Suggest visit times</ActionButton>
    <ActionButton disabled={loading} aria-pressed={timingChoice==='defer'} onClick={()=>{setTimingChoice('defer');if(lastRequest.current)void compare(lastRequest.current,false,'defer');}}>Set untimed visits aside</ActionButton>
   </div>{!lastRequest.current&&<p className="ww-small" role="status">{timingChoice==='estimate'?'The next comparison will suggest visit times.':'The next comparison will try setting untimed flexible visits aside.'}</p>}</>}
   <ActionButton disabled={loading} onClick={openHelp}>Review or enter times here</ActionButton>
  </section>;
 const form=<fieldset className="ww-what-if-stage" disabled={loading} aria-label="Sleep more settings">
   <p>{base?.context.localToday===date?'How much later should the next stop start?':'How much later?'}</p>
   <div className="ww-what-if-actions" role="group" aria-label="Start later by">
    {sleepOffsets.map(([delay,title])=><ActionButton key={delay} variant="filter" aria-pressed={offset===delay&&support(delay)} disabled={!support(delay)} onClick={()=>{if(support(delay)){setOffset(delay);clearSettings();}}}>{title}</ActionButton>)}
    <ActionButton variant="filter" aria-pressed={offset==='custom'} onClick={()=>{if(!custom&&savedStart!==undefined&&support(30))setCustom(clockLabel(savedStart+30));setOffset('custom');clearSettings();}}>Custom</ActionButton>
   </div>
   {offset!==null&&offset!=='custom'&&savedStart!==undefined&&<p className="ww-small">Saved next visit: {clockLabel(savedStart)} · Requested start: {clockLabel(savedStart+offset)}</p>}
   {offset==='custom'&&<label className="ww-what-if-day">Start no earlier than (local time)<input type="time" value={custom} onChange={e=>setValue(e.target.value)}/></label>}
   <label className="ww-what-if-day">When should the day end?
    <select value={finishMode==='original'&&knownFinish===undefined?'flexible':finishMode} onChange={e=>{setFinishMode(e.target.value as typeof finishMode);clearSettings();}}>
     {knownFinish!==undefined&&<option value="original">Keep original finish ({clockLabel(knownFinish)})</option>}
     <option value="custom">Choose latest finish</option>
     <option value="flexible">Flexible finish</option>
    </select>
   </label>
   {knownFinish===undefined&&<p className="ww-small">Your original finish is not set. {lastTimedFinish!==undefined?`The last saved timed stop ends at ${clockLabel(lastTimedFinish)}, but later stops still need times. This is not your day's finish.`:'Some stops do not have complete times.'} Choose an explicit finish if needed, or keep the finish flexible for the draft.</p>}
   {finishMode==='custom'&&<label className="ww-what-if-day">Finish by (local time)<input type="time" value={finishTime} onChange={e=>{setFinishTime(e.target.value);clearSettings();}}/></label>}
   {!result&&!loading&&<WhatHappensNext kind="sleep"/>}
   <div className="ww-what-if-actions"><ActionButton variant="primary"
    disabled={offset===null||offset==='custom'&&(start===undefined||savedStart!==undefined&&start<=savedStart)||finishMode!=='flexible'&&(finishMode==='original'?knownFinish??explicitFinish:explicitFinish)===undefined}
    onClick={()=>{if(offset!==null)void compare({type:'sleep',...(offset==='custom'?{minute:start}:{delay:offset,...(savedStart!==undefined?{minute:savedStart+offset}:{})}),flexibleEnd:finishMode==='flexible',finishBy:finishMode==='original'?knownFinish??explicitFinish:explicitFinish});}}>Preview a later start</ActionButton></div>
  </fieldset>;
 const weatherForm=<div className="ww-what-if-stage">

   <label className="ww-what-if-day">Condition to simulate
    <select value={override??''} onChange={e=>{setOverride(e.target.value as WeatherConditionId||undefined);clearSettings();}}>
     <option value="">Use destination forecast</option>
     {weatherScenarios.map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select>
   </label>{!result&&<WhatHappensNext kind="rain"/>}<div className="ww-what-if-actions"><ActionButton variant="primary" onClick={()=>void compare({type:'rain',override})}>Review weather plan</ActionButton></div>
  </div>;
 return <div className="ww-what-if-stage">
  {kind==='sleep'&&!manualSkip&&(result||loading?<details className="ww-what-if-preferences"><summary><span aria-label="Selected comparison goal">{goalLabel||'Sleep more'}</span><span>Edit timing</span></summary>{form}</details>:form)}
  {hasForm&&kind==='time'&&<>
   <label className="ww-what-if-day">Plan by<select value={timeMode} onChange={e=>{setTimeMode(e.target.value as typeof timeMode);clearSettings();}}><option value="finish">Latest finish</option><option value="duration">Available time</option></select></label>
   {timeMode==='finish'?<label className="ww-what-if-day">Finish by (local time)<input type="time" value={custom} onChange={e=>setValue(e.target.value)}/></label>:<><label className="ww-what-if-day">Available minutes<input type="number" inputMode="numeric" min="1" step="1" value={availableMinutes} onChange={e=>{setAvailableMinutes(e.target.value);clearSettings();}}/></label><p className="ww-small">{savedStart===undefined?'Enter a saved start time or choose Latest finish first.':durationFinish===undefined?'Choose a duration within the same day.':`From ${clockLabel(savedStart)} · Finish by ${clockLabel(durationFinish)}`}</p></>}
   {end!==undefined&&<p className="ww-small">Saved finish: {clockLabel(end)}</p>}
   {staySelection.stay?.return&&<label className="ww-what-if-day"><input type="checkbox" checked={returnToStay} onChange={e=>{setReturnToStay(e.target.checked);clearSettings();}}/> Include the return to accommodation before this time</label>}
   <WhatHappensNext kind="time"/>
   <div className="ww-what-if-actions"><ActionButton variant="primary" disabled={timeCutoff===undefined} onClick={()=>{if(timeCutoff!==undefined)void compare({type:'time',minute:timeCutoff,returnToStay});}}>Preview changes</ActionButton></div>
  </>}
  {hasForm&&kind==='walk'&&<>
   <p className="ww-small">Choose how much walking to reduce. We’ll check the map connections and suggest visit times if needed. Fixed visits stay protected.</p>
   <label className="ww-what-if-day">Goal by<select value={walkUnit} onChange={e=>{setWalkUnit(e.target.value as typeof walkUnit);setWalkAmount(e.target.value==='min'?'15':'1');clearSettings();}}><option value="km">Distance (km)</option><option value="min">Walking time (minutes)</option></select></label>
   <label className="ww-what-if-day">Reduce walking by ({walkUnit})<input type="number" inputMode="decimal" min="0.1" step="any" value={walkAmount} onChange={e=>{setWalkAmount(e.target.value);clearSettings();}}/></label>
   <WhatHappensNext kind="walk"/>
   <div className="ww-what-if-actions"><ActionButton variant="primary" disabled={!Number.isFinite(Number(walkAmount))||Number(walkAmount)<=0} onClick={()=>void compare({type:'walk',metres:walkUnit==='km'?Number(walkAmount)*1000:0,...(walkUnit==='min'?{minutes:Number(walkAmount)}:{})})}>Compare shorter day</ActionButton></div>
  </>}
  {hasForm&&kind==='skip'&&<>
   <p>Which stop would you skip?</p>
   <WhatHappensNext kind="skip"/>
   {base&&remaining.some(item=>!isOpenMeal(item))?<ChoiceList label="Stops you can skip">{remaining.filter(item=>!isOpenMeal(item)).map(item=>
    <ActionButton key={item.id} data-scroll-item onClick={()=>chooseManualSkip(item.id)}>{item.title}</ActionButton>)}
   </ChoiceList>:<p>There isn’t a flexible stop to set aside on this day.</p>}
  </>}
  {kind==='spend'&&staySelection.stay?.structured&&<p className="ww-small">Accommodation stays unchanged: {hotelEstimates.length?hotelEstimates.join(' · '):'No confirmed estimate'}. Accommodation charges and payments are not counted as savings.</p>}
  {hasForm&&kind==='spend'&&<>
   {eligible.length===0?<><p>No stop on this day can be safely removed to save money. Fixed and paid stops stay in your plan.</p><WhatHappensNext kind="spend"/><ActionButton onClick={onKeep}>Keep original</ActionButton></>:<>
    <p>Compare checked, optional costs only. Unknown prices and past payments are excluded.</p>
    {plan.budget>0&&<p className="ww-small">Trip budget: {amountLabel(plan.budget,plan.currency)}. This comparison does not change your budget or spending.</p>}
    {!hasSavedPrices&&eligible.some(i=>typeof i.estimate==='number'&&i.estimate>0)&&<p className="ww-small">Saved estimates are available below. Confirm an unpaid cost to compare without re-entering it.</p>}
    <label className="ww-what-if-day">Your goal<select value={spendMode} onChange={e=>{setSpendMode(e.target.value as typeof spendMode);setTarget('');clearSettings();}}><option value="saving">Save an amount</option><option value="percentage">Save a percentage of checked optional costs</option><option value="ceiling">Remaining known cost ceiling</option></select></label>
    <div className="ww-what-if-actions" role="group" aria-label="Savings target">
     {spendMode==='saving'&&[10,25,50].map(value=><ActionButton key={value} aria-pressed={target===String(value)} onClick={()=>{setTarget(String(value));clearSettings();}}>{amountLabel(value,plan.currency)}</ActionButton>)}
    </div>
    <label className="ww-what-if-day">{spendMode==='percentage'?'Savings goal (%)':`${spendMode==='saving'?'Savings goal':'Known cost limit'} (${plan.currency})`}<input type="number" min="0" max={spendMode==='percentage'?100:undefined} inputMode="decimal" step="any" value={target} onChange={e=>{setTarget(e.target.value);clearSettings();}}/></label>
    <WhatHappensNext kind="spend"/>
    {hasSavedPrices&&<div className="ww-what-if-actions"><ActionButton variant="primary" disabled={!validSpendGoal} onClick={()=>void compare(spendRequest)}>Preview savings</ActionButton></div>}
    <details open={!hasSavedPrices&&eligible.some(i=>typeof i.estimate==='number'&&i.estimate>0)||undefined}>
    <summary>{hasSavedPrices?'Check another optional price':'No checked prices yet. Add one'}</summary>
    <label className="ww-what-if-day">Optional, unpaid stop with a price you’ve checked
     <select value={verified} onChange={e=>{setVerified(e.target.value);setCheckedPrice('');clearSettings();}}>
      <option value="">Choose a stop</option>{eligible.map(item=><option key={item.id} value={item.id}>{item.title}{item.estimate!==null?' · '+amountLabel(item.estimate,plan.currency):''}</option>)}
     </select></label>
    {chosen?.estimate===null&&<label className="ww-what-if-day">Checked, unpaid price ({plan.currency})<input type="number" min="0" inputMode="decimal" step="any" value={checkedPrice} onChange={e=>{setCheckedPrice(e.target.value);clearSettings();}}/></label>}
    <div className="ww-what-if-actions"><ActionButton variant="primary" disabled={!chosen||!validSpendGoal||!Number.isFinite(checkedAmount)||checkedAmount<=0} onClick={()=>void compare({...spendRequest,confirmed:{id:verified,amount:checkedAmount}})}>Preview savings</ActionButton></div>
    </details>
   </>}
  </>}


  {loading&&<div className="ww-what-if-pending"><p role="status">Pip is checking your plan…</p>{kind!=='sleep'&&goalLabel&&<p className="ww-small">{goalLabel}</p>}<ActionButton onClick={cancel}>Cancel comparison</ActionButton></div>}
  {dailyLimit&&<p className="ww-what-if-note" role="status">{backupLimitText}</p>}
  {notice&&<p role={notice==='Original plan kept.'?'status':'alert'}>{notice}</p>}
  {kind==='rain'&&!loading&&!result&&!manualSkip&&!initialPreviewPending&&weatherForm}

  {result&&<section ref={resultRef} tabIndex={-1} className="ww-what-if-comparison" aria-label={kind==='sleep'?'Timing comparison':'Scenario comparison'}>
   {severe&&weather&&<div role="alert" className="ww-what-if-note">
    <strong>{weather.label}{weather.source==='scenario'?' (simulation)':' may affect travel'}</strong>
    <p>Pause affected travel. Check official advice and closures before making another plan.</p>
    <p className="ww-small">{weather.note}</p>
    <a href={weather.official.url} target="_blank" rel="noreferrer">{weather.official.label}</a>
   </div>}
   <header className="ww-what-if-head"><h4>{result.status==='ready'&&result.proposal.preparationOnly?'Visit-time draft (not a new plan)':result.status==='ready'&&result.proposal.setAsideOnly?'Set-aside option':result.status==='unavailable'?'No confirmed alternative':result.block||draftOnly?'Plan to review':'Recommended plan'}</h4>{stateLabel&&<span className="ww-card-title" data-state={stateLabel}>{stateLabel}{result.status==='ready'&&result.proposal.setAsideOnly?' · set aside only':''}</span>}</header>
   {kind!=='sleep'&&goalLabel&&<p className="ww-small" aria-label="Selected comparison goal">{goalLabel}</p>}
   {result.status==='unavailable'?<>
    <p>{severe?'Keep your plan unchanged for now.':chooseOutdoor?'Keep your plan for now, or pick an outdoor stop to see what could change.':result.reason}</p>
    {chooseOutdoor&&<details className="ww-walk-detail"><summary>Which stop is outdoors?</summary>
     <ChoiceList label="Outdoor stop choices">{rainCandidates.map(item=><ActionButton key={item.id} data-scroll-item onClick={()=>void compare({type:'rain',outdoor:item.id,override})}>{item.title}</ActionButton>)}</ChoiceList>
    </details>}
    <div className="ww-what-if-actions">{!severe&&stateLabel==='Needs review'&&<ActionButton variant="primary" onClick={openHelp}>Review missing details</ActionButton>}<ActionButton onClick={onKeep}>Keep original</ActionButton>{!severe&&<ActionButton onClick={clear}>Change settings</ActionButton>}</div>
   </>:result.proposal.preparationOnly?<><p>{result.proposal.summary}. This only prepares missing information; the selected scenario has not been achieved.</p><ScenarioMetrics review={result} kind={kind} currency={plan.currency} savedOriginal={day.items} draftTiming={draftTiming}/><ScenarioComparison review={result} city={plan.destination} kind={kind} currency={plan.currency} savedOriginal={day.items} draftTiming={draftTiming}/><ActionButton variant="primary" onClick={openHelp}>Review or enter visit times</ActionButton><ActionButton onClick={clear}>Change settings</ActionButton><ActionButton onClick={onKeep}>Keep original</ActionButton></>:<>
    <ScenarioBenefit review={result} kind={kind} currency={plan.currency} savedOriginal={day.items} goal={request} draftTimes={hasDraft}/>
    <h4>{result.proposal.summary}</h4>
    <div className="ww-walk-metrics ww-what-if-decision"><div className="ww-what-if-stage">
    <ScenarioGoal review={result} goal={request} savedOriginal={day.items} draftTimes={hasDraft} requestedStart={requestedStart}/>
    <ScenarioMetrics review={result} kind={kind} currency={plan.currency} savedOriginal={day.items} draftTiming={draftTiming}/>
    <p className="ww-small"><strong>{changes?.kept}</strong> kept · <strong>{changes?.changed.size}</strong> adjusted · <strong>{changes?.skipped.size}</strong> set aside{changes?.added.size?<> · <strong>{changes.added.size}</strong> added</>:null}</p>

    </div><div className="ww-what-if-stage">
    {result.mealDetourUnverified&&<p className="ww-small">{mealDetourNote}</p>}
    {weather&&kind==='rain'&&<p className="ww-small">{weather.source==='scenario'?weather.label+' · simulation':weather.source==='forecast'?weather.label+' · destination forecast':'Forecast unavailable · assuming rain for this preview'}{weather.windows[0]?' from about '+clockLabel(weather.windows[0].start):''}</p>}
    {kind==='rain'&&result.proposal.details?.[0]&&weather?.source!=='forecast'&&<p className="ww-small">{result.proposal.details[0]}</p>}
    {kind==='rain'&&weather?.risk===2&&<p>Check <a href={weather.official.url} target="_blank" rel="noreferrer">official warnings</a> and local closures before travelling. The route is not a safety clearance.</p>}
    {hasDraft&&<p className="ww-small">Preview with draft times. My Itinerary is unchanged. {kind==='sleep'&&savedStart===undefined&&'The starting time is estimated. '}Suggested visit lengths are estimates, not verified opening hours.</p>}
    {result.proposal.setAsideOnly&&<p className="ww-small">{result.proposal.details?.[0]} Your scenario goal has not been verified. This option only sets the untimed visits aside.</p>}
    {result.block&&<p className="ww-what-if-note">{result.block} The suggested plan is a preview, not a verified itinerary.</p>}
    {result.after?.fits===false&&<p className="ww-small">The checked walking connections do not fit these visit times. The displayed finish excludes travel that cannot fit; no actual arrival or finish is verified.</p>}
    {draftOnly&&<p>Check and save the reviewed times before applying a replacement venue.</p>}
    {!result.block&&!draftOnly&&result.hoursNeeded&&<div className="ww-what-if-stops"><label><input type="checkbox" checked={hours} onChange={e=>setHours(e.target.checked)}/>
     <span>{hasDraft?'I’ve reviewed the draft times and checked that the places are open.':'I’ve checked that the rescheduled places are open at the new times.'}</span></label></div>}
    <ScenarioChanges review={result} kind={kind} savedOriginal={day.items} priorities={priorities} protectionReasons={protectionReasons} goal={request} currency={plan.currency} draftTiming={draftTiming}/>
    {massRemoval&&!result.block&&!draftOnly&&<div className="ww-what-if-note"><strong>{deferred.length} of {day.items.length} stops would move to later.</strong><label><input type="checkbox" checked={omissionsReviewed} onChange={e=>setOmissionsReviewed(e.target.checked)}/> I have reviewed every set-aside stop and want to keep these places for another day.</label></div>}
    <div className="ww-what-if-actions">
     {!result.block&&!draftOnly&&<ActionButton variant="primary" disabled={result.hoursNeeded&&!hours||massRemoval&&!omissionsReviewed} onClick={()=>apply(result)}>Use this plan</ActionButton>}
     {result.block&&<ActionButton variant="primary" onClick={openHelp}>Review schedule details</ActionButton>}
     <ActionButton onClick={onKeep}>Keep original</ActionButton>
     <ActionButton className="ww-what-if-quiet" onClick={clear}>Change settings</ActionButton>
    </div>
    </div></div>
    <ScenarioComparison review={result} city={plan.destination} kind={kind} currency={plan.currency} savedOriginal={day.items} draftTiming={draftTiming}/>
    {deferred.length>0&&!result.block&&!draftOnly&&<p className="ww-small">Apply to save the set-aside visits for later.</p>}
    {(result.block&&lastRequest.current||weather)&&<details className="ww-walk-detail"><summary>Other review options</summary><div className="ww-what-if-actions">
      {!result.block&&<ActionButton onClick={openHelp}>Review schedule details</ActionButton>}{result.block&&lastRequest.current&&<ActionButton onClick={()=>void compare(lastRequest.current!)}>Check again</ActionButton>}
      {weather&&<a href={weather.official.url} target="_blank" rel="noreferrer">{weather.official.label}</a>}
    </div></details>}
   </>}
  </section>}
  {result&&kind==='rain'&&<details className="ww-walk-detail"><summary>Edit weather condition</summary>{weatherForm}</details>}

  {manualSkip&&<section aria-label="Manual stop removal" className="ww-what-if-note ww-what-if-stage">
   <header className="ww-what-if-head"><strong>{manualSkip.review.proposal.summary}</strong><span className="ww-card-title" data-state="Ready">Ready · manual edit</span></header><p>Other visits keep their saved times and order. No new route is confirmed. {kind!=='skip'&&'This does not confirm that your scenario goal or any saving is met. '}You can undo this change.</p>
   {!result&&<><ScenarioGoal review={manualSkip.review} goal={request} savedOriginal={day.items}/><ScenarioMetrics review={manualSkip.review} kind={kind} currency={plan.currency} savedOriginal={day.items}/><ScenarioComparison review={manualSkip.review} city={plan.destination} kind={kind} currency={plan.currency} savedOriginal={day.items}/></>}
   <div className="ww-what-if-actions"><ActionButton variant={result?.status==='ready'&&!result.block?'secondary':'primary'} onClick={()=>apply(manualSkip.review,true)}>Remove stop only</ActionButton>
   {!loading&&kind==='skip'&&(!result||result.status==='unavailable'||result.block)&&<ActionButton onClick={()=>{const id=manualSkip.review.original.find(i=>!manualSkip.review.suggested.some(s=>s.id===i.id))?.id;if(id)void compare({type:'skip',id});}}>Optimize remaining route</ActionButton>}
   {!result&&<><ActionButton onClick={onKeep}>Keep original</ActionButton><ActionButton onClick={clear}>Change settings</ActionButton></>}</div>
  </section>}
  {!manualSkip&&missingTimes&&<details open={repairExpanded} className="ww-walk-detail ww-what-if-preferences"><summary onClick={event=>{event.preventDefault();setRepairOpen(!repairExpanded);}}>Review missing visit times</summary>{missingTimes}</details>}
  {offerManual&&<details className="ww-walk-detail"><summary>Set a flexible stop aside instead</summary>
   <p className="ww-small">Choose a stop yourself. Other visits keep their saved times. We won’t claim a shorter route, an estimated saving or a verified scenario result.</p>
   <ChoiceList label="Choose a flexible stop to set aside">{manualChoices.map(stop=><ActionButton key={stop.id} data-scroll-item onClick={()=>chooseManualSkip(stop.id)}>Set aside: {stop.title}</ActionButton>)}</ChoiceList>
  </details>}

 </div>;
}
