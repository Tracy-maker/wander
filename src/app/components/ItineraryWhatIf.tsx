import {useEffect,useRef,useState} from 'react';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {coordinate} from '../../utils/mapData.mjs';
import {favoriteTripCity,withLegacyEventDates} from '../../utils/itineraryFavorites';
import {destinationSavedEvents} from '../../utils/itineraryDestination';
import {inspectTripCopy,readItineraries,tripDate,updateItinerary} from '../../utils/pipItinerary.mjs';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {parseStoredTrip,STORAGE} from '../../utils/tripPlan.mjs';
import {lifecycleKey,readTripLifecycleForWrite} from '../../utils/tripLifecycle.mjs';
import {simulateDay,confirmSimulation,undoSimulation} from '../../utils/whatIfSimulation';
import type {Scenario,SimulationContext} from '../../utils/whatIfSimulation';
import {destinationClock} from './TripAdjustment';
import {simulateWalkLess,confirmWalkLess,undoWalkLess} from '../../utils/walkLessSimulation';
import type {WalkLessResult,WalkMetric} from '../../utils/walkLessSimulation';
import {walkNetworkLookup} from '../../utils/walkingNetworkEvidence';
import './what-if-workspace.css';

const options=[
 ['sleep-more','Sleep More','Start at 10:00 am or later.'],
 ['slow-down','Slow Down','Leave 30 minutes between scheduled activities.'],
 ['rainy-day','Rainy Day','Find verified places to go indoors.'],
 ['save-money','Save Money','Compare prices in the same currency.'],
 ['walk-less','Walk Less','Compare a few stop orders using the walking network.'],
 ['surprise-me','Surprise Me','Find a verified alternative in this destination.'],
] as const satisfies readonly (readonly [Scenario,string,string])[];
const evidence:Readonly<Record<string,string>>={
 'opening-hours':'verified opening hours',
 'verified-indoor-options':'verified indoor alternatives',
 'priced-alternatives':'verified prices for alternatives',
 'shared-fx-snapshot':'one reliable exchange-rate snapshot',
 'verified-network-walking-routes':'verified walking routes',
 'verified-destination-alternatives':'verified alternatives in this destination',
 'scheduled-activity-durations':'end times for the activities before your final stop',
};
const conflict={
 'invalid-selection':'This day or set of preferences could not be compared.',
 'protected-day':'Only future days in trips that have not started can be compared. Previously reviewed days and open arrival days stay unchanged.',
 'uncertain-clock':'One or more stops need exact times before they can be compared.',
 'existing-conflict':'These activities overlap or are not in time order. Check their times in My Plan.',
 'protected-stop':'This change would move a fixed activity. Keep it, or try a different preference. Only mark an activity flexible if it is not booked.',
 'out-of-day':'The proposed shift would extend past the end of the day.',
};
type Result=ReturnType<typeof simulateDay>;
type Token=NonNullable<ReturnType<typeof confirmSimulation>>['undo'];
type WalkToken=NonNullable<ReturnType<typeof confirmWalkLess>>['undo'];
type Undo=({kind:'time';token:Token}|{kind:'walk';token:WalkToken})&{selection:SimulationContext};
type WalkReview=Extract<WalkLessResult,{status:'ready'}>;
const walkUnavailable={
 'protected-day':'Choose a future planning day that has not been reviewed. Fixed arrivals and past days stay unchanged.',
 'missing-pins':'Confirm a different map point for each stop before comparing the walking routes.',
 'uncertain-times':'Enter exact, non-overlapping times and end times for the stops before the last one so travel can be checked.',
 'select-stops':'This comparison supports four or five stops. Mark at least two consecutive middle stops with the same duration as flexible.',
 coverage:'The walking service could not verify all paths. No walking distance or savings were estimated.',
};
type Review=Extract<Result,{status:'ready'}>;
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

function WalkingMetrics({items}:{items:ReadonlyArray<readonly [string,WalkMetric]>}){
 return <div className="ww-walk-metrics">{items.map(([name,m])=><section key={name}>
  <h4>{name}</h4><p>{(m.metres/1000).toFixed(2)} km · about {Math.ceil(m.seconds/60)} min walking</p>
  {!m.fits&&<small>Does not fit the scheduled gaps.</small>}
 </section>)}</div>;
}

export default function ItineraryWhatIf({plan,initialDayId,sample}:{plan:SavedItinerary;initialDayId:string;sample:boolean}){
 const [selectedDay,setDay]=useState(initialDayId);
 const day=plan.days.find(d=>d.id===selectedDay)??plan.days[0];
 const [scenarios,setScenarios]=useState<Scenario[]>([]);
 const [movableIds,setMovable]=useState<string[]>([]);
 const [result,setResult]=useState<Result|null>(null);
 const [walkResult,setWalkResult]=useState<WalkLessResult|null>(null),[walking,setWalking]=useState(false);
 const pendingWalk=useRef<AbortController|null>(null);
 const [lookup]=useState(walkNetworkLookup);
 useEffect(()=>()=>pendingWalk.current?.abort(),[]);
 const [undo,setUndo]=useState<Undo|null>(null);
 const [status,setStatus]=useState('');
 const [error,setError]=useState('');
 const selection={dayId:day.id,movableIds};
 const available=()=>{
  try{return sample?null:freshContext(plan,selection);}
  catch{return null;}
 };
 const current=available();
 const eligible=current&&day.items.filter(item=>dayTimeSlot(item.time)&&
  coordinate(item.place?.latitude,item.place?.longitude)&&!current.context.lockedIds.includes(item.id)&&
  !current.life.visits.some(visit=>visit.id===item.id));
 const clear=()=>{pendingWalk.current?.abort();pendingWalk.current=null;setWalking(false);setWalkResult(null);setResult(null);setError('');setStatus('');};
 const walkOnly=scenarios.length===1&&scenarios[0]==='walk-less';
 const toggle=(scenario:Scenario)=>{
  setScenarios(old=>old.includes(scenario)?old.filter(s=>s!==scenario):[...old,scenario]);clear();
 };
 function preview(){
  if(sample)return;
  clear();
  try{
   inspectTripCopy(window.localStorage,plan.id);
   const latest=readItineraries().find(p=>p.id===plan.id);
   if(!latest)throw Error('This trip is no longer available on this device.');
   const {life,context}=freshContext(latest,selection);
   if(walkOnly){
    const controller=new AbortController();
    pendingWalk.current=controller;setWalking(true);
    const timer=window.setTimeout(()=>controller.abort(),65_000);
    void simulateWalkLess(latest,life,context,lookup,controller.signal)
     .then(review=>{if(pendingWalk.current===controller&&!controller.signal.aborted)setWalkResult(review);})
     .catch(()=>{if(pendingWalk.current===controller&&!controller.signal.aborted)setError('Walking routes could not be compared. No changes were saved.');})
     .finally(()=>{
      window.clearTimeout(timer);
      if(pendingWalk.current===controller){
       setWalking(false);pendingWalk.current=null;
       if(controller.signal.aborted)setError('This walking comparison timed out. No changes were saved.');
      }
     });
    return;
   }
   setResult(simulateDay(latest,life,context,{scenarios,startAtOrAfter:600,scheduledGap:30}));
  }catch(e){setError(e instanceof Error?e.message:'This day could not be checked.');}
 }
 function apply(review:Review){
  if(sample)return;
  try{
   let rollback:Undo|undefined;
   inspectTripCopy(window.localStorage,plan.id);
   updateItinerary(window.localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,selection);
    const change=confirmSimulation(latest,life,context,review,true);
    if(!change)throw Error('This trip or its locks changed. Compare the day again before applying.');
    rollback={kind:'time',token:change.undo,selection:context};return {days:change.days};
   });
   if(rollback)setUndo(rollback);
   clear();setStatus('Times updated for this day. Other trip details stayed the same.');
  }catch(e){setError(e instanceof Error?e.message:'No changes were saved.');}
 }
 function applyWalk(review:WalkReview){
  if(sample||!walkOnly)return;
  try{
   let rollback:Undo|undefined;
   inspectTripCopy(window.localStorage,plan.id);
   updateItinerary(window.localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,selection);
    const change=confirmWalkLess(latest,life,context,review,true);
    if(!change)throw Error('This comparison expired or the trip changed. Compare again before applying.');
    rollback={kind:'walk',token:change.undo,selection:context};return {days:change.days};
   });
   if(rollback)setUndo(rollback);
   clear();setStatus('Walking order updated. Fixed activities and other trip details stayed the same.');
  }catch(e){setError(e instanceof Error?e.message:'No changes were saved.');}
 }
 function restore(){
  if(sample||!undo)return;
  try{
   inspectTripCopy(window.localStorage,plan.id);
   updateItinerary(window.localStorage,plan.id,latest=>{
    const {life,context}=freshContext(latest,undo.selection);
    const change=undo.kind==='walk'?undoWalkLess(latest,life,context,undo.token,true):undoSimulation(latest,life,context,undo.token,true);
    if(!change)throw Error('The trip changed after this comparison. No changes were undone.');
    return {days:change.days};
   });
   setUndo(null);clear();setStatus(undo.kind==='walk'?'Original stop order restored.':'Original times restored.');
  }catch(e){setError(e instanceof Error?e.message:'The original times could not be restored.');}
 }
 return <section id="trip-workspace-what-if" className="ww-panel ww-workspace-card ww-workspace-what-if ww-what-if" aria-labelledby="trip-workspace-what-if-heading">
  <h2 id="trip-workspace-what-if-heading" data-workspace-heading tabIndex={-1}>What If</h2>
  <p>Compare a different version of one day. Only applying a comparison changes your plan.</p>
  {sample?<p>This sample is read-only. Open one of your trips to compare times.</p>:<>
   <label className="ww-what-if-day">Day to compare
    <select value={day.id} onChange={e=>{setDay(e.target.value);setMovable([]);clear();}}>
     {plan.days.map((d,i)=><option key={d.id} value={d.id}>Day {i+1} · {tripDate(plan.startDate,i)}</option>)}
    </select>
   </label>
   <fieldset><legend>What would you like to change?</legend>
    <div className="ww-what-if-options">{options.map(([id,label,description])=><label key={id}>
     <input type="checkbox" checked={scenarios.includes(id)} onChange={()=>toggle(id)} aria-describedby={'ww-what-if-option-'+id}/>
     <span><strong>{label}</strong><small id={'ww-what-if-option-'+id}>{description}{id==='walk-less'?' Use on its own.':['rainy-day','save-money','surprise-me'].includes(id)?' Needs more data.':''}</small></span>
    </label>)}</div>
   </fieldset>
   {(walkOnly||scenarios.some(s=>s==='sleep-more'||s==='slow-down'))&&<fieldset><legend>{walkOnly?'Which middle stops can swap?':'Which times can move?'}</legend>
    <p>{walkOnly?'Mark consecutive middle stops of the same duration. The first and last stops, reservations and anything unselected stay fixed.':'Everything stays fixed unless you select it here. Leave reservations and fixed plans unselected.'}</p>
    {!(walkOnly?eligible?.some(item=>day.items.indexOf(item)>0&&day.items.indexOf(item)<day.items.length-1):eligible?.length)?<p>No flexible stops with exact times and confirmed map points are available.</p>:
     <div className="ww-what-if-stops">{eligible?.filter(item=>!walkOnly||day.items.indexOf(item)>0&&day.items.indexOf(item)<day.items.length-1).map(item=><label key={item.id}>
      <input type="checkbox" checked={movableIds.includes(item.id)} onChange={()=>{
       setMovable(old=>old.includes(item.id)?old.filter(id=>id!==item.id):[...old,item.id]);clear();
      }}/>
      <span>{item.title} <small>{item.time}</small></span>
     </label>)}</div>}
   </fieldset>}
   <div className="ww-what-if-actions">
    <button type="button" className="ww-link-button" disabled={!scenarios.length||walking} onClick={preview}>Compare this day</button>
    {undo&&<button type="button" className="ww-secondary" onClick={restore}>Undo last change</button>}
   </div>
   {walking&&<p role="status">Checking the original and alternate walking paths…</p>}
   {walkResult&&<div className="ww-what-if-comparison" role="region" aria-label="Walking comparison" aria-live="polite">
    {walkResult.status==='ready'&&<>
     <h3>Compare walking routes</h3>
     <WalkingMetrics items={ [['Original plan',walkResult.original],['Simple swap',walkResult.simple],['Best checked order',walkResult.proposed]] }/>
     <p>About {Math.round(walkResult.original.metres-walkResult.proposed.metres)} m less walking. {walkResult.simple.fits&&walkResult.simple.metres===walkResult.proposed.metres&&walkResult.simple.seconds===walkResult.proposed.seconds?'The simple swap was as good as the best checked order.':'The best checked order balances distance and time within the available gaps.'}</p>
     <ul>{walkResult.changes.map(item=><li key={item.from}><strong>{item.title}</strong><span>Stop {item.from} → {item.to}</span><span>{item.before} → {item.after}</span></li>)}</ul>
     <small>{walkResult.checked} orders compared against the connected walking network. First and last stops, fixed activities and recorded payments stay unchanged. Opening hours and costs are unknown. Duration is an estimate, not a guarantee.</small>
     <div className="ww-what-if-actions">
      <button type="button" className="ww-link-button" onClick={()=>applyWalk(walkResult)}>Apply this walking order</button>
      <button type="button" className="ww-secondary" onClick={clear}>Keep original plan</button>
     </div>
    </>}
    {walkResult.status==='unavailable'&&<p>{walkUnavailable[walkResult.reason]} Your plan is unchanged.</p>}
    {walkResult.status==='unchanged'&&<>
     <h3>Compare walking routes</h3>
     <WalkingMetrics items={ [['Original plan',walkResult.original],['Best checked alternative',walkResult.alternative]] }/>
     <p>{walkResult.reason==='original-time-conflict'?'The original schedule does not leave enough walking time. Adjust the day’s times before comparing.':'None of the checked orders cut walking distance while keeping the available time gaps.'} Your plan is unchanged.</p>
     <small>{walkResult.checked} orders compared against the connected walking network. Walk times are estimates.</small>
    </>}
   </div>}
   {result&&<div className="ww-what-if-comparison" role="region" aria-label="Comparison" aria-live="polite">
    {result.status==='ready'&&<>
     <h3>Compare times</h3>
     <p>These are planned clock times, not a route check. Travel time, opening hours, prices and weather were not checked.</p>
     <ul>{result.changes.map(item=><li key={item.stopId}><strong>{item.title}</strong>
      <span>Original: {item.before}</span><span>Proposed: {item.after}</span>
      <small>{item.reason==='sleep-more'?'Later start':item.reason==='slow-down'?'More time between activities':'Keeps the day in order'}</small>
     </li>)}</ul>
     <div className="ww-what-if-actions">
      <button type="button" className="ww-link-button" onClick={()=>apply(result)}>Apply these times</button>
      <button type="button" className="ww-secondary" onClick={clear}>Keep original plan</button>
     </div>
    </>}
    {result.status==='unavailable'&&<p>Not enough verified data to compare these choices. Still needed: {result.missing.map(key=>evidence[key]??key).join(', ')}. Your plan is unchanged.</p>}
    {result.status==='conflict'&&<p>{conflict[result.reason]} {day.items.find(item=>item.id===result.stopId)?.title}</p>}
    {result.status==='unchanged'&&<p>Your plan already fits these choices. No times need to change.</p>}
   </div>}
   {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
  </>}
 </section>;
}
