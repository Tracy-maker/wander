import {useEffect,useMemo,useRef,useState} from 'react';
import ItineraryMapCanvas from './ItineraryMapCanvas';
import {ActionButton} from '../design/ActionButton';
import {FiCloudRain,FiCoffee,FiGift,FiMapPin,FiSunrise,FiTag} from 'react-icons/fi';
import {coordinate} from '../../utils/mapData.mjs';
import {favoriteTripCity,withLegacyEventDates} from '../../utils/itineraryFavorites';
import {destinationSavedEvents} from '../../utils/itineraryDestination';
import {inspectTripCopy,readItineraries,tripDate,updateItinerary} from '../../utils/pipItinerary.mjs';
import type {EditableActivity,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {parseStoredTrip,STORAGE} from '../../utils/tripPlan.mjs';
import {lifecycleKey,readTripLifecycleForWrite} from '../../utils/tripLifecycle.mjs';
import type {SimulationContext} from '../../utils/whatIfSimulation';
import {destinationClock} from './TripAdjustment';
import {simulateWalkLess,confirmWalkLess,undoWalkLess,flexibleWalkingStops} from '../../utils/walkLessSimulation';
import type {WalkLessResult,WalkMetric} from '../../utils/walkLessSimulation';
import {walkNetworkLookup} from '../../utils/walkingNetworkEvidence';
import './what-if-workspace.css';

const options=[
 {id:'walk-less',label:'Walk Less',copy:'See if a different order means less walking.',Icon:FiMapPin},
 {id:'sleep-more',label:'Sleep More',copy:'Give the morning a slower start.',Icon:FiSunrise},
 {id:'slow-down',label:'Slow Down',copy:'Leave more room to breathe between stops.',Icon:FiCoffee},
 {id:'rainy-day',label:'Rainy Day',copy:'Find things to do out of the rain.',Icon:FiCloudRain},
 {id:'save-money',label:'Save Money',copy:'Try a day that costs a little less.',Icon:FiTag},
 {id:'surprise-me',label:'Surprise Me',copy:'Discover something that fits your trip.',Icon:FiGift},
] as const;
type Undo={token:NonNullable<ReturnType<typeof confirmWalkLess>>['undo'];selection:SimulationContext};
type WalkReview=Extract<WalkLessResult,{status:'ready'}>;
const walkUnavailable={
 'protected-day':'Choose a future day in a trip you haven’t started.',
 'missing-pins':'A stop is missing a confirmed map location, or two stops have the same pin. Check the stops in My Plan.',
 'uncertain-times':'Some stops need a start and end time, or their times overlap. Check the schedule in My Plan.',
 'select-stops':'Walk Less currently works with four or five stops. It needs two nearby slots in the schedule that can trade places without moving a fixed stop.',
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

const dateLabel=new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const km=(metres:number)=>(metres/1000).toFixed(2)+' km';
const min=(seconds:number)=>Math.ceil(seconds/60)+' min';

function WalkCard({title,metric,stops,proposed=false}:{title:string;metric:WalkMetric;stops:number;proposed?:boolean}){
 return <section className="ww-walk-card" data-proposed={proposed}>
  <h4>{title}</h4>
  <dl><div><dt>Walking distance</dt><dd>{km(metric.metres)}</dd></div>
   <div><dt>Estimated walking time</dt><dd>{min(metric.seconds)}</dd></div>
   <div><dt>Activities</dt><dd>{stops}</dd></div></dl>
  {!metric.fits&&<small>Not enough walking time between stops.</small>}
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

function WalkComparison({review,items,city,fixed,onApply,onKeep}:{review:WalkReview;items:EditableActivity[];city:string;fixed:number;onApply:()=>void;onKeep:()=>void}){
 const [showMap,setShowMap]=useState(false),[proposedMap,setProposedMap]=useState(false);
 const proposedItems=useMemo(()=>{
  const source=items.map((_,index)=>index);
  for(const change of review.changes)source[change.to-1]=change.from-1;
  return source.map(index=>items[index]);
 },[items,review]);
 const seconds=review.original.seconds-review.proposed.seconds;
 const changedTime=seconds===0?'Same walking time':(Math.abs(seconds)<60?'Less than a minute':min(Math.abs(seconds)))+(seconds>0?' less walking time':' more walking time');
 return <>
  <h3>Compare walking routes</h3>
  <p className="ww-walk-gain"><strong>{km(review.original.metres-review.proposed.metres)} less walking</strong><span>{changedTime}</span></p>
  <div className="ww-walk-metrics">
   <WalkCard title="Original Plan" metric={review.original} stops={items.length}/>
   <WalkCard title="Proposed Plan" metric={review.proposed} stops={items.length} proposed/>
  </div>
  <p>All activities kept. {fixed} fixed {fixed===1?'stop stays':'stops stay'} in place. The proposed route is shorter and fits the time between stops.</p>
  <p className="ww-small">Opening hours and costs weren’t checked.</p>
  <div className="ww-what-if-actions">
   <ActionButton variant="primary" onClick={onApply}>Apply this walking order</ActionButton>
   <ActionButton onClick={onKeep}>Keep original plan</ActionButton>
  </div>
  <details className="ww-walk-detail"><summary>What changes?</summary>
   <ul>{review.changes.map(item=><li key={item.from}><strong>{item.title}</strong><span>Stop {item.from} → {item.to}</span><span>{item.before} → {item.after}</span></li>)}</ul>
  </details>
  {review.original.paths?.length&&review.proposed.paths?.length?<details className="ww-walk-detail" onToggle={event=>setShowMap(event.currentTarget.open)}>
   <summary>Compare routes on the map</summary>
   {showMap&&<div className="ww-walk-map">
    <div className="ww-view-tabs ww-walk-map-switch" role="group" aria-label="Map plan">
     <button type="button" aria-pressed={!proposedMap} onClick={()=>setProposedMap(false)}>Original Plan</button>
     <button type="button" aria-pressed={proposedMap} onClick={()=>setProposedMap(true)}>Proposed Plan</button>
    </div>
    <VerifiedWalkMap key={String(proposedMap)} items={proposedMap?proposedItems:items} metric={proposedMap?review.proposed:review.original} city={city}/>
   </div>}
  </details>:null}
  <details className="ww-walk-detail"><summary>What was checked?</summary>
   <p>{review.checked} orders checked against the walking network ({[...new Set([...review.original.sources,...review.proposed.sources])].join(', ')}). A simple swap was {km(review.simple.metres)} and about {min(review.simple.seconds)} walking{review.simple.fits?'.':', but did not fit the schedule.'} This is the best checked option, not a guarantee of the shortest possible route.</p>
   <p>Opening hours and costs are unknown. No prices, payments or bookings were changed. Walking times are estimates.</p>
  </details>

 </>;
}

export default function ItineraryWhatIf({plan,dayId,onDayChange,sample,visible}:{plan:SavedItinerary;dayId:string;onDayChange:(index:number)=>void;sample:boolean;visible:boolean}){
 const dayIndex=Math.max(0,plan.days.findIndex(day=>day.id===dayId));
 const day=plan.days[dayIndex],date=tripDate(plan.startDate,dayIndex);
 const [walkSelected,setWalkSelected]=useState(false),[locked,setLocked]=useState<string[]>([]);
 const [comparison,setComparison]=useState<{result:WalkLessResult;items:EditableActivity[];fixed:number}|null>(null),[walking,setWalking]=useState(false);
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
  setWalking(false);setComparison(null);setError('');
 },[dayId,visible]);
 const current=(()=>{
  try{return visible&&!sample?freshContext(plan,{dayId:day.id,movableIds:[]}):null;}
  catch{return null;}
 })();
 const flexible=current?flexibleWalkingStops(day.items,current.life,current.context.lockedIds):[];
 const selection={dayId:day.id,movableIds:flexible.filter(item=>!locked.includes(item.id)).map(item=>item.id)};
 const fixedCount=day.items.length-selection.movableIds.length;
 function preview(){
  if(sample||!walkSelected||walking||pendingWalk.current)return;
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
    .then(review=>{if(pendingWalk.current===controller&&!controller.signal.aborted)setComparison({result:review,items:latest.days.find(candidate=>candidate.id===selection.dayId)?.items??[],fixed:fixedCount});})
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
  if(sample||!walkSelected)return;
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
   clear();setStatus('My Plan is updated. Your fixed activities and payments stayed the same.');
  }catch(e){setError(e instanceof Error?e.message:'No changes were saved.');}
 }
 function restore(){
  if(sample||!undo)return;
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
    <p className="ww-small">{plan.name} · {plan.destination} · <time dateTime={date}>{dateLabel.format(new Date(date+'T12:00:00Z'))}</time></p>
   </div>
   {!sample&&plan.days.length>1&&<label className="ww-what-if-day">Day to compare
    <select value={dayIndex} onChange={e=>{clear();onDayChange(Number(e.target.value));}}>
     {plan.days.map((d,i)=><option key={d.id} value={i}>Day {i+1} · {tripDate(plan.startDate,i)}</option>)}
    </select>
   </label>}
  </header>
  <p>Try a different version of the day you’ve planned. Nothing changes until you apply it.</p>
  {sample&&<p className="ww-what-if-note">This sample is read-only. Open one of your trips to try a comparison.</p>}
  <div className="ww-what-if-options" role="group" aria-label="What would you like to change?">
   {options.map(({id,label,copy,Icon})=>id==='walk-less'?<button type="button" key={id} aria-label={label} aria-pressed={walkSelected} disabled={sample}
    className="ww-scenario" onClick={()=>{clear();setWalkSelected(value=>!value);}}>
     <Icon aria-hidden="true"/><strong>{label}</strong><small>{copy}</small>
    </button>:<div key={id} className="ww-scenario ww-scenario-soon" aria-label={label+' · Not available yet'}>
     <Icon aria-hidden="true"/><strong>{label}</strong><small>{copy}</small><span className="ww-scenario-status">Not available yet</span>
    </div>)}
  </div>
  {walkSelected&&!sample&&<div className="ww-walk-setup">
   <p>Bookings and your first and last stops stay put.</p>
   {!!flexible.length&&<details className="ww-walk-detail"><summary>Keep other stops fixed <span className="ww-small">(optional)</span></summary>
    <div className="ww-what-if-stops">{flexible.map(item=><label key={item.id}>
     <input type="checkbox" checked={locked.includes(item.id)} onChange={()=>{setLocked(old=>old.includes(item.id)?old.filter(id=>id!==item.id):[...old,item.id]);clear();}}/>
     <span>{item.title} <small>{item.time}</small></span>
    </label>)}</div>
   </details>}
   <div className="ww-what-if-actions">
    <ActionButton variant="primary" disabled={walking} onClick={preview}>Compare this day</ActionButton>
    {walking&&<ActionButton onClick={()=>{clear();setStatus('Comparison cancelled. Your plan is unchanged.');}}>Cancel comparison</ActionButton>}
   </div>
  </div>}
  {walking&&<p role="status">Checking walking routes…</p>}
  {visible&&walkResult&&<div className="ww-what-if-comparison" ref={resultRef} tabIndex={-1} role="region" aria-label="Walking comparison">
   {walkResult.status==='ready'&&comparison&&<WalkComparison review={walkResult} items={comparison.items} city={plan.destination} fixed={comparison.fixed}
    onApply={()=>apply(walkResult)} onKeep={()=>{clear();setStatus('Original plan kept.');}}/>}
   {walkResult.status==='unavailable'&&<p>{walkUnavailable[walkResult.reason]} Your plan is unchanged.</p>}
   {walkResult.status==='unchanged'&&<>
    <h3>Keep your original plan</h3>
    <p>{walkResult.reason==='original-time-conflict'?'Your original schedule doesn’t leave enough walking time. Try adjusting the times in My Plan.':'None of the checked orders cut walking distance while keeping the available time gaps.'}</p>
    <div className="ww-walk-metrics"><WalkCard title="Original Plan" metric={walkResult.original} stops={day.items.length}/>
     <WalkCard title="Best checked alternative" metric={walkResult.alternative} stops={day.items.length}/></div>
   </>}
  </div>}
  {undo&&<div className="ww-what-if-actions"><ActionButton onClick={restore}>Undo last change</ActionButton></div>}
  {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}
