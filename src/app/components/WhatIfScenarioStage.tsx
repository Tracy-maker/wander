import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {journeyChanges} from '../../utils/whatIfPresentation';
// A single What If scenario's controls, comparison and explicit apply/keep workflow.
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import ScrollablePanel from './ScrollablePanel';
import {ActionButton} from '../design/ActionButton';
import {LaterStops,pipSuggestion,SuggestedDay,SuggestedLayout} from './WhatIfRecommendation';
import {ScenarioComparison} from './WhatIfComparison';
import {whatIfWeather,weatherScenarios,type WeatherConditionId,type WhatIfWeather} from '../../utils/whatIfWeather';
import {isUnpinnedMealSlot,mealDetourNote} from '../../utils/whatIfMealWindows';
import {suggestTimes,timeIssues,withDraftTimes,type TimeEdits} from '../../utils/whatIfTimeDraft';
import {favoriteTripCity} from '../../utils/itineraryFavorites';
import {updateItinerary,type SavedItinerary} from '../../utils/pipItinerary.mjs';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {whatIfStopStarted} from '../../utils/whatIfDay';
import {proposeSleepAdjustment,proposeLessTimeWithStay} from '../../utils/whatIfTiming';
import {stayEstimateLabels} from '../../utils/whatIfStayEvidence';
import {proposeSkip} from '../../utils/whatIfStops';
import {proposeVerifiedRain} from '../../utils/whatIfRainPlaces';
import {eligibleSpendLessStops,proposeSpendLess,savedSpendLessChoices} from '../../utils/whatIfBudget';
import {reviewScenario,confirmScenario,type ReadyReview,type ScenarioReview} from '../../utils/whatIfReview';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {inTripForecastWindow} from '../../utils/tripWeather';
import {decisionRainForecast,stopWeatherSetting} from '../../utils/tripDecisionEvidence';
import {backupLimitText} from '../../utils/walkingNetworkEvidence';
import {lastEnd,clockLabel,amountLabel} from '../../utils/whatIfPresentation';
import {comparisonLookup,freshContext,readForReview,type Selection,type StaySelection,type Undo} from '../../utils/whatIfContext';
import {deferredStamp,withDeferredStops} from '../../utils/whatIfDeferred';
type Applied=(undo:Undo)=>void;

const sleepOffsets=[[30,'30 min'],[60,'1 hour'],[120,'2 hours']] as const;
type Request={type:'rain';outdoor?:string;override?:WeatherConditionId}|{type:'sleep';minute?:number;delay?:number}|{type:'time';minute:number}|{type:'skip';id:string}|{type:'spend';target:number;confirmed?:{id:string;amount:number}};
const isOpenMeal=isUnpinnedMealSlot;
export function ChoiceList({label,children}:{label:string;children:ReactNode}){
 return <ScrollablePanel label={label} initialItems={5} mobileItems={4} compactOnMobile><div className="ww-what-if-choices">{children}</div></ScrollablePanel>;
}
export function ScenarioStage({plan,day,date,kind,onApplied,onKeep,userLocks,draft,openHelp,helpVisible,staySelection,autoPreview=true}: {
 plan:SavedItinerary;day:SavedItinerary['days'][number];date:string;kind:'rain'|'sleep'|'spend'|'time'|'skip';onApplied:Applied;onKeep:()=>void;userLocks:readonly string[];draft:TimeEdits;openHelp:()=>void;helpVisible:boolean;staySelection:StaySelection;autoPreview?:boolean;
}){
 const localStorage=workspaceLocalStorage();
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
  try{return freshContext(plan,{dayId:day.id,movableIds:[],userLocks,...staySelection},localStorage);}catch{return null;}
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
   const s=readForReview(plan,{dayId:day.id,movableIds:[],userLocks,...staySelection},localStorage);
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
  if(kind==='rain'&&autoPreview)void compare({type:'rain'},true);
  if(kind==='spend'&&hasSavedPrices){
   const smallest=Math.min(...savedPrices.map(price=>price.amount));
   setTarget(String(smallest));if(autoPreview)void compare({type:'spend',target:smallest},true);
  }
  if(kind==='time'){
   const anchor=end??working.reduce((latest,stop)=>Math.max(latest,dayTimeSlot(stop.time)?.until??0),0);
   const limit=anchor>=660?anchor-60:1080;
   const first=working.map(stop=>dayTimeSlot(stop.time)?.from).find(minute=>minute!==undefined);
   if(working.length>=2&&(first===undefined||limit>first)&&(base?.context.localToday!==date||limit>(base.context.localMinute??0))){
    setCustom(clockLabel(limit));if(autoPreview)void compare({type:'time',minute:limit},true);
   }
  }
 },[kind]);
 function apply(review:ReadyReview){
  const checked=proof.current;
  if(!checked||checked.draftOnly)return;
  try{
   const {raw,ledger}=readForReview(plan,checked.selection,localStorage);
   if(checked.raw!==raw||checked.ledger!==ledger)throw Error('The trip or spending records changed. Compare again before applying.');
   let rollback:Undo|undefined;
   updateItinerary(localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,checked.selection,localStorage);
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
 const deferred=result?.status==='ready'?result.original.filter(stop=>!result.suggested.some(item=>item.id===stop.id)).map(stop=>({stop,kind})):[];
 const changes=result?.status==='ready'?journeyChanges(result.original,result.suggested):null;
 const chooseOutdoor=kind==='rain'&&!severe&&!loading&&result?.status==='unavailable'&&rainCandidates.length>0;
 const hasForm=kind!=='rain'&&result?.status!=='ready'&&!loading;
 const targetValue=Number(target);
 const hotelEstimates=stayEstimateLabels(staySelection.stay);
 return <div className="ww-what-if-stage">
  {hasForm&&kind==='sleep'&&<>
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
     {[10,25,50].map(value=><ActionButton key={value} aria-pressed={target===String(value)} onClick={()=>{setTarget(String(value));if(hasSavedPrices)void compare({type:'spend',target:value});else clear();}}>{amountLabel(value,plan.currency)}</ActionButton>)}
    </div>
    <label className="ww-what-if-day">Savings goal ({plan.currency})<input type="number" min="0" inputMode="decimal" step="any" value={target} onChange={e=>{setTarget(e.target.value);clear();}}/></label>
    {hasSavedPrices&&<div className="ww-what-if-actions"><ActionButton variant="primary" disabled={!Number.isFinite(targetValue)||targetValue<=0} onClick={()=>void compare({type:'spend',target:targetValue})}>Preview savings</ActionButton></div>}
    <details>
    <summary>{hasSavedPrices?'Check another optional price':'No checked prices yet. Add one'}</summary>
    <label className="ww-what-if-day">Optional, unpaid stop with a price you’ve checked
     <select value={verified} onChange={e=>{setVerified(e.target.value);setCheckedPrice('');clear();}}>
      <option value="">Choose a stop</option>{eligible.map(item=><option key={item.id} value={item.id}>{item.title}{item.estimate!==null?' · '+amountLabel(item.estimate,plan.currency):''}</option>)}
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
    <p className="ww-small"><strong>{changes?.kept}</strong> kept · <strong>{changes?.changed.size}</strong> adjusted · <strong>{changes?.skipped.size}</strong> set aside{changes?.added.size?<> · <strong>{changes.added.size}</strong> added</>:null}</p>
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
    <ScenarioComparison review={result} city={plan.destination} kind={kind} currency={plan.currency}/>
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
