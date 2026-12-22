import {confirmDeferredMove,suggestDeferredMove,type DeferredMove} from '../../utils/whatIfDeferredReplan';
import {deferredStamp,hideDeferredStop,restoreDeferredSnapshot,withDeferredStops,type DeferredStop} from '../../utils/whatIfDeferred';
import {isUnpinnedMealSlot,mealDetourNote} from '../../utils/whatIfMealWindows';
import {LaterStops,pipSuggestion,SuggestedDay,SuggestedLayout} from './WhatIfRecommendation';
import {whatIfWeather,weatherScenarios,type WeatherConditionId,type WhatIfWeather} from '../../utils/whatIfWeather';
import ScrollablePanel from './ScrollablePanel';
import WhatIfTimeHelp from './WhatIfTimeHelp';
import GeoapifyAttribution from './GeoapifyAttribution';
import {suggestTimes,timeIssues,withDraftTimes,type TimeEdits} from '../../utils/whatIfTimeDraft';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import ItineraryMapCanvas from './ItineraryMapCanvas';
import {useLocation} from 'react-router-dom';
import {ActionButton} from '../design/ActionButton';
import {FiArrowLeft,FiCloudLightning,FiMapPin,FiLock,FiMoon,FiClock,FiTag,FiXCircle} from 'react-icons/fi';
import {coordinate} from '../../utils/mapData.mjs';
import {favoriteTripCity,withLegacyEventDates} from '../../utils/itineraryFavorites';
import {destinationSavedEvents} from '../../utils/itineraryDestination';
import {inspectTripCopy,readItineraries,tripDate,updateItinerary} from '../../utils/pipItinerary.mjs';
import type {EditableActivity,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {parseStoredTrip,STORAGE} from '../../utils/tripPlan.mjs';
import {lifecycleKey,readTripLifecycleForWrite} from '../../utils/tripLifecycle.mjs';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {whatIfDay,whatIfStopStarted,protectedWhatIfDay} from '../../utils/whatIfDay';
import type {SimulationContext} from '../../utils/whatIfSimulation';
import {proposeSleep,proposeSleepAdjustment,proposeLessTimeWithStay} from '../../utils/whatIfTiming';
import {staySimulation,stayEstimateLabels,stayRouteRows,stayIncomplete,hotelClock,type StaySimulation} from '../../utils/whatIfStayEvidence';
import type {StayDayAnchors,StayDayChoice} from '../../utils/stayRouting';
import type {StayDraft} from '../../utils/stayDraft';
import {proposeSkip,stopChangeProtection} from '../../utils/whatIfStops';
import {proposeVerifiedRain,rainReplacementSources} from '../../utils/whatIfRainPlaces';
import {eligibleSpendLessStops,proposeSpendLess,savedSpendLessChoices} from '../../utils/whatIfBudget';
import {scenarioImpact,reviewScenario,confirmScenario,undoScenario,type ReadyReview,type ScenarioUndo,type ScenarioReview} from '../../utils/whatIfReview';
import {formatReferenceCurrency} from '../../utils/tripCurrency.ts';
import {fetchWeather} from '../../utils/travelWeather.ts';
import {inTripForecastWindow} from '../../utils/tripWeather';
import {decisionRainForecast,stopWeatherSetting} from '../../utils/tripDecisionEvidence';
import {destinationClock} from './TripAdjustment';
import {simulateWalkLess,confirmWalkLess,undoWalkLess,flexibleWalkingStops} from '../../utils/walkLessSimulation';
import type {WalkLessResult,WalkLookup,WalkMetric} from '../../utils/walkLessSimulation';
import {backupLimitText,cachedWalkingDay,walkNetworkLookup} from '../../utils/walkingNetworkEvidence';
import './what-if-workspace.css';

type Undo=({kind:'walk';token:NonNullable<ReturnType<typeof confirmWalkLess>>['undo']}|{kind:'scenario';token:ScenarioUndo;deferred?:{before:DeferredStop[]|undefined;after:string}})&{selection:SimulationContext;ledger:string|null};
const scenarios=[
 ['rain','Bad weather',FiCloudLightning],['sleep','Sleep more',FiMoon],['walk','Walk less',FiMapPin],
 ['spend','Spend less',FiTag],['time','Less time',FiClock],['skip','Skip a stop',FiXCircle],
] as const;
type ScenarioId=(typeof scenarios)[number][0];
type Applied=(undo:Undo)=>void;
type WalkReview=Extract<WalkLessResult,{status:'ready'}>;
const walkUnavailable={
 'protected-day':protectedWhatIfDay,
 'missing-pins':'A stop has no confirmed map pin, or two stops share one.',
 'uncertain-times':'Some visit times are missing or overlap. Review the schedule details here.',
 'select-stops':'Walk less needs at least four stops and two flexible activities it can swap without moving a fixed stop.',
 accommodation:stayIncomplete,
 coverage:'The walking service could not verify all paths for a comparison. No walking distance or savings were estimated.',
};
const usesGeoapify=(...metrics:(WalkMetric|null|undefined)[])=>metrics.some(metric=>metric?.sources.includes('geoapify'));
type StaySelection={stay?:StaySimulation;readCurrentStaySimulation?:()=>StaySimulation|undefined};
type Selection=Pick<SimulationContext,'dayId'|'movableIds'>&StaySelection&{userLocks?:readonly string[]};

function freshContext(plan:SavedItinerary,selection:Selection){
 const zone=favoriteTripCity(plan)?.zone;
 if(!zone)throw Error('Confirm the destination city in My Plan so we can use the correct local date.');
 const raw=window.localStorage.getItem(lifecycleKey(plan.id));
 const life=readTripLifecycleForWrite(plan.id);
 if(raw!==null){
  const record=JSON.parse(raw);
  if(!record||!['planning','traveling','finished'].includes(record.stage)||
   (Array.isArray(record.visits)&&record.visits.length!==life.visits.length)||
   (Array.isArray(record.reviewedDates)&&record.reviewedDates.length!==life.reviewedDates.length))
   throw Error('Saved trip progress could not be checked safely.');
 }
 const ledger=window.localStorage.getItem(STORAGE);
 const {saved,expenses}=parseStoredTrip(ledger).trip;
 const legacy=withLegacyEventDates(plan,plan.days,destinationSavedEvents(favoriteTripCity(plan),saved));
 const {date:localToday,minute:localMinute}=destinationClock(zone);
 const {readCurrentStaySimulation,...provided}=selection;
 if(readCurrentStaySimulation&&JSON.stringify(provided.stay??null)!==JSON.stringify(readCurrentStaySimulation()??null))throw Error('Accommodation settings changed. Compare this day again.');
 const context={...provided,localToday,localMinute,lockedIds:[...new Set(selection.userLocks??[])]};
 context.lockedIds=legacy.flatMap((d,index)=>d.items.filter(i=>stopChangeProtection(i,life,context,plan,tripDate(plan.startDate,index),expenses)).map(i=>i.id));
 return {life,context,expenses,ledger,saved};
}

// Share the walking gateway budget between the rain candidate search and
// review. Cache both verified and missing links for this comparison only.
function comparisonLookup(onDailyLimit?:()=>void):WalkLookup{
 const lookup=walkNetworkLookup(undefined,onDailyLimit);
 const legs=new Map<string,ReturnType<WalkLookup>>();
 return (query,signal)=>{
  signal.throwIfAborted();
  const key=JSON.stringify([query.origin,query.destination,query.date,query.time]);
  const cached=legs.get(key);
  if(cached)return cached;
  if(legs.size>=12)return Promise.resolve(null);
  const pending=lookup(query,signal);
  legs.set(key,pending);
  return pending;
 };
}
const sleepOffsets=[[30,'30 min'],[60,'1 hour'],[120,'2 hours']] as const;
const lastEnd=(items:EditableActivity[])=>dayTimeSlot(items.filter(item=>!isUnpinnedMealSlot(item)).at(-1)?.time??'')?.until;
const clockLabel=(value:number)=>[Math.floor(value/60),value%60].map(part=>String(part).padStart(2,'0')).join(':');
function readForReview(plan:SavedItinerary,selection:Selection){
 const raw=inspectTripCopy(window.localStorage,plan.id);
 const latest=readItineraries().find(item=>item.id===plan.id);
 if(!latest)throw Error('This trip is no longer available on this device.');
 return {raw,latest,...freshContext(latest,selection)};
}
type Request={type:'rain';outdoor?:string;override?:WeatherConditionId}|{type:'sleep';minute?:number;delay?:number}|{type:'time';minute:number}|{type:'skip';id:string}|{type:'spend';target:number;confirmed?:{id:string;amount:number}};
const isOpenMeal=isUnpinnedMealSlot;
function ChoiceList({label,children}:{label:string;children:ReactNode}){
 return <ScrollablePanel label={label} initialItems={5} mobileItems={4} compactOnMobile><div className="ww-what-if-choices">{children}</div></ScrollablePanel>;
}
function ScenarioStage({plan,day,date,kind,onApplied,onKeep,userLocks,draft,openHelp,helpVisible,staySelection}: {
 plan:SavedItinerary;day:SavedItinerary['days'][number];date:string;kind:Exclude<ScenarioId,'walk'>;onApplied:Applied;onKeep:()=>void;userLocks:readonly string[];draft:TimeEdits;openHelp:()=>void;helpVisible:boolean;staySelection:StaySelection;
}){
 const [offset,setOffset]=useState<number|'custom'|null>(null),[custom,setCustom]=useState(''),[target,setTarget]=useState(''),[verified,setVerified]=useState(''),[checkedPrice,setCheckedPrice]=useState('');
 const [rainPreview,setRainPreview]=useState(false),[weather,setWeather]=useState<WhatIfWeather|null>(null),[override,setOverride]=useState<WeatherConditionId|undefined>();
 const lastRequest=useRef<Request|null>(null),automatic=useRef(false);
 const weatherSnapshot=useRef<Awaited<ReturnType<typeof fetchWeather>>|undefined>();
 const [autoEstimates,setAutoEstimates]=useState(false);
 const [result,setResult]=useState<ScenarioReview|null>(null),[notice,setNotice]=useState(''),[loading,setLoading]=useState(false),[hours,setHours]=useState(false);
 const [dailyLimit,setDailyLimit]=useState(false);
 const pending=useRef<AbortController|null>(null),proof=useRef<{raw:string|null;ledger:string|null;selection:Selection;draftOnly:boolean}|null>(null);
 const resultRef=useRef<HTMLElement>(null);
 const working=withDraftTimes(plan,day.id,draft).days.find(d=>d.id===day.id)!.items;
 const end=lastEnd(working);
 const base=useMemo(()=>{
  try{return freshContext(plan,{dayId:day.id,movableIds:[],userLocks,...staySelection});}catch{return null;}
 },[plan,day.id,userLocks]);
 const nextStop=base&&working.find(item=>!isOpenMeal(item)&&!whatIfStopStarted(item,date,base.context));
 const savedStart=nextStop?dayTimeSlot(nextStop.time)?.from:undefined;
 const setValue=(value:string)=>{setCustom(value);setResult(null);setNotice('');};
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
 const clear=()=>{setResult(null);setHours(false);setNotice('');setDailyLimit(false);proof.current=null;};
 const cancel=()=>{const controller=pending.current;pending.current=null;controller?.abort();onKeep();};
 async function compare(req:Request,auto=false){
  if(pending.current)return;
  lastRequest.current=req;automatic.current=auto;
  clear();setRainPreview(req.type==='rain'&&!!req.outdoor);
  const controller=new AbortController();
  pending.current=controller;setLoading(true);
  const timer=window.setTimeout(()=>controller.abort(),60_000);
  try{
   const s=readForReview(plan,{dayId:day.id,movableIds:[],userLocks,...staySelection});
   const original=s.latest.days.find(d=>d.id===day.id);
   if(!original||JSON.stringify(original)!==JSON.stringify(day))throw Error('This day changed. Reopen it before comparing.');
   const selection={dayId:day.id,userLocks,...staySelection,movableIds:original.items.filter(item=>!s.context.lockedIds.includes(item.id)).map(item=>item.id)};
   const context={...s.context,...selection};
   const city=favoriteTripCity(s.latest);
   const lookup=comparisonLookup(()=>setDailyLimit(true));
   const savedPins=new Set(s.saved.map(place=>place.id));
   const preferredIds=original.items.filter(item=>item.place&&savedPins.has(item.place.id)).map(item=>item.id);
   let inferred:TimeEdits={};
   let working=withDraftTimes(s.latest,day.id,draft);
   async function inferTimes(){
    if(!timeIssues(original!.items).length||Object.keys(draft).length)return;
    try{inferred=(await suggestTimes(s.latest,s.life,context,540,{},lookup,controller.signal)).edits;}
    catch(err){if(controller.signal.aborted)throw err;}
    working=withDraftTimes(s.latest,day.id,inferred);
   }
   if(req.type!=='rain')await inferTimes();
   const proposal=await (async()=>{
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
     return proposeVerifiedRain(working,s.life,context,{city,forecast,expenses:s.expenses,favorites:s.saved,outdoorId:req.outdoor,affectedIds},lookup,controller.signal);
    }
    if(req.type==='sleep'){
     const first=working.days.find(row=>row.id===day.id)?.items.find(item=>!isOpenMeal(item)&&!whatIfStopStarted(item,date,context));
     const start=first?dayTimeSlot(first.time)?.from:undefined;
     if(req.minute===undefined&&start===undefined)return {status:'unavailable',reason:'I need one starting time before I can suggest a later plan.'} as const;
     return proposeSleepAdjustment(working,s.life,context,req.minute??start!+(req.delay??30),preferredIds);
    }
    if(req.type==='time')return proposeLessTimeWithStay(working,s.life,context,req.minute,lookup,controller.signal);
    if(req.type==='skip')return proposeSkip(working,s.life,context,req.id,s.expenses);
    if(req.type==='spend'){
     return proposeSpendLess(working,s.life,context,req.target,{expenses:s.expenses,preferredIds,
      ...(req.confirmed?{confirmed:{stopId:req.confirmed.id,amount:req.confirmed.amount,currency:s.latest.currency,optionalAndUnpaid:true as const}}:{})});
    }
    return {status:'unavailable',reason:'Choose a scenario.'} as const;
   })();
   const draftOnly=Object.keys({...inferred,...draft}).length>0&&proposal.status==='ready'&&proposal.items.some(item=>!original.items.some(before=>before.id===item.id));
   const review=await reviewScenario(draftOnly?working:s.latest,s.life,context,proposal,lookup,controller.signal);
   if(!controller.signal.aborted){proof.current={raw:s.raw,ledger:s.ledger,selection,draftOnly};setAutoEstimates(Object.keys(inferred).length>0);setResult(review);}
  }catch(error){
   if(!controller.signal.aborted)setNotice(error instanceof Error?error.message:'This day couldn’t be checked. Try again.');
  }finally{
   window.clearTimeout(timer);
   if(pending.current===controller){pending.current=null;setLoading(false);
    if(controller.signal.aborted)setNotice('The comparison timed out. My Plan is unchanged.');}
  }
 }
 useEffect(()=>{
  if(kind==='rain')void compare({type:'rain'},true);
  if(kind==='spend'&&hasSavedPrices){
   const smallest=Math.min(...savedPrices.map(price=>price.amount));
   setTarget(String(smallest));void compare({type:'spend',target:smallest},true);
  }
  if(kind==='time'){
   const anchor=end??working.reduce((latest,stop)=>Math.max(latest,dayTimeSlot(stop.time)?.until??0),0);
   const limit=anchor>=660?anchor-60:1080;
   const first=working.map(stop=>dayTimeSlot(stop.time)?.from).find(minute=>minute!==undefined);
   if(working.length>=2&&(first===undefined||limit>first)&&(base?.context.localToday!==date||limit>(base.context.localMinute??0))){
    setCustom(clockLabel(limit));void compare({type:'time',minute:limit},true);
   }
  }
 },[kind]);
 function apply(review:ReadyReview){
  const checked=proof.current;
  if(!checked||checked.draftOnly)return;
  try{
   const {raw,ledger}=readForReview(plan,checked.selection);
   if(checked.raw!==raw||checked.ledger!==ledger)throw Error('The trip or spending records changed. Compare again before applying.');
   let rollback:Undo|undefined;
   updateItinerary(window.localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,checked.selection);
    const change=confirmScenario(latest,life,context,review,true,hours);
    if(!change)throw Error('This comparison expired or the trip changed. Compare again before applying.');
    const queue=withDeferredStops(latest,change.days,day.id,kind);
    rollback={kind:'scenario',token:change.token,selection:context,ledger,deferred:{before:latest.whatIfDeferred,after:deferredStamp({whatIfDeferred:queue})}};
    return {days:change.days,whatIfDeferred:queue};
   });
   clear();if(rollback)onApplied(rollback);
  }catch(error){setNotice(error instanceof Error?error.message:'No changes were saved.');}
 }
 const draftOnly=proof.current?.draftOnly===true;
 const hasDraft=Object.keys(draft).length>0||autoEstimates;
 const rainCandidates=remaining.filter(item=>stopWeatherSetting(item.category)==='unknown'&&!isOpenMeal(item));
 const severe=kind==='rain'&&weather?.risk===3;
 const impact=result?.status==='ready'?scenarioImpact(result.original,result.suggested):null;
 const deferred=impact?.setAside.map(stop=>({stop,kind}))??[];
 const chooseOutdoor=kind==='rain'&&!severe&&!loading&&result?.status==='unavailable'&&rainCandidates.length>0;
 const hasForm=kind!=='rain'&&result?.status!=='ready'&&!loading;
 // The opening suggestion uses saved times only. Don't check routes, estimate
 // missing times or offer a removed stop until a traveller asks to compare.
 const suggestedDelay=sleepOffsets[0][0];
 const initialSleep=hasForm&&!result&&offset===null&&kind==='sleep'&&base&&savedStart!==undefined&&!Object.keys(draft).length
  ?proposeSleep(plan,base.life,{...base.context,movableIds:remaining.map(item=>item.id)},savedStart+suggestedDelay):null;
 const sleepSuggestion=initialSleep?.status==='ready'&&!initialSleep.previewOnly?initialSleep.summary:null;
 const targetValue=Number(target);
 const hotelEstimates=stayEstimateLabels(staySelection.stay);
 return <div className="ww-what-if-stage">
  {hasForm&&kind==='sleep'&&<>
   {sleepSuggestion&&<section className="ww-what-if-note" aria-label="Suggested later start">
    <strong>{pipSuggestion}</strong><p>{sleepSuggestion}</p>
    <p className="ww-small">Based on your saved times. Walking routes and opening hours are not checked yet.</p>
    <ActionButton variant="primary" onClick={()=>{setOffset(suggestedDelay);void compare({type:'sleep',delay:suggestedDelay});}}>Review suggested start</ActionButton>
   </section>}
   <p>{base?.context.localToday===date?'How much later should the next stop start?':'How much later?'}</p>
   <div className="ww-what-if-actions" role="group" aria-label="Start later by">
    {sleepOffsets.map(([delay,title])=><ActionButton key={delay} aria-pressed={offset===delay&&support(delay)} disabled={!support(delay)} onClick={()=>{if(support(delay)){setOffset(delay);void compare({type:'sleep',delay});}}}>{title}</ActionButton>)}
    <ActionButton aria-pressed={offset==='custom'} onClick={()=>{if(!custom&&savedStart!==undefined&&support(30))setCustom(clockLabel(savedStart+30));setOffset('custom');clear();}}>Custom</ActionButton>
   </div>
   {offset==='custom'&&<>
    <label className="ww-what-if-day">Start no earlier than (local time)<input type="time" value={custom} onChange={e=>setValue(e.target.value)}/></label>
    <div className="ww-what-if-actions"><ActionButton variant="primary" disabled={start===undefined||(savedStart!==undefined&&start<=savedStart)} onClick={()=>{if(start!==undefined)void compare({type:'sleep',minute:start});}}>Preview a later start</ActionButton></div>
   </>}
  </>}
  {hasForm&&kind==='time'&&<>
   <label className="ww-what-if-day">Finish by (local time)<input type="time" value={custom} onChange={e=>setValue(e.target.value)}/></label>
   {end!==undefined&&<p className="ww-small">Saved finish: {clockLabel(end)}</p>}
   <div className="ww-what-if-actions"><ActionButton variant="primary" disabled={!custom||dayTimeSlot(custom)===null} onClick={()=>{const t=dayTimeSlot(custom);if(t)void compare({type:'time',minute:t.from});}}>Preview changes</ActionButton></div>
  </>}
  {hasForm&&kind==='skip'&&<>
   <p>Which stop would you skip?</p>
   {base&&remaining.some(item=>!isOpenMeal(item))?<ChoiceList label="Stops you can skip">{remaining.filter(item=>!isOpenMeal(item)).map(item=>
    <ActionButton key={item.id} data-scroll-item onClick={()=>void compare({type:'skip',id:item.id})}>{item.title}</ActionButton>)}
   </ChoiceList>:<p>There isn’t a flexible stop to set aside on this day.</p>}
  </>}
  {kind==='spend'&&staySelection.stay?.structured&&<p className="ww-small">Accommodation stays unchanged: {hotelEstimates.length?hotelEstimates.join(' · '):'No confirmed estimate'}. Accommodation charges and payments are not counted as savings.</p>}
  {hasForm&&kind==='spend'&&<>
   {eligible.length===0?<p>No stop on this day can be safely removed to save money. Fixed and paid stops stay in your plan.</p>:<>
    <p>How much would you like to save?</p>
    <div className="ww-what-if-actions" role="group" aria-label="Savings target">
     {[10,25,50].map(value=><ActionButton key={value} aria-pressed={target===String(value)} onClick={()=>{setTarget(String(value));if(hasSavedPrices)void compare({type:'spend',target:value});else clear();}}>{formatReferenceCurrency(value,plan.currency)}</ActionButton>)}
    </div>
    <label className="ww-what-if-day">Savings goal ({plan.currency})<input type="number" min="0" inputMode="decimal" step="any" value={target} onChange={e=>{setTarget(e.target.value);clear();}}/></label>
    {hasSavedPrices&&<div className="ww-what-if-actions"><ActionButton variant="primary" disabled={!Number.isFinite(targetValue)||targetValue<=0} onClick={()=>void compare({type:'spend',target:targetValue})}>Preview savings</ActionButton></div>}
    <details>
    <summary>{hasSavedPrices?'Check another optional price':'No checked prices yet. Add one'}</summary>
    <label className="ww-what-if-day">Optional, unpaid stop with a price you’ve checked
     <select value={verified} onChange={e=>{setVerified(e.target.value);setCheckedPrice('');clear();}}>
      <option value="">Choose a stop</option>{eligible.map(item=><option key={item.id} value={item.id}>{item.title}{item.estimate!==null?' · '+formatReferenceCurrency(item.estimate,plan.currency):''}</option>)}
     </select></label>
    {chosen?.estimate===null&&<label className="ww-what-if-day">Checked, unpaid price ({plan.currency})<input type="number" min="0" inputMode="decimal" step="any" value={checkedPrice} onChange={e=>{setCheckedPrice(e.target.value);clear();}}/></label>}
    <div className="ww-what-if-actions"><ActionButton variant="primary" disabled={!chosen||!Number.isFinite(targetValue)||targetValue<=0||!Number.isFinite(checkedAmount)||checkedAmount<=0} onClick={()=>void compare({type:'spend',target:targetValue,confirmed:{id:verified,amount:checkedAmount}})}>Preview savings</ActionButton></div>
    </details>
   </>}
  </>}
  {loading&&<div className="ww-what-if-pending"><p role="status">Pip is checking your plan…</p><ActionButton onClick={cancel}>Cancel comparison</ActionButton></div>}
  {dailyLimit&&<p className="ww-what-if-note" role="status">{backupLimitText}</p>}
  {notice&&<p role={notice==='Original plan kept.'?'status':'alert'}>{notice}</p>}
  {!loading&&!result&&kind==='rain'&&<div className="ww-what-if-actions"><ActionButton onClick={()=>void compare({type:'rain'})}>Preview changes</ActionButton></div>}
  {result&&<section ref={resultRef} tabIndex={-1} className="ww-what-if-comparison" aria-label={kind==='sleep'?'Timing comparison':'Scenario comparison'}>
   {severe&&weather&&<div role="alert" className="ww-what-if-note">
    <strong>{weather.label}{weather.source==='scenario'?' (simulation)':' may affect travel'}</strong>
    <p>Pause affected travel. Check official advice and closures before making another plan.</p>
    <p className="ww-small">{weather.note}</p>
    <a href={weather.official.url} target="_blank" rel="noreferrer">{weather.official.label}</a>
   </div>}
   <h4>{pipSuggestion}</h4>
   {result.status==='unavailable'?<>
    <p>{severe?'Keep your plan unchanged for now.':chooseOutdoor?'Keep your plan for now, or pick an outdoor stop to see what could change.':result.reason}</p>
    {chooseOutdoor&&<details className="ww-walk-detail"><summary>Which stop is outdoors?</summary>
     <ChoiceList label="Outdoor stop choices">{rainCandidates.map(item=><ActionButton key={item.id} data-scroll-item onClick={()=>void compare({type:'rain',outdoor:item.id,override})}>{item.title}</ActionButton>)}</ChoiceList>
    </details>}
    <div className="ww-what-if-actions"><ActionButton onClick={onKeep}>Keep original</ActionButton>{!helpVisible&&!chooseOutdoor&&!severe&&<ActionButton onClick={openHelp}>Review schedule details</ActionButton>}</div>
   </>:<SuggestedLayout aside={deferred.length?<LaterStops stops={deferred} draft/>:undefined}>
    <h4 className="ww-walk-gain">{result.proposal.summary}</h4>
    <p className="ww-small">{impact?.kept} kept · {impact?.adjusted.length} adjusted · {deferred.length} set aside{impact?.added.length?' · '+impact.added.length+' added':null}</p>
    {result.mealDetourUnverified&&<p className="ww-small">{mealDetourNote}</p>}
    {weather&&kind==='rain'&&<p className="ww-small">{weather.source==='scenario'?weather.label+' · simulation':weather.source==='forecast'?weather.label+' · destination forecast':'Forecast unavailable · assuming rain for this preview'}{weather.windows[0]?' from about '+clockLabel(weather.windows[0].start):''}</p>}
    {kind==='rain'&&result.proposal.details?.[0]&&weather?.source!=='forecast'&&<p className="ww-small">{result.proposal.details[0]}</p>}
    {kind==='rain'&&weather?.risk===2&&<p>Check <a href={weather.official.url} target="_blank" rel="noreferrer">official warnings</a> and local closures before travelling. The route is not a safety clearance.</p>}
    {hasDraft&&<p className="ww-small">Preview with draft times. My Plan is unchanged.</p>}
    {result.block&&<p>I can show this idea, but I can’t verify it well enough to save.</p>}
    {draftOnly&&<p>Check and save the reviewed times before applying a replacement venue.</p>}
    {!result.block&&!draftOnly&&result.hoursNeeded&&<div className="ww-what-if-stops"><label><input type="checkbox" checked={hours} onChange={e=>setHours(e.target.checked)}/>
     <span>{hasDraft?'I’ve reviewed the draft times and checked that the places are open.':'I’ve checked that the rescheduled places are open at the new times.'}</span></label></div>}
    <div className="ww-what-if-actions">
     {!result.block&&!draftOnly&&<ActionButton variant="primary" disabled={result.hoursNeeded&&!hours} onClick={()=>apply(result)}>Use this plan</ActionButton>}
     <ActionButton onClick={onKeep}>Keep original</ActionButton>
     {kind!=='rain'&&<ActionButton className="ww-what-if-quiet" onClick={clear}>Change settings</ActionButton>}
    </div>
    <SuggestedDay items={result.suggested}/>
    <ScenarioComparison review={result} city={plan.destination} kind={kind} currency={plan.currency} impact={impact!}/>
    {(result.block||rainPreview||weather)&&<details className="ww-walk-detail"><summary>Check constraints and sources</summary>
      {result.block&&<p>{result.block}</p>}
      {weather&&<p>{weather.note} <a href={weather.official.url} target="_blank" rel="noreferrer">{weather.official.label}</a></p>}
      {rainPreview&&<p>Your selection does not change the saved place category.</p>}
      <ActionButton onClick={openHelp}>Review schedule details</ActionButton>
    </details>}
   </SuggestedLayout>}
  </section>}
  {kind==='rain'&&!loading&&weather&&<details className="ww-walk-detail">
   <summary>Change weather condition</summary>
   <div className="ww-what-if-actions"><label className="ww-what-if-day">Condition to simulate
    <select value={override??''} onChange={e=>setOverride(e.target.value as WeatherConditionId||undefined)}>
     <option value="">Use destination forecast</option>
     {weatherScenarios.map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select>
   </label><ActionButton onClick={()=>void compare({type:'rain',override})}>Review weather plan</ActionButton></div>
  </details>}
 </div>;
}

function ScenarioComparison({review,city,kind,currency,impact}:{review:ReadyReview;city:string;kind:Exclude<ScenarioId,'walk'>;currency:string;impact:ReturnType<typeof scenarioImpact>}){
 const [map,setMap]=useState<'Original'|'Suggested'>('Suggested'),[showMap,setShowMap]=useState(false);
 const groups=[{name:'Original' as const,items:review.original,metric:review.before},{name:'Suggested' as const,items:review.suggested,metric:review.after}];
 const {added,setAside:removed,adjusted:shifted}=impact;
 const spend=kind==='spend'?(review.proposal as typeof review.proposal & {budget?:{original:number;suggested:number;savings:number;tripBudget:number|null}}).budget:undefined;
 const mapped=groups[map==='Suggested'?1:0];
 const shiftedStart=(items:EditableActivity[])=>dayTimeSlot(items.find(item=>item.id===shifted[0]?.id)?.time??'')?.from;
 return <>
  <div className="ww-walk-metrics">{groups.map(({name,items,metric},i)=><section key={name} className="ww-walk-card" data-proposed={i===1}>
   <h4>{name}</h4>
   <dl>
    {kind==='sleep'&&<div><dt>{review.accommodation?'First changed visit':'Start'}</dt><dd>{shiftedStart(items)!==undefined?clockLabel(shiftedStart(items)!):'Not set'}</dd></div>}
    {review.accommodation?.start&&<div><dt>Hotel departure (estimated)</dt><dd>{(i?review.accommodation.afterDeparture:review.accommodation.beforeDeparture)!==undefined?hotelClock((i?review.accommodation.afterDeparture:review.accommodation.beforeDeparture)!):'Not verified'}</dd></div>}
    {review.accommodation?.return&&<div><dt>Hotel return (estimated)</dt><dd>{(i?review.accommodation.afterReturn:review.accommodation.beforeReturn)!==undefined?hotelClock((i?review.accommodation.afterReturn:review.accommodation.beforeReturn)!):'Not verified'}</dd></div>}
    {kind==='time'&&<div><dt>Finish</dt><dd>{lastEnd(items)!==undefined?clockLabel(lastEnd(items)!):'Not set'}</dd></div>}
    {kind==='spend'&&spend&&<div><dt>Estimated stop cost</dt><dd>{formatReferenceCurrency(i?spend.suggested:spend.original,currency)}</dd></div>}
    {(kind==='skip'||kind==='rain'||review.accommodation)&&<div><dt>{review.remainingOnly?'Remaining walk':review.accommodation?'Walk with hotel endpoints':'Walk between stops'}</dt><dd>{metric?km(metric.metres)+' · '+min(metric.seconds):'Not verified'}</dd></div>}
    {kind!=='sleep'&&kind!=='spend'&&<div><dt>Stops</dt><dd>{items.length}</dd></div>}
   </dl>

  </section>)}</div>
  {review.accommodation&&<p className="ww-small">{[review.accommodation.start,review.accommodation.return].filter(Boolean).join(' · ')}. Accommodation locations are unchanged. Times are walking estimates{review.accommodation.checkinAt!==undefined?' · Check-in from '+hotelClock(review.accommodation.checkinAt):''}.</p>}
  {usesGeoapify(review.before,review.after)&&<GeoapifyAttribution/>}
  {!!added.length&&<p><strong>Suggested indoor stop:</strong> {added.map(item=>item.title).join(', ')}.</p>}
  {kind!=='spend'&&!!removed.length&&<p><strong>Left out:</strong> {removed.map(item=>item.title).join(', ')}.</p>}
  {spend&&<p className="ww-small">Only the skipped stop is priced here. Other costs are not estimated; your trip budget and actual spending stay unchanged.</p>}
  {(review.before?.paths?.length||review.after?.paths?.length)?<details className="ww-walk-detail" onToggle={event=>setShowMap(event.currentTarget.open)}><summary>Compare on map</summary>
   {showMap&&<section className="ww-walk-map" aria-label="Compare routes on the map"><div className="ww-what-if-actions ww-walk-map-switch" role="group" aria-label="Map plan">{groups.map(({name})=><ActionButton key={name} aria-pressed={map===name} onClick={()=>setMap(name)}>{name}</ActionButton>)}</div>
   {mapped.metric?.paths?.length?<VerifiedWalkMap key={map} items={map==='Suggested'?review.routeItems.after:review.routeItems.before} metric={mapped.metric} city={city}/>:<p>There’s no verified route to show for this plan.</p>}</section>}
  </details>:null}
  <details className="ww-walk-detail"><summary>View details</summary>
   {kind==='rain'&&rainReplacementSources(review.proposal).map(({title,url})=><p key={url}><a href={url} target="_blank" rel="noreferrer">{title}</a></p>)}
   <ul>{(review.proposal.details??[]).filter((_,i)=>kind!=='rain'||i!==0).map(line=><li key={line}>{line}</li>)}</ul>
   <div className="ww-walk-metrics">{groups.map(({name,items},i)=><section key={name} className="ww-walk-card" data-proposed={i===1}>
    <h4>{name} schedule</h4><ScrollablePanel label={name+' schedule list'} initialItems={4} mobileOnly><ol>{items.map(item=><li key={item.id} data-scroll-item>{item.time} · {item.title}</li>)}</ol></ScrollablePanel>
   </section>)}</div>
  </details>
 </>;
}

const dateLabel=new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const km=(metres:number)=>(metres/1000).toFixed(2)+' km';
const min=(seconds:number)=>Math.ceil(seconds/60)+' min';

function knownEstimates(items:EditableActivity[],currency:string){
 const amounts=items.flatMap(item=>typeof item.estimate==='number'&&Number.isFinite(item.estimate)&&item.estimate>=0?[item.estimate]:[]);
 if(!amounts.length)return 'Not recorded';
 const value=formatReferenceCurrency(amounts.reduce((total,amount)=>total+amount,0),currency);
 return amounts.length<items.length?value+' · '+(items.length-amounts.length)+' unpriced':value;
}

function WalkCard({title,metric,items,currency,fixed,original,proposed=false,details=false}:{
 title:string;metric:Pick<WalkMetric,'metres'|'seconds'|'fits'>|null;items:EditableActivity[];currency:string;fixed:readonly string[];
 original?:EditableActivity[];proposed?:boolean;details?:boolean;
}){
 return <section className="ww-walk-card" data-proposed={proposed}>
  <h4>{title}</h4>
  <dl><div><dt>Activities</dt><dd>{items.length} · {fixed.length} fixed</dd></div>
   {!details&&<><div><dt>Walking distance</dt><dd>{metric?km(metric.metres):'Not checked'}</dd></div>
   <div><dt>Estimated walking time</dt><dd>{metric?min(metric.seconds):'Not checked'}</dd></div></>}
   {details&&<div><dt>Saved activity estimates</dt><dd>{knownEstimates(items,currency)}</dd></div>}</dl>
  {metric?.fits===false&&<small>Not enough walking time between stops.</small>}
  {details&&(items.length?<ScrollablePanel label={title+' activity list'} initialItems={4} mobileOnly><ol className="ww-walk-timeline" tabIndex={items.length>5?0:undefined} aria-label={title+' activity order'}>
   {items.map((item,index)=>{
    const previous=original?.findIndex(stop=>stop.id===item.id)??index;
    const changed=previous!==index;
    const isFixed=fixed.includes(item.id);
    return <li key={item.id} data-scroll-item data-changed={changed}>
     <span className="ww-walk-index" aria-hidden="true">{index+1}</span>
     <div><strong>{item.title}</strong><small>{item.time||'Time not set'}{changed&&original?' · was '+original[previous].time:''}</small></div>
     {isFixed&&<span className="ww-walk-badge"><FiLock aria-hidden="true"/> Fixed</span>}
     {changed&&<span className="ww-walk-badge">Moved</span>}
    </li>;
   })}
  </ol></ScrollablePanel>:<p>No activities planned for this day.</p>)}
 </section>;
}

function VerifiedWalkMap({items,metric,city}:{items:EditableActivity[];metric:WalkMetric;city:string}){
 const [selected,setSelected]=useState<string|null>(null);
 const routeStops=useMemo(()=>items.filter(item=>!isOpenMeal(item)),[items]);
 const stops=useMemo(()=>routeStops.flatMap((item,index)=>{
  const point=coordinate(item.place?.latitude,item.place?.longitude);
  return point?[{id:item.id,index,title:item.title,point:[point.lat,point.lng] as [number,number]}]:[];
 }),[routeStops]);
 const paths=useMemo(()=>metric.paths?.map(line=>({mode:'WALK',points:line.map(([lat,lng])=>[lat,lng] as [number,number])})),[metric.paths]);
 if(!paths?.length||stops.length!==routeStops.length||!stops[0])return <p>Route shape not available.</p>;
 return <ItineraryMapCanvas
  comparisonPaths={paths} totalStops={stops.length} cityName={city} center={stops[0].point} stops={stops}
  selected={selected} onSelect={setSelected} view="map"/>;
}

function WalkComparison({review,items,city,currency,fixed,onApply,onKeep,draftPreview,stay}:{review:WalkReview;items:EditableActivity[];city:string;currency:string;fixed:readonly string[];onApply:()=>void;onKeep:()=>void;draftPreview:boolean;stay?:StaySimulation}){
 const [proposedMap,setProposedMap]=useState(false),[showDetails,setShowDetails]=useState(false),[showMap,setShowMap]=useState(false);
 const proposedItems=useMemo(()=>{
  const source=items.map((_,index)=>index);
  for(const change of review.changes)source[change.to-1]=change.from-1;
  return source.map((index,slot)=>index===slot?items[index]:{...items[index],time:items[slot].time});
 },[items,review]);
 const mapStops=(stops:EditableActivity[])=>{const scoped=review.segment?stops.slice(review.segment.from,review.segment.to+1):stops;return review.includesAccommodation?stayRouteRows(scoped,stay,review.includeHotelDeparture===true).items:scoped;};
 const seconds=review.original.seconds-review.proposed.seconds;
 const displayedMinutes=Math.abs(Math.ceil(review.original.seconds/60)-Math.ceil(review.proposed.seconds/60));
 const changedTime=seconds===0?'Same walking time':(displayedMinutes?displayedMinutes+' min':'Less than a minute')+(seconds>0?' less walking time':' more walking time');
 return <>
  <h3>Compare walking routes</h3>
  <p className="ww-small">{review.segment?<>Section only · Checked stops {review.segment.from+1}–{review.segment.to+1} only. The rest of the day stays unchanged.</>:<>{review.accommodationIncomplete?'Activity route only · Accommodation route incomplete':(review.remainingOnly?'Remaining walking legs checked':'Whole day · All scheduled walking legs checked')+(review.includesAccommodation?' including selected accommodation endpoints':'')}.</>}</p>
  {(review.original.mealDetourUnverified||review.proposed.mealDetourUnverified)&&<p className="ww-small">{mealDetourNote}</p>}
  <p className="ww-walk-gain"><strong>{km(review.original.metres-review.proposed.metres)} less walking</strong><span>{changedTime}</span></p>
  <div className="ww-walk-metrics">
   <WalkCard title="Original Plan" metric={review.original} items={items} currency={currency} fixed={fixed}/>
   <WalkCard title="Suggested Plan" metric={review.proposed} items={proposedItems} currency={currency} fixed={fixed} original={items} proposed/>
  </div>
  {usesGeoapify(review.original,review.proposed,review.simple)&&<GeoapifyAttribution/>}
  {!review.segment&&<p>All stops kept. The shorter route fits the time between stops.</p>}
  <ol className="ww-walk-changes" aria-label="Suggested stop changes">
   {[...review.changes].sort((a,b)=>a.to-b.to).map(move=><li key={move.to}><strong>{move.to}. {move.title}</strong> <span>{move.before} → {move.after}</span></li>)}
  </ol>
 <div className="ww-what-if-actions">
  {review.accommodationIncomplete?<p>Activity-only or partial walking preview. A complete hotel route could not be checked; My Plan is unchanged.</p>:draftPreview?<p>Preview with draft times. My Plan is unchanged.</p>:<ActionButton variant="primary" onClick={onApply}>Use this plan</ActionButton>}
  <ActionButton onClick={onKeep}>Keep original</ActionButton>
 </div>
  {review.original.paths?.length&&review.proposed.paths?.length?<details className="ww-walk-detail" onToggle={event=>setShowMap(event.currentTarget.open)}>
   <summary>Compare on map</summary>
   {showMap&&<section className="ww-walk-map" aria-label="Compare routes on the map">
    <div className="ww-view-tabs ww-walk-map-switch" role="group" aria-label="Map plan">
     <button type="button" aria-pressed={!proposedMap} onClick={()=>setProposedMap(false)}>Original Plan</button>
     <button type="button" aria-pressed={proposedMap} onClick={()=>setProposedMap(true)}>Suggested Plan</button>
    </div>
    <VerifiedWalkMap key={String(proposedMap)} items={mapStops(proposedMap?proposedItems:items)} metric={proposedMap?review.proposed:review.original} city={city}/>
   </section>}
  </details>:null}
  <details className="ww-walk-detail" onToggle={event=>setShowDetails(event.currentTarget.open)}><summary>View details</summary>
   {showDetails&&<div className="ww-what-if-stage">
    <div className="ww-walk-metrics">
     <WalkCard title="Original Plan" metric={null} items={items} currency={currency} fixed={fixed} details/>
     <WalkCard title="Suggested Plan" metric={null} items={proposedItems} currency={currency} fixed={fixed} original={items} proposed details/>
    </div>
  <h4>What was checked?</h4>
   <p>{review.checked} orders checked against the walking network ({[...new Set([...review.original.sources,...review.proposed.sources])].join(', ')}). {!review.segment&&<>The first fully verified swap was {km(review.simple.metres)} and about {min(review.simple.seconds)} walking{review.simple.fits?'.':', but did not fit the schedule.'} </>}This is the best checked option, not a guarantee of the shortest possible route.</p>
   {review.skipped>0&&<p>{review.skipped} {review.skipped===1?"alternative was":"alternatives were"} skipped because the walking service couldn’t verify every leg.</p>}
   <p>Opening hours and new prices are unverified. No estimates, payments or bookings were changed. Walking times are estimates.</p>
  </div>}
  </details>

 </>;
}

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
 const dayIndex=Math.max(0,plan.days.findIndex(day=>day.id===dayId));
 const day=plan.days[dayIndex],date=tripDate(plan.startDate,dayIndex);
 const stay=staySimulation(date,stayAnchors,stayEstimates,stayChoice)??readCurrentStaySimulation?.();
 const accommodationStamp=JSON.stringify(stay??null);
 const staySelection:StaySelection={stay,readCurrentStaySimulation:readCurrentStaySimulation?()=>readCurrentStaySimulation(date):undefined};
 const forStayDate=(checkDate:string):StaySelection=>({stay:readCurrentStaySimulation?.(checkDate),readCurrentStaySimulation:readCurrentStaySimulation?()=>readCurrentStaySimulation(checkDate):undefined});
 const [scenario,setScenario]=useState<ScenarioId|null>(null);
 const [walkDailyLimit,setWalkDailyLimit]=useState(false);
 const {search}=useLocation();
 const directWeather=new URLSearchParams(search).get('scenario')==='bad-weather';
 useEffect(()=>{if(visible&&!sample&&directWeather)setScenario('rain');},[visible,sample,directWeather]);
 const [draft,setDraft]=useState<TimeEdits>({}),[help,setHelp]=useState(false),[pinId,setPinId]=useState<string|null>(null);
 const helpRef=useRef<HTMLDivElement>(null);
 const showHelp=()=>{setHelp(true);window.requestAnimationFrame(()=>helpRef.current?.focus());};
 const workspaceHeading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(visible)workspaceHeading.current?.focus({preventScroll:true});},[]);
 const scenarioTitle=useRef<HTMLHeadingElement>(null),returnFocus=useRef<ScenarioId|null>(null);
 const ActiveIcon=scenarios.find(([id])=>id===scenario)?.[2];
 const choices=useRef<Partial<Record<ScenarioId,HTMLButtonElement|null>>>({});
 const choose=(next:ScenarioId)=>{returnFocus.current=next;setScenario(next);setHelp(false);setPinId(null);if(next==='walk')preview();else clear();};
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
 const [moveUndo,setMoveUndo]=useState<{before:SavedItinerary;after:string|null;move:DeferredMove;sourceDate:string;sourceStay?:StaySimulation;stay?:StaySimulation;ledger:string|null}|null>(null);
 useEffect(()=>()=>moveRequest.current?.abort(),[]);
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
  try{return visible&&!sample?freshContext(plan,{dayId:day.id,movableIds:[],...staySelection}):null;}
  catch{return null;}
 })();
 const flexible=current?flexibleWalkingStops(day.items,current.life,current.context.lockedIds):[];
 const selection={dayId:day.id,userLocks:locked,...staySelection,movableIds:flexible.filter(item=>!locked.includes(item.id)).map(item=>item.id)};
 const fixed=day.items.filter(item=>!selection.movableIds.includes(item.id)).map(item=>item.id);
 const points=day.items.map(item=>coordinate(item.place?.latitude,item.place?.longitude));
 const cached=visible&&!stay?.start&&!stay?.return&&!stay?.uncertain&&points.every(Boolean)?cachedWalkingDay(points.map(point=>[point!.lat,point!.lng]),date):null;
 const canEditPins=current&&whatIfDay(plan,current.life,current.context);
 const helpVisible=help||timeIssues(day.items).length>0;
 const pinIssues=day.items.filter((item,index)=>!isOpenMeal(item)&&(!points[index]||points.some((p,j)=>index!==j&&p?.lat===points[index]?.lat&&p?.lng===points[index]?.lng)));
 const editablePins=pinIssues.filter(stop=>current&&!current.context.lockedIds.includes(stop.id)&&!isOpenMeal(stop));
 const pinStop=editablePins.find(stop=>stop.id===pinId);
 function savePin(stop:EditableActivity,pin:NonNullable<EditableActivity['place']>){
  try{
   if(!coordinate(pin.latitude,pin.longitude))throw Error('This map location could not be confirmed.');
   updateItinerary(window.localStorage,plan.id,latest=>{
    const {context,life}=freshContext(latest,selection);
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
   const {raw,latest,life,context,ledger}=readForReview(plan,selection);
   const controller=new AbortController();
   pendingWalk.current=controller;setWalking(true);
   const timer=window.setTimeout(()=>controller.abort(),65_000);
   const check=comparisonLookup(()=>setWalkDailyLimit(true));
   void (async()=>{
    let inferred:TimeEdits={};
    if(day.items.filter(item=>!isOpenMeal(item)).length>=4&&timeIssues(day.items).length&&!Object.keys(draft).length){
     try{inferred=(await suggestTimes(latest,life,context,540,{},check,controller.signal)).edits;}catch(e){if(controller.signal.aborted)throw e;}
    }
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
   const {raw,ledger}=readForReview(plan,selection);
   if(raw!==comparison.source.raw||ledger!==comparison.source.ledger)throw Error('The trip changed. Compare again before applying.');
   updateItinerary(window.localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,selection);
    const change=confirmWalkLess(latest,life,context,review,true);
    if(!change)throw Error('This comparison expired or the trip changed. Compare again before applying.');
    rollback={kind:'walk',token:change.undo,selection:context,ledger:window.localStorage.getItem(STORAGE)};return {days:change.days};
   });
   if(rollback)setUndo(rollback);
   clear();setStatus('My Plan is updated. Your fixed activities and payments stayed the same.');scenarioTitle.current?.focus();
  }catch(e){setError(e instanceof Error?e.message:'No changes were saved.');}
 }
 function restore(){
  if(sample||!undo||undo.selection.dayId!==day.id)return;
  try{
   inspectTripCopy(window.localStorage,plan.id);
   updateItinerary(window.localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,{...undo.selection,...staySelection,userLocks:locked});
    if(undo.ledger!==window.localStorage.getItem(STORAGE))throw Error('Spending records changed. No changes were undone.');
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
  if(moving||!current)return;
  setMove(null);setMoveWarning(null);setError('');setStatus('');
  const controller=new AbortController();
  moveRequest.current=controller;setMoving(true);
  const timer=window.setTimeout(()=>controller.abort(),45_000);
  try{
   const target=plan.days.find((_,i)=>tripDate(plan.startDate,i)===targetDate);
   if(!target)throw Error('No matching day in this trip. The place is saved for later.');
   const targetStay=forStayDate(targetDate),sourceStay=readCurrentStaySimulation?.(entry.originalDate);
   if(targetStay.stay?.uncertain)throw Error('Confirm this date’s hotel location or choice in My Plan. Other dates can still be checked.');
   const s=readForReview(plan,{dayId:target.id,movableIds:[],userLocks:locked,...targetStay});
   if(targetDate<s.context.localToday||!whatIfDay(s.latest,s.life,s.context))throw Error('Choose today or another future, unreviewed trip date.');
   const city=favoriteTripCity(s.latest);
   if(!city)throw Error('Confirm the destination before checking a new visit time.');
   let weatherOk:((date:string,from:number,until:number)=>boolean)|undefined;
   if(inTripForecastWindow(city,targetDate,targetDate)){
    try{
     const raw=await fetchWeather({lat:city.lat,lng:city.lng},AbortSignal.any([controller.signal,AbortSignal.timeout(5000)]),{hourly:true});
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
   controller.signal.throwIfAborted();setMove({review,weatherOk,sourceDate:entry.originalDate,sourceStay,stay:targetStay.stay,raw:s.raw,ledger:s.ledger});
  }catch(e){setStatus(controller.signal.aborted?'The check timed out. The place is saved for later.':e instanceof Error?e.message:'No verified time found. The place is saved for later.');}
  finally{window.clearTimeout(timer);if(moveRequest.current===controller){moveRequest.current=null;setMoving(false);}}
 }
 function saveMove(){
  if(!move)return;
  try{
   const targetDate=move.review.date;
   const selection={dayId:move.review.dayId,movableIds:[],userLocks:locked,stay:move.stay,readCurrentStaySimulation:readCurrentStaySimulation?()=>readCurrentStaySimulation(targetDate):undefined};
   const s=readForReview(plan,selection);
   if(s.raw!==move.raw||s.ledger!==move.ledger)throw Error('The trip changed. Check the time again.');
   updateItinerary(window.localStorage,plan.id,latest=>{
    const {life,context,expenses}=freshContext(latest,selection);
    const next=confirmDeferredMove(latest,life,context,expenses,move.review,true,move.weatherOk,readCurrentStaySimulation?.(move.sourceDate));
    if(!next)throw Error('That time is no longer confirmed. Check it again.');
    return next;
   });
   setMoveUndo({before:s.latest,after:inspectTripCopy(window.localStorage,plan.id),move:move.review,sourceDate:move.sourceDate,sourceStay:move.sourceStay,stay:move.stay,ledger:s.ledger});
   setMove(null);setStatus('Visit added to the checked date.');
  }catch(e){setError(e instanceof Error?e.message:'The place could not be moved.');}
 }
 function undoMove(){
  if(!moveUndo)return;
  try{
   if(inspectTripCopy(window.localStorage,plan.id)!==moveUndo.after||window.localStorage.getItem(STORAGE)!==moveUndo.ledger)throw Error('The trip changed. Nothing was undone.');
   if(JSON.stringify(readCurrentStaySimulation?.(moveUndo.sourceDate)??null)!==JSON.stringify(moveUndo.sourceStay??null))throw Error('Accommodation changed. Nothing was undone.');
   updateItinerary(window.localStorage,plan.id,latest=>{
    const {life,context,expenses}=freshContext(latest,{dayId:moveUndo.move.dayId,movableIds:[],userLocks:locked,stay:moveUndo.stay,readCurrentStaySimulation:readCurrentStaySimulation?()=>readCurrentStaySimulation(moveUndo.move.date):undefined});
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
   updateItinerary(window.localStorage,plan.id,latest=>{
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
   updateItinerary(window.localStorage,plan.id,latest=>{
    if(deferredStamp(latest)!==deferredStamp(plan))throw Error('Places for later changed. Reload before trying again.');
    return {whatIfDeferred:latest.whatIfDeferred?.map(entry=>entry.stop.id===id?{stop:entry.stop,originalDate:entry.originalDate,kind:entry.kind}:entry)??[]};
   });
  }catch(e){setError(e instanceof Error?e.message:'Could not restore the place.');}
 }
 return <section id="trip-workspace-what-if" hidden={!visible} className="ww-panel ww-workspace-card ww-workspace-what-if ww-what-if" aria-labelledby="trip-workspace-what-if-heading">
  <header className="ww-what-if-head">
   <div><h2 ref={workspaceHeading} id="trip-workspace-what-if-heading" data-workspace-heading={visible?true:undefined} tabIndex={-1}>What If?</h2>
    <p className="ww-small">{plan.destination} · <time dateTime={date}>{dateLabel.format(new Date(date+'T12:00:00Z'))}</time></p>
   </div>
  </header>
  {sample&&<p className="ww-what-if-note">This sample is read-only. Open one of your trips to try a comparison.</p>}
  {!sample&&stay?.uncertain&&<p className="ww-small" role="status">You can compare your ideas. Confirm the hotel's location or selected endpoint in My Plan before saving a change that needs hotel-route evidence.</p>}
  {!sample&&!stay?.uncertain&&(stay?.start||stay?.return)&&<p className="ww-small">{[stay.start&&'Depart from '+stay.start.name,stay.return&&'Return to '+stay.return.name].filter(Boolean).join(' · ')}. Hotel reservations and payments are unchanged.</p>}
  {!scenario&&!sample&&<section className="ww-what-if-stage" aria-label="Choose a scenario">
   <h3>What would you like to change today?</h3>
   <div className="ww-what-if-scenarios">
    {scenarios.map(([value,title,Icon])=><button ref={node=>{choices.current[value]=node;}} key={value} type="button" onClick={()=>choose(value)} className="ww-what-if-choice">
     <Icon aria-hidden="true"/><strong>{title}</strong>
    </button>)}
   </div>
  </section>}
  {scenario&&!sample&&<div className="ww-what-if-stage">
   <div className="ww-what-if-steps">
    <ActionButton onClick={()=>{clear();setHelp(false);setPinId(null);setScenario(null);}}><FiArrowLeft aria-hidden="true"/> Back to scenarios</ActionButton>
    <h3 ref={scenarioTitle} tabIndex={-1}>{ActiveIcon&&<ActiveIcon aria-hidden="true"/>}{scenarios.find(([id])=>id===scenario)?.[1]}</h3>
   </div>
   {!walkResult&&plan.days.length>1&&<label className="ww-what-if-day">Day to compare
    <select value={dayIndex} onChange={e=>{clear();onDayChange(Number(e.target.value));}}>
     {plan.days.map((d,i)=><option key={d.id} value={i}>Day {i+1} · {tripDate(plan.startDate,i)}</option>)}
    </select>
   </label>}
  </div>}
  {scenario&&!sample&&(helpVisible||editablePins.length>0)&&<details open={help||undefined} className="ww-walk-detail ww-what-if-diagnostics"><summary aria-label="View missing details">View details</summary>
  {helpVisible&&<div ref={helpRef} tabIndex={-1}>
   <WhatIfTimeHelp key={day.id} items={day.items} locked={current?.context.lockedIds??day.items.map(item=>item.id)} edits={draft}
    savedStart={dayTimeSlot(day.items[0]?.time??'')?.from??(plan.arrival?.date===date&&plan.arrival.planThatDay?dayTimeSlot(plan.arrival.time??'')?.until:undefined)}
    showAll={help} canSave={!!current}
    estimate={(start,manual,signal)=>{const s=readForReview(plan,{dayId:day.id,movableIds:[],userLocks:locked,...staySelection});return suggestTimes(s.latest,s.life,s.context,start,manual,comparisonLookup(),signal);}}
    onPreview={edits=>{clear();setDraft(edits);}}
    onSave={async(edits,signal)=>{
     const selection={dayId:day.id,userLocks:locked,...staySelection,movableIds:day.items.filter(item=>!current?.context.lockedIds.includes(item.id)).map(item=>item.id)};
     const s=readForReview(plan,selection);
     if(JSON.stringify(s.latest.days.find(d=>d.id===day.id))!==JSON.stringify(day))throw Error('This day changed. Reopen it before saving reviewed times.');
     const items=withDraftTimes(s.latest,day.id,edits).days.find(d=>d.id===day.id)!.items;
     const review=await reviewScenario(s.latest,s.life,s.context,{status:'ready',items,summary:'Save reviewed visit times'},comparisonLookup(),signal);
     if(review.status!=='ready'||review.block)throw Error(review.status==='unavailable'?review.reason:review.block!);
     signal.throwIfAborted();
     let rollback:Undo|undefined;
     updateItinerary(window.localStorage,plan.id,latest=>{
      const {life,context,ledger}=freshContext(latest,selection);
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
  {scenario==='walk'&&!walkResult&&<div className="ww-walk-setup">
    <p>Bookings and the first and last stops stay fixed.</p>
    {cached&&<><p className="ww-small">Last checked walk: {km(cached.metres)} · {min(cached.seconds)}</p>{'geoapify' in cached&&<GeoapifyAttribution/>}</>}
   {!!flexible.length&&<details className="ww-walk-detail"><summary>Keep other stops fixed <span className="ww-small">(optional)</span></summary>
    <ScrollablePanel label="Stops you can keep fixed" initialItems={4} mobileOnly><div className="ww-what-if-stops">{flexible.map(item=><label data-scroll-item key={item.id}>
     <input type="checkbox" checked={locked.includes(item.id)} onChange={()=>{setLocked(old=>old.includes(item.id)?old.filter(id=>id!==item.id):[...old,item.id]);clear();}}/>
     <span>{item.title} <small>{item.time}</small></span>
    </label>)}</div></ScrollablePanel>
   </details>}
   <div className="ww-what-if-actions">
    {!walking&&<ActionButton variant="primary" disabled={sample} onClick={preview}>Compare this day</ActionButton>}
    {walking&&<ActionButton onClick={()=>{clear();setStatus('Comparison cancelled. Your plan is unchanged.');}}>Cancel comparison</ActionButton>}
   </div>
  </div>}
  {walkDailyLimit&&<p className="ww-what-if-note" role="status">{backupLimitText}</p>}
  {walking&&<p role="status">Checking walking routes…</p>}
  {visible&&walkResult&&<div className="ww-what-if-comparison" ref={resultRef} tabIndex={-1} role="region" aria-label="Walking comparison">
   <h4>{pipSuggestion}</h4>
   {walkResult.status==='ready'&&comparison&&<WalkComparison review={walkResult} items={comparison.items} city={plan.destination} currency={plan.currency} fixed={comparison.fixed}
    draftPreview={Object.keys(draft).length>0||!!comparison.estimated} stay={stay} onApply={()=>apply(walkResult)} onKeep={()=>{clear();setStatus('Original plan kept.');scenarioTitle.current?.focus();}}/>}
   {walkResult.status==='unavailable'&&<><h3>Keep the current walk for now</h3><p>{walkResult.reason==='select-stops'||walkResult.reason==='accommodation'?walkUnavailable[walkResult.reason]:'I couldn’t verify a shorter walk without risking your plans.'} Your plan is unchanged.</p>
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
   <div className="ww-what-if-actions"><ActionButton onClick={showHelp}>Review schedule details</ActionButton>{walkResult.status==='unavailable'&&walkResult.reason==='coverage'&&<ActionButton onClick={preview}>Retry route check</ActionButton>}{!!flexible.length&&<ActionButton onClick={clear}>Change which stops stay fixed</ActionButton>}</div>
  </div>}
  {!sample&&visible&&scenario&&scenario!=='walk'&&<ScenarioStage key={scenario+':'+day.id+':'+JSON.stringify([day.items.map(i=>[i.time,i.place]),draft,accommodationStamp])} plan={plan} day={day} date={date} kind={scenario} userLocks={locked} draft={draft} staySelection={staySelection} openHelp={showHelp} helpVisible={helpVisible}
    onKeep={()=>{clear();setScenario(null);setStatus('Original plan kept.');}} onApplied={rollback=>{setDraft({});setUndo(rollback);setScenario(null);setStatus('My Plan is updated. Your fixed activities and payments stayed the same.');scenarioTitle.current?.focus();}}/>}
  {!sample&&!scenario&&later.length>0&&<LaterStops stops={later} actions={id=>{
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
  {!sample&&!scenario&&hidden.length>0&&<details className="ww-walk-detail"><summary>Skipped places</summary>
   <ChoiceList label="Skipped places list">{hidden.map(row=><ActionButton data-scroll-item key={row.stop.id} onClick={()=>restoreLater(row.stop.id)}>Keep for later: {row.stop.title}</ActionButton>)}</ChoiceList>
  </details>}
  {undo?.selection.dayId===day.id&&<div className="ww-what-if-actions"><ActionButton onClick={restore}>Undo last change</ActionButton></div>}
  {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}
