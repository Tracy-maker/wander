import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {whatIfActualBudget} from '../../utils/whatIfBudget';
import {money} from '../../utils/tripPlan.mjs';
import {confirmDeferredMove,suggestDeferredMove,type DeferredMove} from '../../utils/whatIfDeferredReplan';
import {deferredStamp,hideDeferredStop,restoreDeferredSnapshot,type DeferredStop} from '../../utils/whatIfDeferred';
import {isUnpinnedMealSlot,mealDetourNote} from '../../utils/whatIfMealWindows';
import {LaterStops,pipSuggestion} from './WhatIfRecommendation';
import {whatIfWeather,type WhatIfWeather} from '../../utils/whatIfWeather';
import ScrollablePanel from './ScrollablePanel';
import WhatIfTimeHelp from './WhatIfTimeHelp';
import GeoapifyAttribution from './GeoapifyAttribution';
import {suggestTimes,timeIssues,withDraftTimes,provisionalVisitTimes,type TimeEdits} from '../../utils/whatIfTimeDraft';
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ActionButton} from '../design/ActionButton';
import {FiArrowLeft,FiCloudLightning,FiMapPin,FiMoon,FiClock,FiTag,FiXCircle} from 'react-icons/fi';
import {coordinate} from '../../utils/mapData.mjs';
import {favoriteTripCity} from '../../utils/itineraryFavorites';
import {inspectTripCopy,tripDate,updateItinerary} from '../../utils/pipItinerary.mjs';
import type {EditableActivity,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {STORAGE} from '../../utils/tripPlan.mjs';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {whatIfDay,protectedWhatIfDay} from '../../utils/whatIfDay';
import {staySimulation,stayIncomplete,type StaySimulation} from '../../utils/whatIfStayEvidence';
import type {StayDayAnchors,StayDayChoice} from '../../utils/stayRouting';
import type {StayDraft} from '../../utils/stayDraft';
import {stopChangeProtection} from '../../utils/whatIfStops';
import {reviewScenario,confirmScenario,undoScenario} from '../../utils/whatIfReview';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {inTripForecastWindow} from '../../utils/tripWeather';
import {simulateWalkLess,confirmWalkLess,undoWalkLess,flexibleWalkingStops} from '../../utils/walkLessSimulation';
import type {WalkLessResult} from '../../utils/walkLessSimulation';
import {backupLimitText,cachedWalkingDay} from '../../utils/walkingNetworkEvidence';
import {WalkCard,WalkComparison} from './WhatIfComparison';
import {km,min,usesGeoapify} from '../../utils/whatIfPresentation';
import {ChoiceList,ScenarioStage} from './WhatIfScenarioStage';
import {freshContext,comparisonLookup,readForReview,type Undo,type StaySelection} from '../../utils/whatIfContext';
import WhatIfParallelJourney from './WhatIfParallelJourney';
import {scenarioGuidance,WhatHappensNext} from './WhatIfGuidance';

const scenarios=[
 ['rain','Bad weather',FiCloudLightning],['sleep','Sleep more',FiMoon],['walk','Walk less',FiMapPin],
 ['spend','Spend less',FiTag],['time','Less time',FiClock],['skip','Skip a stop',FiXCircle],
] as const;
type ScenarioId=(typeof scenarios)[number][0];
type WalkReview=Extract<WalkLessResult,{status:'ready'}>;
const walkUnavailable={
 'protected-day':protectedWhatIfDay,
 'non-walking':'Your saved trip is not a walking itinerary. No driving distance was counted as walking.',
 'missing-pins':'A stop has no confirmed map pin, or two stops share one.',
 'uncertain-times':'Some visit times are missing or overlap. Review the schedule details here.',
 'select-stops':'Walk less needs at least four stops and two flexible activities it can swap without moving a fixed stop.',
 accommodation:stayIncomplete,
 coverage:'The walking service could not verify all paths for a comparison. No walking distance or savings were estimated.',
};
const dateLabel=new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});

function DeferredDateChoice({dates,disabled,onCheck}:{dates:string[];disabled:boolean;onCheck:(date:string)=>void}){
 const [chosen,setChosen]=useState('');
 const date=dates.includes(chosen)?chosen:dates[0];
 return <details className="ww-walk-detail"><summary>Choose a date</summary>
  <label className="ww-what-if-day">New visit date<select value={date} onChange={e=>setChosen(e.target.value)}>
   {dates.map(date=><option key={date} value={date}>{date}</option>)}
  </select></label>
  <ActionButton disabled={disabled} onClick={()=>onCheck(date)}>Check selected date</ActionButton>
 </details>;
}

export default function ItineraryWhatIf({plan,dayId,onDayChange,sample,visible,renderPin,stayAnchors,stayChoice,stayEstimates,readCurrentStaySimulation}:{stayAnchors?:StayDayAnchors;stayChoice?:StayDayChoice;stayEstimates?:readonly StayDraft[];readCurrentStaySimulation?:(date?:string)=>StaySimulation|undefined;plan:SavedItinerary;dayId:string;onDayChange:(index:number)=>void;sample:boolean;visible:boolean;renderPin?:(stop:EditableActivity,save:(pin:NonNullable<EditableActivity['place']>)=>void,cancel:()=>void)=>ReactNode}){
 const localStorage=workspaceLocalStorage();
 const dayIndex=Math.max(0,plan.days.findIndex(day=>day.id===dayId));
 const day=plan.days[dayIndex],date=tripDate(plan.startDate,dayIndex);
 const stay=staySimulation(date,stayAnchors,stayEstimates,stayChoice)??readCurrentStaySimulation?.();
 const accommodationStamp=JSON.stringify(stay??null);
 const staySelection:StaySelection={stay,readCurrentStaySimulation:readCurrentStaySimulation?()=>readCurrentStaySimulation(date):undefined};
 const forStayDate=(checkDate:string):StaySelection=>({stay:readCurrentStaySimulation?.(checkDate),readCurrentStaySimulation:readCurrentStaySimulation?()=>readCurrentStaySimulation(checkDate):undefined});
 const [autoScenarioPreview,setAutoScenarioPreview]=useState(true);
 const [parallel,setParallel]=useState(false);
 const parallelButton=useRef<HTMLButtonElement>(null);
 const [scenario,setScenario]=useState<ScenarioId|null>(null);
 const [walkDailyLimit,setWalkDailyLimit]=useState(false);
 const [walkGoalMode,setWalkGoalMode]=useState(false);
 const {search}=useLocation();
 const directWeather=new URLSearchParams(search).get('scenario')==='bad-weather';
 const pipScenario=new URLSearchParams(search).get('pipScenario');
 useEffect(()=>{if(!visible||sample||!pipScenario)return;setAutoScenarioPreview(false);if(pipScenario==='parallel'){setScenario(null);setParallel(true);}else{setParallel(false);setScenario(scenarios.find(([id])=>id===pipScenario)?.[0]??null);}},[visible,sample,pipScenario]);
 useEffect(()=>{if(visible&&!sample&&directWeather)setScenario('rain');},[visible,sample,directWeather]);
 const [draft,setDraft]=useState<TimeEdits>({}),[help,setHelp]=useState(false),[pinId,setPinId]=useState<string|null>(null);
 const helpRef=useRef<HTMLDivElement>(null);
 const showHelp=()=>{setHelp(true);window.requestAnimationFrame(()=>helpRef.current?.focus());};
 const workspaceHeading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(visible)workspaceHeading.current?.focus({preventScroll:true});},[]);
 const scenarioTitle=useRef<HTMLHeadingElement>(null),returnFocus=useRef<ScenarioId|null>(null);
 const ActiveIcon=scenarios.find(([id])=>id===scenario)?.[2];
 const choices=useRef<Partial<Record<ScenarioId,HTMLButtonElement|null>>>({});
 const choose=(next:ScenarioId,autoPreview=true)=>{if(scenario===next&&!parallel)return;returnFocus.current=next;setWalkGoalMode(false);setScenario(next);setAutoScenarioPreview(autoPreview);setHelp(false);setPinId(null);if(next==='walk'&&autoPreview)preview();else clear();};
 useEffect(()=>{
  if(scenario)scenarioTitle.current?.focus();
  else if(returnFocus.current)choices.current[returnFocus.current]?.focus();
 },[scenario]);
 const [locked,setLocked]=useState<string[]>([]);
 const [comparison,setComparison]=useState<{result:WalkLessResult;items:EditableActivity[];fixed:string[];source:{raw:string|null;ledger:string|null};estimated?:boolean}|null>(null),[walking,setWalking]=useState(false);
 const walkResult=comparison?.result;
 const [move,setMove]=useState<{review:DeferredMove;weatherOk?:(date:string,from:number,until:number)=>boolean;sourceDate:string;sourceStay?:StaySimulation;stay?:StaySimulation;raw:string|null;ledger:string|null}|null>(null);
 const [moveWarning,setMoveWarning]=useState<WhatIfWeather|null>(null);
 const [moving,setMoving]=useState(false), moveRequest=useRef<AbortController|null>(null);
 const moveScope=useRef<{dayId:string;date:string;accommodationStamp:string;targetDate:string;sourceDate:string;stays:string}|null>(null);
 const [moveUndo,setMoveUndo]=useState<{before:SavedItinerary;after:string|null;move:DeferredMove;sourceDate:string;sourceStay?:StaySimulation;stay?:StaySimulation;ledger:string|null}|null>(null);
 useLayoutEffect(()=>{
  // This workspace is retained across tabs; keep a completed offer, but
  // do not let old deferred work publish under a different scope.
  const request=moveRequest.current,scope=moveScope.current;
  if(!request||!scope)return;
  if(visible&&scope.dayId===dayId&&scope.date===date&&scope.accommodationStamp===accommodationStamp&&scope.stays===JSON.stringify([
   readCurrentStaySimulation?.(scope.targetDate),readCurrentStaySimulation?.(scope.sourceDate),
  ]))return;
  moveRequest.current=null;moveScope.current=null;request.abort();setMoving(false);setMoveWarning(null);
 },[dayId,date,visible,accommodationStamp,readCurrentStaySimulation]);
 useEffect(()=>()=>{const request=moveRequest.current;moveRequest.current=null;request?.abort();},[]);
 const [showHow,setShowHow]=useState(false);
 const [undo,setUndo]=useState<Undo|null>(null),[status,setStatus]=useState(''),[error,setError]=useState('');
 const pendingWalk=useRef<AbortController|null>(null);
 const resultRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(walkResult)resultRef.current?.focus({preventScroll:true});},[walkResult]);
 useEffect(()=>()=>pendingWalk.current?.abort(),[]);
 function clear(){
  pendingWalk.current?.abort();pendingWalk.current=null;
  setWalking(false);setComparison(null);setWalkDailyLimit(false);setError('');setStatus('');
 }
 useEffect(()=>{
  pendingWalk.current?.abort();pendingWalk.current=null;
  setWalking(false);setComparison(null);setWalkDailyLimit(false);setError('');setStatus('');setDraft({});setHelp(false);setPinId(null);
 },[dayId,visible,accommodationStamp]);
 const current=(()=>{
  try{return visible&&!sample?freshContext(plan,{dayId:day.id,movableIds:[],...staySelection},localStorage):null;}
  catch{return null;}
 })();
 const budget=current?whatIfActualBudget(plan,current.expenses,current.context.localToday):null;
 const flexible=current?flexibleWalkingStops(day.items,current.life,current.context.lockedIds):[];
 const selection={dayId:day.id,userLocks:locked,...staySelection,movableIds:flexible.filter(item=>!locked.includes(item.id)).map(item=>item.id)};
 const fixed=day.items.filter(item=>!selection.movableIds.includes(item.id)).map(item=>item.id);
 const points=day.items.map(item=>coordinate(item.place?.latitude,item.place?.longitude));
 const cached=visible&&!stay?.start&&!stay?.return&&!stay?.uncertain&&points.every(Boolean)?cachedWalkingDay(points.map(point=>[point!.lat,point!.lng]),date):null;
 const canEditPins=current&&whatIfDay(plan,current.life,current.context);
 const helpVisible=help||timeIssues(day.items).length>0;
 const pinIssues=day.items.filter((item,index)=>!isUnpinnedMealSlot(item)&&(!points[index]||points.some((p,j)=>index!==j&&p?.lat===points[index]?.lat&&p?.lng===points[index]?.lng)));
 const editablePins=pinIssues.filter(stop=>current&&!current.context.lockedIds.includes(stop.id)&&!isUnpinnedMealSlot(stop));
 const pinStop=editablePins.find(stop=>stop.id===pinId);
 function savePin(stop:EditableActivity,pin:NonNullable<EditableActivity['place']>){
  try{
   if(!coordinate(pin.latitude,pin.longitude))throw Error('This map location could not be confirmed.');
   updateItinerary(localStorage,plan.id,latest=>{
    const {context,life}=freshContext(latest,selection,localStorage);
    const row=whatIfDay(latest,life,context)?.day;
    const saved=row?.items.find(item=>item.id===stop.id);
    if(!row||JSON.stringify(saved)!==JSON.stringify(stop)||context.lockedIds.includes(stop.id))
     throw Error('This stop changed or is protected. No map location was saved.');
    if(row.items.some(item=>item.id!==stop.id&&item.place?.latitude===pin.latitude&&item.place?.longitude===pin.longitude))
     throw Error('Another stop uses this map pin. Choose the correct location.');
    return {days:latest.days.map(d=>d===row?{...d,items:d.items.map(item=>item.id===stop.id?
     {...item,place:pin,optionalUnpaidEstimateCurrency:item.place?.id===pin.id?item.optionalUnpaidEstimateCurrency:undefined}:item)}:d)};
   });
   clear();setPinId(null);setDraft({});setStatus('Map location confirmed. Try the comparison again.');
  }catch(e){setError(e instanceof Error?e.message:'No map location was saved.');}
 }
 function preview(){
  if(sample||walking||pendingWalk.current)return;
  clear();
  try{
   const {raw,latest,life,context,ledger}=readForReview(plan,selection,localStorage);
   const controller=new AbortController();
   pendingWalk.current=controller;setWalking(true);
   const timer=window.setTimeout(()=>controller.abort(),65_000);
   const check=comparisonLookup(()=>setWalkDailyLimit(true));
   void (async()=>{
    let inferred:TimeEdits={};
    if(day.items.filter(item=>!isUnpinnedMealSlot(item)).length>=4&&timeIssues(day.items).length&&!Object.keys(draft).length){
     try{inferred=(await suggestTimes(latest,life,context,540,{},check,controller.signal)).edits;}catch(e){if(controller.signal.aborted)throw e;}
    }
    inferred=provisionalVisitTimes(latest,life,context,inferred);
    const working=withDraftTimes(latest,day.id,{...inferred,...draft});
    const result=await simulateWalkLess(working,life,context,check,controller.signal);
    return {result,items:working.days.find(candidate=>candidate.id===selection.dayId)?.items??[],fixed,source:{raw,ledger},estimated:Object.keys(inferred).length>0};
   })().then(review=>{if(pendingWalk.current===controller&&!controller.signal.aborted)setComparison(review);})
    .catch(()=>{if(pendingWalk.current===controller&&!controller.signal.aborted)setError('Walking routes could not be compared. No changes were saved.');})
    .finally(()=>{
     window.clearTimeout(timer);
     if(pendingWalk.current===controller){
      setWalking(false);pendingWalk.current=null;
      if(controller.signal.aborted)setError('The walking comparison timed out. No changes were saved.');
     }
    });
  }catch(e){setError(e instanceof Error?e.message:'This day could not be checked.');}
 }
 function apply(review:WalkReview){
  if(sample||!comparison?.source||comparison.estimated||review.accommodationIncomplete||Object.keys(draft).length)return;
  try{
   let rollback:Undo|undefined;
   const {raw,ledger}=readForReview(plan,selection,localStorage);
   if(raw!==comparison.source.raw||ledger!==comparison.source.ledger)throw Error('The trip changed. Compare again before applying.');
   updateItinerary(localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,selection,localStorage);
    const change=confirmWalkLess(latest,life,context,review,true);
    if(!change)throw Error('This comparison expired or the trip changed. Compare again before applying.');
    rollback={kind:'walk',token:change.undo,selection:context,ledger:localStorage.getItem(STORAGE)};return {days:change.days};
   });
   if(rollback)setUndo(rollback);
   clear();setStatus('My Itinerary is updated. Your fixed activities and payments stayed the same.');scenarioTitle.current?.focus();
  }catch(e){setError(e instanceof Error?e.message:'No changes were saved.');}
 }
 function restore(){
  if(sample||!undo||undo.selection.dayId!==day.id)return;
  try{
   inspectTripCopy(localStorage,plan.id);
   updateItinerary(localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,{...undo.selection,...staySelection,userLocks:locked},localStorage);
    if(undo.ledger!==localStorage.getItem(STORAGE))throw Error('Spending records changed. No changes were undone.');
    const snapshot=undo.kind==='scenario'?undo.deferred:undefined;
    if(snapshot&&deferredStamp(latest)!==snapshot.after)throw Error('Places for later changed. No changes were undone.');
    const baseline=snapshot?restoreDeferredSnapshot(latest,snapshot.before):latest;
    const change=undo.kind==='walk'?undoWalkLess(latest,life,context,undo.token,true):undoScenario(baseline,life,context,undo.token);
    if(!change)throw Error('The trip changed after this comparison. No changes were undone.');
    return {days:change.days,...(snapshot?{whatIfDeferred:snapshot.before??[]}: {})};

   });
   setUndo(null);clear();setStatus(undo.kind==='walk'?'Original stop order restored.':'Original plan restored.');
  }catch(e){setError(e instanceof Error?e.message:'The original stop order could not be restored.');}
 }
 async function findLater(entry:DeferredStop,targetDate:string,afternoon=false){
  if(!visible||moving||moveRequest.current||!current)return;
  setMove(null);setMoveWarning(null);setError('');setStatus('');
  const controller=new AbortController();
  moveRequest.current=controller;setMoving(true);
  const timer=window.setTimeout(()=>controller.abort(),45_000);
  try{
   const target=plan.days.find((_,i)=>tripDate(plan.startDate,i)===targetDate);
   if(!target)throw Error('No matching day in this trip. The place is saved for later.');
   const targetStay=forStayDate(targetDate),sourceStay=readCurrentStaySimulation?.(entry.originalDate);
   moveScope.current={dayId,date,accommodationStamp,targetDate,sourceDate:entry.originalDate,stays:JSON.stringify([targetStay.stay,sourceStay])};
   if(targetStay.stay?.uncertain)throw Error('Confirm this date’s hotel location or choice in My Itinerary. Other dates can still be checked.');
   const s=readForReview(plan,{dayId:target.id,movableIds:[],userLocks:locked,...targetStay},localStorage);
   if(targetDate<s.context.localToday||!whatIfDay(s.latest,s.life,s.context))throw Error('Choose today or another future, unreviewed trip date.');
   const city=favoriteTripCity(s.latest);
   if(!city)throw Error('Confirm the destination before checking a new visit time.');
   let weatherOk:((date:string,from:number,until:number)=>boolean)|undefined;
   if(inTripForecastWindow(city,targetDate,targetDate)){
    try{
     const raw=await fetchWeather({lat:city.lat,lng:city.lng},AbortSignal.any([controller.signal,AbortSignal.timeout(5000)]),{hourly:true});
     controller.signal.throwIfAborted();
     if(moveRequest.current!==controller)return;
     const received=Date.now();
     const evidence=whatIfWeather(city,targetDate,raw,new Date());
     if(evidence.risk>=2)setMoveWarning(evidence);
     if(evidence.risk===3)throw Error('Pause affected travel and check local official warnings.');
     if(evidence.source==='forecast'&&(entry.kind==='rain'||evidence.risk>=2))weatherOk=(date,from,until)=>
      date===targetDate&&Date.now()-received<20*60_000&&
      (evidence.risk<2||evidence.windows.length>0)&&
      evidence.windows.every(window=>window.start>=until||window.end<=from)&&
      Array.from({length:Math.ceil(until/60)-Math.floor(from/60)},(_,i)=>Math.floor(from/60)+i)
      .every(hour=>raw.hours?.some(row=>row.time===date+'T'+String(hour).padStart(2,'0')+':00'&&
       (typeof row.code==='number'||typeof row.rain==='number'||typeof row.gust==='number')));
    }catch(e){if(controller.signal.aborted||(e instanceof Error&&e.message.startsWith('Pause')))throw e;}
   }
   const review=await suggestDeferredMove(s.latest,s.life,s.context,entry.stop.id,{city,expenses:s.expenses,sourceStay,notBefore:afternoon?12*60:undefined,isWeatherSuitable:weatherOk},comparisonLookup(),controller.signal);
   if(!review)throw Error('I couldn’t verify a time, opening hours and a walking route together. Try another date; the place is saved for later.');
   controller.signal.throwIfAborted();if(moveRequest.current!==controller)return;
   setMove({review,weatherOk,sourceDate:entry.originalDate,sourceStay,stay:targetStay.stay,raw:s.raw,ledger:s.ledger});
  }catch(e){if(moveRequest.current===controller)setStatus(controller.signal.aborted?'The check timed out. The place is saved for later.':e instanceof Error?e.message:'No verified time found. The place is saved for later.');}
  finally{window.clearTimeout(timer);if(moveRequest.current===controller){moveRequest.current=null;moveScope.current=null;setMoving(false);}}
 }
 function saveMove(){
  if(!move)return;
  try{
   const targetDate=move.review.date;
   const selection={dayId:move.review.dayId,movableIds:[],userLocks:locked,stay:move.stay,readCurrentStaySimulation:readCurrentStaySimulation?()=>readCurrentStaySimulation(targetDate):undefined};
   const s=readForReview(plan,selection,localStorage);
   if(s.raw!==move.raw||s.ledger!==move.ledger)throw Error('The trip changed. Check the time again.');
   updateItinerary(localStorage,plan.id,latest=>{
    const {life,context,expenses}=freshContext(latest,selection,localStorage);
    const next=confirmDeferredMove(latest,life,context,expenses,move.review,true,move.weatherOk,readCurrentStaySimulation?.(move.sourceDate));
    if(!next)throw Error('That time is no longer confirmed. Check it again.');
    return next;
   });
   setMoveUndo({before:s.latest,after:inspectTripCopy(localStorage,plan.id),move:move.review,sourceDate:move.sourceDate,sourceStay:move.sourceStay,stay:move.stay,ledger:s.ledger});
   setMove(null);setStatus('Visit added to the checked date.');
  }catch(e){setError(e instanceof Error?e.message:'The place could not be moved.');}
 }
 function undoMove(){
  if(!moveUndo)return;
  try{
   if(inspectTripCopy(localStorage,plan.id)!==moveUndo.after||localStorage.getItem(STORAGE)!==moveUndo.ledger)throw Error('The trip changed. Nothing was undone.');
   if(JSON.stringify(readCurrentStaySimulation?.(moveUndo.sourceDate)??null)!==JSON.stringify(moveUndo.sourceStay??null))throw Error('Accommodation changed. Nothing was undone.');
   updateItinerary(localStorage,plan.id,latest=>{
    const {life,context,expenses}=freshContext(latest,{dayId:moveUndo.move.dayId,movableIds:[],userLocks:locked,stay:moveUndo.stay,readCurrentStaySimulation:readCurrentStaySimulation?()=>readCurrentStaySimulation(moveUndo.move.date):undefined},localStorage);
    const day=whatIfDay(latest,life,context);
    const stop=day?.day.items.find(stop=>stop.id===moveUndo.move.stopId);
    if(!stop||stopChangeProtection(stop,life,context,latest,day!.date,expenses))throw Error('The visit is now protected. Nothing was undone.');
    return {days:moveUndo.before.days,whatIfDeferred:moveUndo.before.whatIfDeferred??[]};
   });
   setMoveUndo(null);setStatus('Visit returned to places for later.');
  }catch(e){setError(e instanceof Error?e.message:'The move could not be undone.');}
 }
 function hideLater(id:string){
  try{
   updateItinerary(localStorage,plan.id,latest=>{
    const next=hideDeferredStop(latest,id,deferredStamp(plan));
    if(!next)throw Error('Places for later changed. Reload before trying again.');
    return {whatIfDeferred:next};
   });
   setStatus('Place moved to skipped. It is still in this trip.');
  }catch(e){setError(e instanceof Error?e.message:'Could not update your places for later.');}
 }
 const later=plan.whatIfDeferred?.filter(item=>!item.hidden)??[];
 const hidden=plan.whatIfDeferred?.filter(item=>item.hidden)??[];
 function restoreLater(id:string){
  try{
   updateItinerary(localStorage,plan.id,latest=>{
    if(deferredStamp(latest)!==deferredStamp(plan))throw Error('Places for later changed. Reload before trying again.');
    return {whatIfDeferred:latest.whatIfDeferred?.map(entry=>entry.stop.id===id?{stop:entry.stop,originalDate:entry.originalDate,kind:entry.kind}:entry)??[]};
   });
  }catch(e){setError(e instanceof Error?e.message:'Could not restore the place.');}
 }
 return <section id="trip-workspace-what-if" hidden={!visible} className="ww-panel ww-workspace-card ww-workspace-what-if ww-what-if" aria-labelledby="trip-workspace-what-if-heading">
  <header className="ww-what-if-head">
   <div><h2 ref={workspaceHeading} id="trip-workspace-what-if-heading" data-workspace-heading={visible?true:undefined} tabIndex={-1}>What If?</h2>
    <p className="ww-card-title">Plans change. Your trip can too.</p>
    <p className="ww-small">{plan.destination} · <time dateTime={date}>{dateLabel.format(new Date(date+'T12:00:00Z'))}</time></p>
   </div><ActionButton variant="text" className="ww-what-if-how" aria-expanded={showHow} aria-controls="ww-what-if-how-steps" onClick={()=>setShowHow(v=>!v)}>How it works</ActionButton>
  </header>
  {showHow&&<section id="ww-what-if-how-steps" className="ww-walk-card" aria-label="How it works"><ol className="ww-what-if-actions"><li>Choose a scenario</li><li>Review your new plan</li><li>Apply your changes</li></ol><p className="ww-small">Keep your original if you prefer. Undo is available after applying. <Link to="/help?tool=what-if">See examples in the User Guide</Link>.</p></section>}
  {sample&&<p className="ww-what-if-note">This sample is read-only. Open one of your trips to try a comparison.</p>}
  {!sample&&stay?.uncertain&&<p className="ww-small" role="status">You can compare your ideas. Confirm the hotel's location or selected endpoint in My Itinerary before saving a change that needs hotel-route evidence.</p>}
  {!sample&&!stay?.uncertain&&(stay?.start||stay?.return)&&<p className="ww-small">{[stay.start&&'Depart from '+stay.start.name,stay.return&&'Return to '+stay.return.name].filter(Boolean).join(' · ')}. Hotel reservations and payments are unchanged.</p>}
  {!scenario&&!sample&&!parallel&&budget&&budget.comparable>0&&budget.remainingMinor<0&&whatIfDay(plan,current!.life,current!.context)&&<aside className="ww-what-if-note">
   <strong>{pipSuggestion}</strong>
   <p>Your recorded {budget.currency} spending is already {money(-budget.remainingMinor,budget.currency)} over the trip budget. We can look for optional, unpaid costs to avoid next; past payments stay unchanged.</p>
   {budget.otherCurrencies>0&&<p className="ww-small">Other recorded currencies are not included without a verified conversion.</p>}
   <ActionButton onClick={()=>choose('spend',false)}>Look for savings</ActionButton>
  </aside>}
  {!scenario&&!sample&&!parallel&&<section className="ww-what-if-stage ww-what-if-picker" aria-label="Choose a scenario">
   <h3>What would you like to change today?</h3>
   {plan.days.length>1&&<label className="ww-what-if-day">Day to compare
    <select value={dayIndex} onChange={e=>{clear();onDayChange(Number(e.target.value));}}>
     {plan.days.map((d,i)=><option key={d.id} value={i}>Day {i+1} · {tripDate(plan.startDate,i)}</option>)}
    </select>
   </label>}
   <p className="ww-small">Choose a scenario to compare. Your original stays unchanged until you apply a checked plan.</p>
   <div className="ww-what-if-scenarios">
    {scenarios.map(([value,title,Icon])=><button ref={node=>{choices.current[value]=node;}} key={value} type="button" aria-label={title} aria-describedby={"ww-what-if-desc-"+value} aria-pressed={scenario===value} onClick={()=>choose(value)} className="ww-what-if-choice">
     <Icon aria-hidden="true"/><strong>{title}</strong><small id={"ww-what-if-desc-"+value}>{scenarioGuidance[value].short}</small>
    </button>)}
   </div>
  </section>}
  {!scenario&&!sample&&!parallel&&<ActionButton ref={parallelButton} onClick={()=>setParallel(true)}>Compare parallel journeys</ActionButton>}
  {parallel&&!sample&&visible&&<WhatIfParallelJourney key={day.id+':'+accommodationStamp} plan={plan} day={day} date={date} dayIndex={dayIndex} onDayChange={onDayChange} staySelection={staySelection} stayEstimates={stayEstimates} userLocks={locked}
   onBack={()=>{setParallel(false);requestAnimationFrame(()=>parallelButton.current?.focus());}}
   onOpenScenario={next=>{setParallel(false);choose(next,false);}}/>}
  {scenario&&!sample&&<div className="ww-what-if-stage">
   <div className="ww-what-if-steps">
    <ActionButton onClick={()=>{clear();setHelp(false);setPinId(null);setScenario(null);}}><FiArrowLeft aria-hidden="true"/> Back to scenarios</ActionButton>
    <h3 ref={scenarioTitle} tabIndex={-1}>{ActiveIcon&&<ActiveIcon aria-hidden="true"/>}{scenarios.find(([id])=>id===scenario)?.[1]}</h3>
   </div>
   <p className="ww-small">{scenarioGuidance[scenario].purpose}</p>
   {!walkResult&&plan.days.length>1&&<label className="ww-what-if-day">Day to compare
    <select value={dayIndex} onChange={e=>{clear();onDayChange(Number(e.target.value));}}>
     {plan.days.map((d,i)=><option key={d.id} value={i}>Day {i+1} · {tripDate(plan.startDate,i)}</option>)}
    </select>
   </label>}
  </div>}
  {scenario&&!sample&&(helpVisible||editablePins.length>0)&&<details open={help||undefined} className="ww-walk-detail ww-what-if-diagnostics"><summary>{helpVisible?editablePins.length>0?'Edit visit times and map pins':'Edit visit times':'Edit missing map pins'}</summary>
  {helpVisible&&<div ref={helpRef} tabIndex={-1}>
   <WhatIfTimeHelp key={day.id} items={day.items} locked={current?.context.lockedIds??day.items.map(item=>item.id)} edits={draft}
    savedStart={dayTimeSlot(day.items[0]?.time??'')?.from??(plan.arrival?.date===date&&plan.arrival.planThatDay?dayTimeSlot(plan.arrival.time??'')?.until:undefined)}
    showAll={help} canSave={!!current}
    estimate={async(start,manual,signal)=>{const s=readForReview(plan,{dayId:day.id,movableIds:[],userLocks:locked,...staySelection},localStorage);const result=await suggestTimes(s.latest,s.life,s.context,start,manual,comparisonLookup(),signal);return {...result,edits:provisionalVisitTimes(s.latest,s.life,s.context,result.edits,start)};}}
    onPreview={edits=>{clear();setDraft(edits);}}
    onSave={async(edits,signal)=>{
     const selection={dayId:day.id,userLocks:locked,...staySelection,movableIds:day.items.filter(item=>!current?.context.lockedIds.includes(item.id)).map(item=>item.id)};
     const s=readForReview(plan,selection,localStorage);
     if(JSON.stringify(s.latest.days.find(d=>d.id===day.id))!==JSON.stringify(day))throw Error('This day changed. Reopen it before saving reviewed times.');
     const items=withDraftTimes(s.latest,day.id,edits).days.find(d=>d.id===day.id)!.items;
     const review=await reviewScenario(s.latest,s.life,s.context,{status:'ready',items,summary:'Save reviewed visit times'},comparisonLookup(),signal);
     if(review.status!=='ready'||review.block)throw Error(review.status==='unavailable'?review.reason:review.block!);
     signal.throwIfAborted();
     let rollback:Undo|undefined;
     updateItinerary(localStorage,plan.id,latest=>{
      const {life,context,ledger}=freshContext(latest,selection,localStorage);
      if(ledger!==s.ledger)throw Error('Spending records changed. Review the times again.');
      const change=confirmScenario(latest,life,context,review,true,true);
      if(!change)throw Error('The trip changed. Review the times again.');
      rollback={kind:'scenario',token:change.token,selection:context,ledger};
      return {days:change.days};
     });
     clear();setDraft({});setHelp(false);if(rollback)setUndo(rollback);
     setStatus('Reviewed times saved. You can now compare this day.');
    }}/>
  </div>}
  {scenario&&!sample&&canEditPins&&current&&renderPin&&editablePins.length>0&&<div className="ww-what-if-stage">
   <ChoiceList label="Stops that need a map pin">{editablePins.map(stop=>
    <ActionButton key={stop.id} data-scroll-item aria-expanded={pinId===stop.id} onClick={()=>setPinId(pinId===stop.id?null:stop.id)}>Check map pin: {stop.title}</ActionButton>)}</ChoiceList>
   {pinStop&&!current.context.lockedIds.includes(pinStop.id)&&renderPin(pinStop,pin=>savePin(pinStop,pin),()=>setPinId(null))}
  </div>}
  </details>}
  {scenario==='walk'&&!walkGoalMode&&!walkResult&&<div className="ww-walk-setup">
    <p>Bookings and the first and last stops stay fixed.</p>
    {cached&&<><p className="ww-small">Last checked walk: {km(cached.metres)} · {min(cached.seconds)}</p>{'geoapify' in cached&&<GeoapifyAttribution/>}</>}
   {!!flexible.length&&<details className="ww-walk-detail"><summary>Keep other stops fixed <span className="ww-small">(optional)</span></summary>
    <ScrollablePanel label="Stops you can keep fixed" initialItems={4} mobileOnly><div className="ww-what-if-stops">{flexible.map(item=><label data-scroll-item key={item.id}>
     <input type="checkbox" checked={locked.includes(item.id)} onChange={()=>{setLocked(old=>old.includes(item.id)?old.filter(id=>id!==item.id):[...old,item.id]);clear();}}/>
     <span>{item.title} <small>{item.time}</small></span>
    </label>)}</div></ScrollablePanel>
   </details>}
   <WhatHappensNext kind="walk"/>
   <div className="ww-what-if-actions">
    {!walking&&<ActionButton variant="primary" disabled={sample} onClick={preview}>Compare this day</ActionButton>}
    {walking&&<ActionButton onClick={()=>{clear();setStatus('Comparison cancelled. Your plan is unchanged.');}}>Cancel comparison</ActionButton>}
   </div>
  </div>}
  {scenario==='walk'&&!walkGoalMode&&helpVisible&&<div className="ww-what-if-note"><p>Some visits need times. You can estimate visit lengths or set aside flexible untimed visits before comparing shorter walks.</p><ActionButton onClick={()=>{clear();setWalkGoalMode(true);}}>Resolve missing times and compare</ActionButton></div>}
  {scenario==='walk'&&!walkGoalMode&&<div className="ww-what-if-actions"><ActionButton onClick={()=>{clear();setWalkGoalMode(true);}}>Set a walking reduction goal</ActionButton></div>}
  {walkDailyLimit&&<p className="ww-what-if-note" role="status">{backupLimitText}</p>}
  {walking&&<p role="status">Checking walking routes…</p>}
  {visible&&!walkGoalMode&&walkResult&&<div className="ww-what-if-comparison" ref={resultRef} tabIndex={-1} role="region" aria-label="Walking comparison">
   <header className="ww-what-if-head"><h4>{pipSuggestion}</h4><span className="ww-card-title" data-state={walkResult.status==='ready'&&!comparison?.estimated&&!Object.keys(draft).length&&!walkResult.accommodationIncomplete?'Ready':walkResult.status==='unchanged'&&walkResult.reason!=='original-time-conflict'?'No suitable alternative':'Needs review'}>{walkResult.status==='ready'&&!comparison?.estimated&&!Object.keys(draft).length&&!walkResult.accommodationIncomplete?'Ready':walkResult.status==='unchanged'&&walkResult.reason!=='original-time-conflict'?'No suitable alternative':'Needs review'}</span></header>
   {walkResult.status==='ready'&&comparison&&<WalkComparison review={walkResult} items={comparison.items} savedOriginal={day.items} city={plan.destination} currency={plan.currency} fixed={comparison.fixed}
    draftPreview={Object.keys(draft).length>0||!!comparison.estimated} stay={stay} onApply={()=>apply(walkResult)} onKeep={()=>{clear();setStatus('Original plan kept.');scenarioTitle.current?.focus();}}/>}
   {walkResult.status==='unavailable'&&<><h3>Keep the current walk for now</h3><p>{walkResult.reason==='select-stops'||walkResult.reason==='accommodation'||walkResult.reason==='non-walking'?walkUnavailable[walkResult.reason]:'I couldn’t verify a shorter walk without risking your plans.'} Your plan is unchanged.</p>
    {walkResult.reason==='missing-pins'&&<p>{pinIssues.map(item=>item.title).join(', ')}: check the map location.</p>}
    {cached&&'geoapify' in cached&&<GeoapifyAttribution/>}
    <WalkCard title="Original Plan" metric={cached?{...cached,fits:true}:null} items={day.items} currency={plan.currency} fixed={fixed}/>
    <ActionButton onClick={()=>{clear();setStatus('Original plan kept.');scenarioTitle.current?.focus();}}>Keep original</ActionButton></>}
   {walkResult.status==='unchanged'&&<>
    <h3>{walkResult.reason==='original-time-conflict'?'Allow more walking time':'Keep your original plan'}</h3>
    <p>{walkResult.reason==='original-time-conflict'?'The current schedule doesn’t leave enough walking time. Review the schedule details here.':'None of the checked orders cut walking distance while keeping the available time gaps.'}</p>
    <p className="ww-small">{walkResult.segment?<>Section only · Distances shown cover stops {walkResult.segment.from+1}–{walkResult.segment.to+1} only.</>:<>{walkResult.accommodationIncomplete?'Activity route only · Accommodation route incomplete':(walkResult.remainingOnly?'Remaining walking legs checked':'Whole day · All scheduled walking legs checked')+(walkResult.includesAccommodation?' including selected accommodation endpoints':'')}.</>}</p>
    {walkResult.skipped>0&&<p>Some alternatives couldn’t be verified and were left out.</p>}
    {usesGeoapify(walkResult.original,walkResult.alternative)&&<GeoapifyAttribution/>}
    <div className="ww-walk-metrics"><WalkCard title="Original Plan" metric={walkResult.original} items={day.items} currency={plan.currency} fixed={fixed}/></div>
    <ActionButton onClick={()=>{clear();setStatus('Original plan kept.');scenarioTitle.current?.focus();}}>Keep original</ActionButton>
   </>}
   <div className="ww-what-if-actions"><ActionButton onClick={showHelp}>Review schedule details</ActionButton>{walkResult.status==='unavailable'&&walkResult.reason==='coverage'&&<ActionButton onClick={preview}>Retry route check</ActionButton>}{!!flexible.length&&<ActionButton onClick={clear}>Change settings</ActionButton>}</div>
  </div>}
  {!sample&&visible&&scenario&&(scenario!=='walk'||walkGoalMode)&&<ScenarioStage key={plan.id+':'+scenario+':'+day.id} plan={plan} day={day} date={date} kind={scenario} userLocks={locked} draft={draft} staySelection={staySelection} openHelp={showHelp} helpVisible={helpVisible} autoPreview={autoScenarioPreview}
    onKeep={()=>{clear();setScenario(null);setStatus('Original plan kept.');}} onApplied={rollback=>{setDraft({});setUndo(rollback);setScenario(null);setStatus('My Itinerary is updated. Your fixed activities and payments stayed the same.');scenarioTitle.current?.focus();}}/>}
  {!sample&&!scenario&&!parallel&&later.length>0&&<LaterStops stops={later} actions={id=>{
   const entry=later.find(item=>item.stop.id===id)!;
   const first=entry.originalDate,next=tripDate(first,1);
   const dates=plan.days.map((_,i)=>tripDate(plan.startDate,i));
   const eligible=current?dates.filter((date,i)=>date>=first&&whatIfDay(plan,current.life,{...current.context,dayId:plan.days[i].id})): [];
   return <div className="ww-what-if-actions">
    {current&&(first>current.context.localToday||first===current.context.localToday&&(current.context.localMinute??1439)<17*60)&&eligible.includes(first)&&<ActionButton disabled={moving} onClick={()=>void findLater(entry,first,true)}>{first===current.context.localToday?'Check this afternoon':'Check afternoon'}</ActionButton>}
    {current&&eligible.includes(next)&&<ActionButton disabled={moving} onClick={()=>void findLater(entry,next)}>{next===tripDate(current.context.localToday,1)?'Check tomorrow':'Check next day'}</ActionButton>}
    {eligible.length>0&&<DeferredDateChoice dates={eligible} disabled={moving} onCheck={date=>void findLater(entry,date)}/>}
    {!eligible.length&&<span className="ww-small">No future, unreviewed date is available in this trip.</span>}<ActionButton onClick={()=>hideLater(id)}>Skip</ActionButton>
   </div>;
  }}/>}
  {moving&&<p role="status">Checking opening hours and walking time…</p>}
  {moveWarning&&<p className="ww-small" role="status">{moveWarning.label}. Check <a href={moveWarning.official.url} target="_blank" rel="noreferrer">{moveWarning.official.label}</a> before travelling.</p>}
  {move&&<section className="ww-walk-card" aria-label="Review a new visit time">
   <h4>{move.review.stopTitle}</h4>
   <p>{move.review.date} · {move.review.from}–{move.review.until} · {move.review.walkingMinutes} min on the two checked legs · free admission</p>
   {move.review.departHotel&&<p className="ww-small">Leave {move.review.departHotel} by {move.review.departAt}.</p>}
   {move.review.returnHotel&&<p className="ww-small">Return to {move.review.returnHotel} around {move.review.returnAt}.{move.review.checkInAt&&<> Check-in from {move.review.checkInAt}.</>}</p>}
   <p className="ww-small">Checked remaining walk: {move.review.beforeWalkingMinutes!==undefined?move.review.beforeWalkingMinutes+' → ':''}{move.review.dayWalkingMinutes} min. Existing stops are unchanged.</p>
   {move.review.mealDetourUnverified&&<p className="ww-small">{mealDetourNote}</p>}
   {move.review.geoapify&&<GeoapifyAttribution/>}
   <p className="ww-small">Check local conditions before going.</p>
   <a href={move.review.hoursSource} target="_blank" rel="noreferrer">Venue information</a>
   <div className="ww-what-if-actions"><ActionButton variant="primary" onClick={saveMove}>Use this time</ActionButton><ActionButton onClick={()=>{setMove(null);setMoveWarning(null);}}>Keep for later</ActionButton></div>
  </section>}
  {moveUndo&&<ActionButton onClick={undoMove}>Undo rescheduled visit</ActionButton>}
  {!sample&&!scenario&&!parallel&&hidden.length>0&&<details className="ww-walk-detail"><summary>Skipped places</summary>
   <ChoiceList label="Skipped places list">{hidden.map(row=><ActionButton data-scroll-item key={row.stop.id} onClick={()=>restoreLater(row.stop.id)}>Keep for later: {row.stop.title}</ActionButton>)}</ChoiceList>
  </details>}
  {undo?.selection.dayId===day.id&&<div className="ww-what-if-actions"><ActionButton onClick={restore}>Undo last change</ActionButton></div>}
  {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}
