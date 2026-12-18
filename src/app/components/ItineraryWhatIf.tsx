import {useEffect,useMemo,useRef,useState} from 'react';
import ItineraryMapCanvas from './ItineraryMapCanvas';
import {ActionButton} from '../design/ActionButton';
import {FiArrowLeft,FiArrowRight,FiMapPin,FiLock,FiMoon} from 'react-icons/fi';
import {coordinate} from '../../utils/mapData.mjs';
import {favoriteTripCity,withLegacyEventDates} from '../../utils/itineraryFavorites';
import {destinationSavedEvents} from '../../utils/itineraryDestination';
import {inspectTripCopy,readItineraries,tripDate,updateItinerary} from '../../utils/pipItinerary.mjs';
import type {EditableActivity,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {parseStoredTrip,STORAGE} from '../../utils/tripPlan.mjs';
import {lifecycleKey,readTripLifecycleForWrite} from '../../utils/tripLifecycle.mjs';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {simulateDay,type SimulationContext} from '../../utils/whatIfSimulation';
import {destinationClock} from './TripAdjustment';
import {simulateWalkLess,confirmWalkLess,undoWalkLess,flexibleWalkingStops} from '../../utils/walkLessSimulation';
import type {WalkLessResult,WalkMetric} from '../../utils/walkLessSimulation';
import {cachedWalkingDay,walkNetworkLookup} from '../../utils/walkingNetworkEvidence';
import './what-if-workspace.css';

type Undo={token:NonNullable<ReturnType<typeof confirmWalkLess>>['undo'];selection:SimulationContext};
type WalkReview=Extract<WalkLessResult,{status:'ready'}>;
const walkUnavailable={
 'protected-day':'Choose a future day in a trip you haven’t started.',
 'missing-pins':'A stop is missing a confirmed map location, or two stops have the same pin. Check the stops in My Plan.',
 'uncertain-times':'Some stops need a start and end time, or their times overlap. Check the schedule in My Plan.',
 'select-stops':'Walk Less currently works with four to eight stops. It needs two nearby activities it can swap without moving a fixed stop.',
 coverage:'The walking service could not verify all paths. No walking distance or savings were estimated.',
};
type Selection=Pick<SimulationContext,'dayId'|'movableIds'>;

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
 const {saved}=parseStoredTrip(window.localStorage.getItem(STORAGE)).trip;
 const legacy=withLegacyEventDates(plan,plan.days,destinationSavedEvents(favoriteTripCity(plan),saved));
 const lockedIds=legacy.flatMap(d=>d.items.filter(i=>i.eventListing||/^(?:event|tickets?|reservation|booking|appointment)$/i.test(i.category.trim())).map(i=>i.id));
 return {life,context:{...selection,localToday:destinationClock(zone).date,lockedIds}};
}

const sleepConflict={
 'invalid-selection':'Choose a valid starting time and day.',
 'protected-day':'Choose a future day in a trip you haven’t started.',
 'uncertain-clock':'The saved schedule or arrival time is incomplete.',
 'existing-conflict':'The saved activity times already overlap or are out of order.',
 'protected-stop':'That starting time would move a fixed or unselected activity.',
 'out-of-day':'The proposed times would extend beyond the end of this day.',
};

const sleepOffsets=[[30,'30 min'],[60,'1 hour'],[120,'2 hours']] as const;
const firstStart=(day:SavedItinerary['days'][number]|undefined)=>{
 const value=day?.items[0]?.time;
 return typeof value==='string'?dayTimeSlot(value)?.from:undefined;
};
const clockLabel=(value:number)=>[Math.floor(value/60),value%60].map(part=>String(part).padStart(2,'0')).join(':');

function SleepMorePreview({plan,day,visible}:{plan:SavedItinerary;day:SavedItinerary['days'][number];visible:boolean}){
 const [offset,setOffset]=useState<30|60|120|'custom'>(30),[custom,setCustom]=useState('');
 const [movable,setMovable]=useState<string[]>([]);
 const savedStart=firstStart(day);
 const supports=(delay:number)=>savedStart!==undefined&&savedStart+delay<1440;
 const target=offset==='custom'
  ?(/^([01]\d|2[0-3]):[0-5]\d$/.test(custom)?dayTimeSlot(custom)?.from:undefined)
  :supports(offset)?savedStart!+offset:undefined;
 const [preview,setPreview]=useState<ReturnType<typeof simulateDay>|null>(null),[notice,setNotice]=useState('');
 const timingResult=useRef<HTMLElement>(null);
 const ready=preview?.status==='ready';
 useEffect(()=>{if(preview)timingResult.current?.focus();},[preview]);
 useEffect(()=>{setPreview(null);setOffset(30);setCustom('');setMovable([]);setNotice('');},[day.id,visible]);
 const available=useMemo(()=>{
  if(!visible)return [];
  try{
   const {life,context}=freshContext(plan,{dayId:day.id,movableIds:[]});
   return day.items.filter(item=>!item.eventListing&&coordinate(item.place?.latitude,item.place?.longitude)&&
    !context.lockedIds.includes(item.id)&&!life.visits.some(visit=>visit.id===item.id));
  }catch{return [];}
 },[plan,day,visible]);
 function compare(){
  setPreview(null);setNotice('');
  if(target===undefined){setNotice('Choose a valid local start time.');return;}
  try{
   inspectTripCopy(window.localStorage,plan.id);
   const latest=readItineraries().find(item=>item.id===plan.id);
   if(!latest)throw Error('This trip is no longer available on this device.');
   if(offset!=='custom'&&firstStart(latest.days.find(other=>other.id===day.id))!==savedStart)
    throw Error('The saved start changed. Reopen this day before comparing.');
   const {life,context}=freshContext(latest,{dayId:day.id,movableIds:movable});
   setPreview(simulateDay(latest,life,context,{scenarios:['sleep-more'],startAtOrAfter:target}));
  }catch(e){setNotice(e instanceof Error?e.message:'Unable to compare this day.');}
 }
 return <div className="ww-what-if-stage">
  {!ready&&<>
  <p>Choose a later start and which stops can move.</p>
  <div className="ww-what-if-actions" role="group" aria-label="Start later by">
   {sleepOffsets.map(([delay,title])=><ActionButton key={delay} aria-pressed={offset===delay&&supports(delay)} disabled={!supports(delay)} onClick={()=>{setOffset(delay);setPreview(null);setNotice('');}}>{title}</ActionButton>)}
   <ActionButton aria-pressed={offset==='custom'} onClick={()=>{if(offset!=='custom'&&!custom&&target!==undefined)setCustom(clockLabel(target));setOffset('custom');setPreview(null);setNotice('');}}>Custom</ActionButton>
  </div>
  {offset==='custom'&&<label className="ww-what-if-day">Start no earlier than (local time)
   <input type="time" required value={custom} onChange={event=>{setCustom(event.target.value);setPreview(null);setNotice('');}}/>
  </label>}
  {target!==undefined?<p className="ww-small" role="status">Start no earlier than {clockLabel(target)} (destination local time).</p>:
   offset!=='custom'&&<p className="ww-small">No valid relative start is selected. Choose Custom to enter a local time.</p>}
  {available.length>0&&<fieldset className="ww-what-if-stops">
   <legend>Activities whose times can move in this comparison</legend>
   {available.map(item=><label key={item.id}><input type="checkbox" checked={movable.includes(item.id)} onChange={()=>{
    setMovable(old=>old.includes(item.id)?old.filter(id=>id!==item.id):[...old,item.id]);setPreview(null);setNotice('');
   }}/><span>{item.title} <small>{item.time}</small></span></label>)}
  </fieldset>}
  <div className="ww-what-if-actions"><ActionButton variant="primary" disabled={target===undefined} onClick={compare}>Preview a later start</ActionButton></div>
  </>}
  {notice&&<p role="status">{notice}</p>}
  {preview&&<section aria-label="Timing comparison" className="ww-what-if-stage ww-what-if-comparison" tabIndex={-1} ref={timingResult}>
   {preview.status==='ready'?<>
    <h4>Compare saved and suggested times</h4>
    <div className="ww-walk-metrics">{(['Original Plan','Suggested Plan'] as const).map((title,index)=><section key={title} className="ww-walk-card" data-proposed={index===1}>
     <h4>{title}</h4><ul>{preview.changes.map(change=><li key={change.stopId}>{change.title}: {index?change.after:change.before}</li>)}</ul>
    </section>)}</div>
    <p>Schedule preview only. My Plan is unchanged.</p>
    <div className="ww-what-if-actions"><ActionButton onClick={()=>{setPreview(null);setNotice('Preview cleared. My Plan is unchanged.');}}>Keep original</ActionButton>
     <ActionButton onClick={()=>setPreview(null)}>Change settings</ActionButton></div>
    <details className="ww-walk-detail"><summary>View details</summary>
     <ol>{preview.changes.map(change=><li key={change.stopId}>{change.title}: {change.before} → {change.after}</li>)}</ol>
     <p>Only changed times are listed. Stop order and all other details stay the same. Travel time, opening hours, prices and weather weren’t checked.</p>
    </details>
   </>:<p>{preview.status==='conflict'?sleepConflict[preview.reason]:preview.status==='unchanged'?'The saved start already meets your preference.':'There isn’t enough verified information for this comparison.'} My Plan is unchanged.</p>}
  </section>}
 </div>;
}

const dateLabel=new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const km=(metres:number)=>(metres/1000).toFixed(2)+' km';
const min=(seconds:number)=>Math.ceil(seconds/60)+' min';

function knownEstimates(items:EditableActivity[],currency:string){
 const amounts=items.flatMap(item=>typeof item.estimate==='number'&&Number.isFinite(item.estimate)&&item.estimate>=0?[item.estimate]:[]);
 if(!amounts.length)return 'Not recorded';
 const value=new Intl.NumberFormat('en-AU',{style:'currency',currency,currencyDisplay:'code'}).format(amounts.reduce((total,amount)=>total+amount,0));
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
  {details&&(items.length?<ol className="ww-walk-timeline" tabIndex={items.length>5?0:undefined} aria-label={title+' activity order'}>
   {items.map((item,index)=>{
    const previous=original?.findIndex(stop=>stop.id===item.id)??index;
    const changed=previous!==index;
    const isFixed=fixed.includes(item.id);
    return <li key={item.id} data-changed={changed}>
     <span className="ww-walk-index" aria-hidden="true">{index+1}</span>
     <div><strong>{item.title}</strong><small>{item.time||'Time not set'}{changed&&original?' · was '+original[previous].time:''}</small></div>
     {isFixed&&<span className="ww-walk-badge"><FiLock aria-hidden="true"/> Fixed</span>}
     {changed&&<span className="ww-walk-badge">Moved</span>}
    </li>;
   })}
  </ol>:<p>No activities planned for this day.</p>)}
 </section>;
}

function VerifiedWalkMap({items,metric,city}:{items:EditableActivity[];metric:WalkMetric;city:string}){
 const [selected,setSelected]=useState<string|null>(null);
 const stops=useMemo(()=>items.flatMap((item,index)=>{
  const point=coordinate(item.place?.latitude,item.place?.longitude);
  return point?[{id:item.id,index,title:item.title,point:[point.lat,point.lng] as [number,number]}]:[];
 }),[items]);
 const paths=useMemo(()=>metric.paths?.map(line=>({mode:'WALK',points:line.map(([lat,lng])=>[lat,lng] as [number,number])})),[metric.paths]);
 if(!paths?.length||stops.length!==items.length||!stops[0])return <p>Route shape not available.</p>;
 return <ItineraryMapCanvas
  comparisonPaths={paths} totalStops={stops.length} cityName={city} center={stops[0].point} stops={stops}
  selected={selected} onSelect={setSelected} view="map"/>;
}

function WalkComparison({review,items,city,currency,fixed,onApply,onKeep}:{review:WalkReview;items:EditableActivity[];city:string;currency:string;fixed:readonly string[];onApply:()=>void;onKeep:()=>void}){
 const [proposedMap,setProposedMap]=useState(false),[showDetails,setShowDetails]=useState(false),[showMap,setShowMap]=useState(false);
 const proposedItems=useMemo(()=>{
  const source=items.map((_,index)=>index);
  for(const change of review.changes)source[change.to-1]=change.from-1;
  return source.map((index,slot)=>index===slot?items[index]:{...items[index],time:items[slot].time});
 },[items,review]);
 const seconds=review.original.seconds-review.proposed.seconds;
 const displayedMinutes=Math.abs(Math.ceil(review.original.seconds/60)-Math.ceil(review.proposed.seconds/60));
 const changedTime=seconds===0?'Same walking time':(displayedMinutes?displayedMinutes+' min':'Less than a minute')+(seconds>0?' less walking time':' more walking time');
 return <>
  <h3>Compare walking routes</h3>
  <p className="ww-walk-gain"><strong>{km(review.original.metres-review.proposed.metres)} less walking</strong><span>{changedTime}</span></p>
  <div className="ww-walk-metrics">
   <WalkCard title="Original Plan" metric={review.original} items={items} currency={currency} fixed={fixed}/>
   <WalkCard title="Suggested Plan" metric={review.proposed} items={proposedItems} currency={currency} fixed={fixed} original={items} proposed/>
  </div>
  <p>All stops kept. The shorter route fits the time between stops.</p>
  <ol className="ww-walk-changes" aria-label="Suggested stop changes">
   {[...review.changes].sort((a,b)=>a.to-b.to).map(move=><li key={move.to}><strong>{move.to}. {move.title}</strong> <span>{move.before} → {move.after}</span></li>)}
  </ol>
 <div className="ww-what-if-actions">
  <ActionButton variant="primary" onClick={onApply}>Apply changes</ActionButton>
  <ActionButton onClick={onKeep}>Keep original</ActionButton>
 </div>
  {review.original.paths?.length&&review.proposed.paths?.length?<details className="ww-walk-detail" onToggle={event=>setShowMap(event.currentTarget.open)}>
   <summary>Compare on map</summary>
   {showMap&&<section className="ww-walk-map" aria-label="Compare routes on the map">
    <div className="ww-view-tabs ww-walk-map-switch" role="group" aria-label="Map plan">
     <button type="button" aria-pressed={!proposedMap} onClick={()=>setProposedMap(false)}>Original Plan</button>
     <button type="button" aria-pressed={proposedMap} onClick={()=>setProposedMap(true)}>Suggested Plan</button>
    </div>
    <VerifiedWalkMap key={String(proposedMap)} items={proposedMap?proposedItems:items} metric={proposedMap?review.proposed:review.original} city={city}/>
   </section>}
  </details>:null}
  <details className="ww-walk-detail" onToggle={event=>setShowDetails(event.currentTarget.open)}><summary>View details</summary>
   {showDetails&&<div className="ww-what-if-stage">
    <div className="ww-walk-metrics">
     <WalkCard title="Original Plan" metric={null} items={items} currency={currency} fixed={fixed} details/>
     <WalkCard title="Suggested Plan" metric={null} items={proposedItems} currency={currency} fixed={fixed} original={items} proposed details/>
    </div>
  <h4>What was checked?</h4>
   <p>{review.checked} orders checked against the walking network ({[...new Set([...review.original.sources,...review.proposed.sources])].join(', ')}). The first fully verified swap was {km(review.simple.metres)} and about {min(review.simple.seconds)} walking{review.simple.fits?'.':', but did not fit the schedule.'} This is the best checked option, not a guarantee of the shortest possible route.</p>
   {review.skipped>0&&<p>{review.skipped} {review.skipped===1?"alternative was":"alternatives were"} skipped because the walking service couldn’t verify every leg.</p>}
   <p>Opening hours and new prices are unverified. No estimates, payments or bookings were changed. Walking times are estimates.</p>
  </div>}
  </details>

 </>;
}

export default function ItineraryWhatIf({plan,dayId,onDayChange,sample,visible}:{plan:SavedItinerary;dayId:string;onDayChange:(index:number)=>void;sample:boolean;visible:boolean}){
 const dayIndex=Math.max(0,plan.days.findIndex(day=>day.id===dayId));
 const day=plan.days[dayIndex],date=tripDate(plan.startDate,dayIndex);
 const [scenario,setScenario]=useState<'walk'|'sleep'|null>(null);
 const scenarioTitle=useRef<HTMLHeadingElement>(null),returnFocus=useRef<'walk'|'sleep'|null>(null);
 const walkChoice=useRef<HTMLButtonElement>(null),sleepChoice=useRef<HTMLButtonElement>(null);
 const choose=(next:'walk'|'sleep')=>{returnFocus.current=next;setScenario(next);};
 useEffect(()=>{
  if(scenario)scenarioTitle.current?.focus();
  else if(returnFocus.current)(returnFocus.current==='walk'?walkChoice:sleepChoice).current?.focus();
 },[scenario]);
 const [locked,setLocked]=useState<string[]>([]);
 const [comparison,setComparison]=useState<{result:WalkLessResult;items:EditableActivity[];fixed:string[]}|null>(null),[walking,setWalking]=useState(false);
 const walkResult=comparison?.result;
 const [undo,setUndo]=useState<Undo|null>(null),[status,setStatus]=useState(''),[error,setError]=useState('');
 const pendingWalk=useRef<AbortController|null>(null);
 const resultRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(walkResult)resultRef.current?.focus();},[walkResult]);
 const [lookup]=useState(walkNetworkLookup);
 useEffect(()=>()=>pendingWalk.current?.abort(),[]);
 function clear(){
  pendingWalk.current?.abort();pendingWalk.current=null;
  setWalking(false);setComparison(null);setError('');setStatus('');
 }
 useEffect(()=>{
  pendingWalk.current?.abort();pendingWalk.current=null;
  setWalking(false);setComparison(null);setError('');setStatus('');
 },[dayId,visible]);
 const current=(()=>{
  try{return visible&&!sample?freshContext(plan,{dayId:day.id,movableIds:[]}):null;}
  catch{return null;}
 })();
 const flexible=current?flexibleWalkingStops(day.items,current.life,current.context.lockedIds):[];
 const selection={dayId:day.id,movableIds:flexible.filter(item=>!locked.includes(item.id)).map(item=>item.id)};
 const fixed=day.items.filter(item=>!selection.movableIds.includes(item.id)).map(item=>item.id);
 const points=day.items.map(item=>coordinate(item.place?.latitude,item.place?.longitude));
 const cached=visible&&points.every(Boolean)?cachedWalkingDay(points.map(point=>[point!.lat,point!.lng]),date):null;
 function preview(){
  if(sample||walking||pendingWalk.current)return;
  clear();
  try{
   inspectTripCopy(window.localStorage,plan.id);
   const latest=readItineraries().find(p=>p.id===plan.id);
   if(!latest)throw Error('This trip is no longer available on this device.');
   const {life,context}=freshContext(latest,selection);
   const controller=new AbortController();
   pendingWalk.current=controller;setWalking(true);
   const timer=window.setTimeout(()=>controller.abort(),65_000);
   void simulateWalkLess(latest,life,context,lookup,controller.signal)
    .then(review=>{if(pendingWalk.current===controller&&!controller.signal.aborted)setComparison({result:review,items:latest.days.find(candidate=>candidate.id===selection.dayId)?.items??[],fixed});})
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
  if(sample)return;
  try{
   let rollback:Undo|undefined;
   inspectTripCopy(window.localStorage,plan.id);
   updateItinerary(window.localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,selection);
    const change=confirmWalkLess(latest,life,context,review,true);
    if(!change)throw Error('This comparison expired or the trip changed. Compare again before applying.');
    rollback={token:change.undo,selection:context};return {days:change.days};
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
    const {life,context}=freshContext(latest,undo.selection);
    const change=undoWalkLess(latest,life,context,undo.token,true);
    if(!change)throw Error('The trip changed after this comparison. No changes were undone.');
    return {days:change.days};
   });
   setUndo(null);clear();setStatus('Original stop order restored.');
  }catch(e){setError(e instanceof Error?e.message:'The original stop order could not be restored.');}
 }
 return <section id="trip-workspace-what-if" hidden={!visible} className="ww-panel ww-workspace-card ww-workspace-what-if ww-what-if" aria-labelledby="trip-workspace-what-if-heading">
  <header className="ww-what-if-head">
   <div><h2 id="trip-workspace-what-if-heading" data-workspace-heading={visible?true:undefined} tabIndex={-1}>What If</h2>
    <p className="ww-small">{plan.destination} · <time dateTime={date}>{dateLabel.format(new Date(date+'T12:00:00Z'))}</time></p>
   </div>
  </header>
  {sample&&<p className="ww-what-if-note">This sample is read-only. Open one of your trips to try a comparison.</p>}
  {!scenario&&!sample&&<section className="ww-what-if-stage" aria-label="Choose a scenario">
   <h3>What would you like to change today?</h3>
   <div className="ww-what-if-scenarios">
    <button ref={walkChoice} type="button" onClick={()=>choose('walk')} className="ww-what-if-choice" aria-label="Walk Less">
     <FiMapPin aria-hidden="true"/><strong>Walk Less</strong><span>Find a shorter walk without dropping stops.</span><FiArrowRight aria-hidden="true"/>
    </button>
    <button ref={sleepChoice} type="button" onClick={()=>choose('sleep')} className="ww-what-if-choice" aria-label="Sleep More">
     <FiMoon aria-hidden="true"/><strong>Sleep More</strong><span>Preview a later start.</span><FiArrowRight aria-hidden="true"/>
    </button>
   </div>
  </section>}
  {scenario&&!sample&&<div className="ww-what-if-stage">
   <div className="ww-what-if-steps">
    <ActionButton onClick={()=>{clear();setScenario(null);}}><FiArrowLeft aria-hidden="true"/> Back to scenarios</ActionButton>
    <h3 ref={scenarioTitle} tabIndex={-1}>{scenario==='walk'?'Walk Less':'Sleep More'}</h3>
   </div>
   {!walkResult&&plan.days.length>1&&<label className="ww-what-if-day">Day to compare
    <select value={dayIndex} onChange={e=>{clear();onDayChange(Number(e.target.value));}}>
     {plan.days.map((d,i)=><option key={d.id} value={i}>Day {i+1} · {tripDate(plan.startDate,i)}</option>)}
    </select>
   </label>}
  </div>}
  {scenario==='walk'&&!walkResult&&<div className="ww-walk-setup">
    <p>Bookings and the first and last stops stay fixed.</p>
    {cached&&<p className="ww-small">Last checked walk: {km(cached.metres)} · {min(cached.seconds)}</p>}
   {!!flexible.length&&<details className="ww-walk-detail"><summary>Keep other stops fixed <span className="ww-small">(optional)</span></summary>
    <div className="ww-what-if-stops">{flexible.map(item=><label key={item.id}>
     <input type="checkbox" checked={locked.includes(item.id)} onChange={()=>{setLocked(old=>old.includes(item.id)?old.filter(id=>id!==item.id):[...old,item.id]);clear();}}/>
     <span>{item.title} <small>{item.time}</small></span>
    </label>)}</div>
   </details>}
   <div className="ww-what-if-actions">
    <ActionButton variant="primary" disabled={walking||sample} onClick={preview}>Compare this day</ActionButton>
    {walking&&<ActionButton onClick={()=>{clear();setStatus('Comparison cancelled. Your plan is unchanged.');}}>Cancel comparison</ActionButton>}
   </div>
  </div>}
  {walking&&<p role="status">Checking walking routes…</p>}
  {visible&&walkResult&&<div className="ww-what-if-comparison" ref={resultRef} tabIndex={-1} role="region" aria-label="Walking comparison">
   {walkResult.status==='ready'&&comparison&&<WalkComparison review={walkResult} items={comparison.items} city={plan.destination} currency={plan.currency} fixed={comparison.fixed}
    onApply={()=>apply(walkResult)} onKeep={()=>{clear();setStatus('Original plan kept.');scenarioTitle.current?.focus();}}/>}
   {walkResult.status==='unavailable'&&<><h3>No proposal for this day</h3><p>{walkUnavailable[walkResult.reason]} Your plan is unchanged.</p>
    <WalkCard title="Original Plan" metric={cached?{...cached,fits:true}:null} items={day.items} currency={plan.currency} fixed={fixed}/>
    <ActionButton onClick={()=>{clear();setStatus('Original plan kept.');scenarioTitle.current?.focus();}}>Keep original</ActionButton></>}
   {walkResult.status==='unchanged'&&<>
    <h3>Keep your original plan</h3>
    <p>{walkResult.reason==='original-time-conflict'?'Your original schedule doesn’t leave enough walking time. Try adjusting the times in My Plan.':'None of the checked orders cut walking distance while keeping the available time gaps.'}</p>
    {walkResult.skipped>0&&<p>Some alternatives couldn’t be verified and were left out.</p>}
    <div className="ww-walk-metrics"><WalkCard title="Original Plan" metric={walkResult.original} items={day.items} currency={plan.currency} fixed={fixed}/></div>
    <ActionButton onClick={()=>{clear();setStatus('Original plan kept.');scenarioTitle.current?.focus();}}>Keep original</ActionButton>
   </>}
  </div>}
  {!sample&&scenario==='sleep'&&<SleepMorePreview plan={plan} day={day} visible={visible}/>}
  {undo?.selection.dayId===day.id&&<div className="ww-what-if-actions"><ActionButton onClick={restore}>Undo last change</ActionButton></div>}
  {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}
