import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {buildBudgetAllocation} from '../../utils/budgetAllocation';
import type {StayDraft} from '../../utils/stayDraft';
import {useEffect,useMemo,useRef,useState} from 'react';
import ItineraryMapCanvas,{comparisonMapCamera,type ComparisonMapCamera,type Stop} from './ItineraryMapCanvas';
import {isPinOutsideTripCity} from '../../utils/itineraryDestination';
import {checkParallelRoutes,parallelWalkTrace,parallelLegKey,type ParallelRouteTrace} from '../../utils/parallelRouteEvidence';
import type {RouteMode} from '../../utils/routeDirections';
import {ActionButton} from '../design/ActionButton';
import GeoapifyAttribution from './GeoapifyAttribution';
import {coordinate} from '../../utils/mapData.mjs';
import {dayTimeSlot} from '../../utils/tripClockTime';
import type {EditableActivity,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {proposeSpendLess,whatIfActualBudget} from '../../utils/whatIfBudget';
import {proposeLessTime,proposeSleepAdjustment} from '../../utils/whatIfTiming';
import {proposeRain,proposeSkip} from '../../utils/whatIfStops';
import {whatIfWeather,weatherScenarios,type WeatherConditionId} from '../../utils/whatIfWeather';
import {favoriteTripCity} from '../../utils/itineraryFavorites';
import {comparisonLookup,readForReview,type StaySelection} from '../../utils/whatIfContext';
import {reviewScenario,type ReadyReview,type ScenarioProposal} from '../../utils/whatIfReview';
import {amountLabel,km,lastEnd,min,journeyChanges,savedEstimateLabel} from '../../utils/whatIfPresentation';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';
import {mealDetourNote} from '../../utils/whatIfMealWindows';
import type {WalkLeg,WalkLookup} from '../../utils/walkLessSimulation';

type Kind='budget'|'time'|'weather'|'start'|'closure';
type Ideas={kind:Kind;saving:string;finish:string;weather:WeatherConditionId;delay:string;walk:string;stop:string};
type Day=SavedItinerary['days'][number];
const controlStyle={width:"100%",minWidth:0,border:"1px solid var(--ww-line)",borderRadius:".5rem",paddingInline:".55rem",background:"#fffdf7",color:"var(--ww-dark)"};
const settings={budget:'Spend less',time:'Finish earlier',weather:'Change the weather',start:'Start later',closure:'Attraction closed (hypothetical)'} as const;
const modeLabels={walk:'Walking',car:'Driving',transit:'Public transport'} as const;
const emptyPaths:[]= [];
const mappedStops=(items:EditableActivity[],city:ReturnType<typeof favoriteTripCity>)=>items.flatMap<Stop>((item,index)=>{
 const pin=coordinate(item.place?.latitude,item.place?.longitude);
 return pin&&!isPinOutsideTripCity(city,item.place)?[{id:item.id,index,title:item.title,point:[pin.lat,pin.lng]}]:[];
});
function JourneyColumn({alternative,active,mountMap,items,known,changes,trace,allowance,camera,currency,alreadyStarted,city,mode}:{
 alternative:boolean;active:boolean;mountMap:boolean;items:EditableActivity[];known:boolean;changes:ReturnType<typeof journeyChanges>;trace?:ParallelRouteTrace|null;
 allowance:number;camera:ComparisonMapCamera|null;currency:string;alreadyStarted:boolean;city:ReturnType<typeof favoriteTripCity>;mode:RouteMode;
}){
 const stops=mappedStops(items,city),[selected,setSelected]=useState<string|null>(null);
 const allowanceSet=Number.isFinite(allowance)&&allowance>0;
 const checked=trace&&trace.checked>0;
 return <section className="ww-walk-card" data-active={active} data-proposed={alternative}>
  <h4>{alternative?'Alternative Journey':'Original Journey'}</h4>
  <div className="ww-parallel-map">
   {camera&&mountMap?<ItineraryMapCanvas comparisonCamera={camera} comparisonPaths={trace?.paths??emptyPaths} totalStops={items.length} cityName={city?.name??'Journey'} center={camera.center} stops={stops} selected={selected} onSelect={setSelected} view="map"/>:mountMap?<p>No confirmed map locations yet. Saved activities are still listed below.</p>:null}
  </div>
  {selected&&stops.some(stop=>stop.id===selected)&&<p className="ww-small" role="status">{stops.find(stop=>stop.id===selected)?.title}</p>}
  <p className="ww-small">{!known?'Choose an idea to see a second journey.':checked?(trace!.seconds===null?'Some connections checked; remaining route not verified.':(alreadyStarted?'Remaining route checked':modeLabels[mode]+' route checked')):'Saved pins · route not checked'}</p>
  {trace?.independentTransit&&<p className="ww-small">Independent transport estimates, not a confirmed connected timetable.</p>}
  {trace&&trace.expected>0&&trace.checked<trace.expected&&<p className="ww-small">{trace.checked} of {trace.expected} connections checked. No line is drawn for a missing connection.</p>}
  {trace&&trace.expected>0&&trace.checked===0&&<p className="ww-small">Route unavailable for this journey. Map and saved stops remain available.</p>}
  {known&&stops.length<items.length&&<p className="ww-small">{items.length-stops.length} stop(s) without a confirmed location remain in the schedule.</p>}
  <dl>
   <div><dt>Activities</dt><dd>{known?items.length:'—'}</dd></div>
   <div><dt>Travel time · {modeLabels[mode].toLowerCase()}</dt><dd>{trace?.seconds!=null?min(trace.seconds)+' estimated':'Not verified'}</dd></div>
   <div><dt>{mode==='walk'?'Walking distance':'Travel distance'}</dt><dd>{trace?.metres!=null?km(trace.metres):'Not verified'}</dd></div>
   <div><dt>Saved cost estimates</dt><dd>{known?savedEstimateLabel(items,currency,' + '):'—'}</dd></div>
  </dl>
  {mode==='walk'&&trace?.seconds!=null&&allowanceSet&&<p className="ww-small">{Math.ceil(trace.seconds/60)>allowance?'Over':'Within'} your {allowance}-min walking limit{alreadyStarted?' for the remaining route':''}.</p>}
  {known&&items.length>0&&<ol className="ww-walk-timeline" aria-label={alternative?'Alternative itinerary':'Original itinerary'}>
   {items.map((item,index)=><li key={item.id} data-changed={changes.changed.has(item.id)||changes.added.has(item.id)||!alternative&&changes.skipped.has(item.id)}>
    <span aria-hidden="true" className="ww-walk-index">{index+1}</span>
    <div><strong>{item.title}</strong><small>{item.time||'Time not set'}</small></div>
    <span className="ww-walk-badge">{changes.skipped.has(item.id)?'Set aside':changes.added.has(item.id)?'Added':changes.changed.has(item.id)?'Adjusted':'Kept'}</span>
   </li>)}
  </ol>}
 </section>;
}

export default function WhatIfParallelJourney({plan,day,date,dayIndex,onDayChange,staySelection,stayEstimates,userLocks,onBack,onOpenScenario}:{
 plan:SavedItinerary;day:Day;date:string;dayIndex:number;onDayChange:(index:number)=>void;staySelection:StaySelection;stayEstimates?:readonly StayDraft[];userLocks:readonly string[];
 onBack:()=>void;onOpenScenario:(scenario:'spend'|'time'|'rain'|'sleep'|'walk'|'skip')=>void;
}){
 const localStorage=workspaceLocalStorage();
 const [ideas,setIdeas]=useState<Ideas>({kind:'budget',saving:'',finish:'',weather:'rain',delay:'30',walk:'',stop:''});
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus();},[]);
 const [side,setSide]=useState<'original'|'alternative'>('alternative');
 const [validated,setValidated]=useState<{review:ReadyReview;mode:RouteMode;before:ParallelRouteTrace;after:ParallelRouteTrace}|null>(null);
 const [mode,setMode]=useState<RouteMode>('walk');
 const [narrow,setNarrow]=useState(()=>window.matchMedia('(max-width:620px)').matches);
 useEffect(()=>{const media=window.matchMedia('(max-width:620px)'),read=()=>setNarrow(media.matches);media.addEventListener('change',read);return()=>media.removeEventListener('change',read);},[]);
 const [routeStatus,setRouteStatus]=useState('');
 const [pending,setPending]=useState(false);
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>()=>{const active=controller.current;controller.current=null;active?.abort();},[]);
 const snapshot=()=>{
  const current=readForReview(plan,{dayId:day.id,movableIds:[],userLocks,...staySelection},localStorage);
  const original=current.latest.days.find(value=>value.id===day.id);
  if(!original||JSON.stringify(original)!==JSON.stringify(day))throw Error('This day changed. Reopen it to compare the current plan.');
  return {...current,context:{...current.context,movableIds:day.items.filter(item=>!current.context.lockedIds.includes(item.id)).map(item=>item.id)}};
 };
 const propose=(value:ReturnType<typeof snapshot>):ScenarioProposal|null=>{
  const {latest,life,context,expenses}=value;
  const city=favoriteTripCity(latest);
  if(ideas.kind==='budget')return Number(ideas.saving)>0&&Number.isFinite(Number(ideas.saving))?proposeSpendLess(latest,life,context,Number(ideas.saving),{expenses}):null;
  if(ideas.kind==='closure')return ideas.stop?proposeSkip(latest,life,context,ideas.stop,expenses):null;
  if(ideas.kind==='time'){
   const finish=dayTimeSlot(ideas.finish)?.from;
   const proposal=finish===undefined?null:proposeLessTime(latest,life,context,finish);
   return proposal?.status==='ready'?{...proposal,finishBy:finish}:proposal;
  }
  if(ideas.kind==='start'){
   const first=day.items.find(item=>!context.lockedIds.includes(item.id));
   const start=first&&dayTimeSlot(first.time)?.from;
   return start===undefined?{status:'unavailable',reason:'Set a time for a flexible stop first.'}:proposeSleepAdjustment(latest,life,context,start+Number(ideas.delay));
  }
  const weather=whatIfWeather(city,date,null,new Date(),ideas.weather);
  if(weather.risk===3)return {status:'unavailable',reason:'Pause affected travel. Check official warnings and closures before deciding what to do.'};
  return proposeRain(latest,life,context,{expenses});
 };
 let proposal:ScenarioProposal|null=null;
 let current:ReturnType<typeof snapshot>|null=null;
 try{current=snapshot();proposal=propose(current);}catch(error){proposal={status:'unavailable',reason:error instanceof Error?error.message:'The saved day could not be checked.'};}
 const budget=current?whatIfActualBudget(current.latest,current.expenses,current.context.localToday):null;
 const alt=proposal?.status==='ready'?proposal.items:null;
 const costComparison=current&&alt?{
  before:buildBudgetAllocation(current.latest,current.expenses,stayEstimates??null,undefined,current.context.localToday,current.latest.id),
  after:buildBudgetAllocation({...current.latest,days:current.latest.days.map(d=>d.id===day.id?{...d,items:alt}:d)},current.expenses,stayEstimates??null,undefined,current.context.localToday,current.latest.id)
 }:null;
 const active=validated?.mode===mode&&alt&&JSON.stringify(validated.review.original)===JSON.stringify(day.items)&&JSON.stringify(validated.review.suggested)===JSON.stringify(alt)?validated:null;
 const activeReview=active?.review;
 const changes=journeyChanges(day.items,alt??day.items);
 const city=favoriteTripCity(plan);
 // The same saved city, real pin union and verified path extents provide the
 // same geographical fit for both maps. No geocode/request on preview.
 const routePoints=[...mappedStops(day.items,city),...mappedStops(alt??[],city)].map(stop=>stop.point);
 const pathPoints=[...active?.before.paths??[],...active?.after.paths??[]].flatMap(path=>path.points);
 const bounds=[...routePoints,...pathPoints];
 const center=city?[city.lat,city.lng] as [number,number]:bounds[0]??null;
 const scaleKey=JSON.stringify([center,[...new Map(bounds.map(p=>[JSON.stringify(p),p])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1])]);
 const camera=useMemo(()=>{const [c,points]=JSON.parse(scaleKey);return c?comparisonMapCamera(c,points):null;},[scaleKey]);
 const weatherInfo=ideas.kind==='weather'?whatIfWeather(favoriteTripCity(plan),date,null,new Date(),ideas.weather):null;
 const isWeatherCompare=!!weatherInfo&&weatherInfo.risk<3;
 const status=routeStatus||(activeReview?(mode==='walk'?activeReview.block??'Walking route review complete.':modeLabels[mode]+' comparison complete. This does not change your saved travel mode or verify that the proposed schedule can be applied.'):'');
 const update=<K extends keyof Ideas>(field:K,value:Ideas[K])=>{
  controller.current?.abort();controller.current=null;setValidated(null);setRouteStatus('');setPending(false);
  setIdeas(previous=>({...previous,[field]:value}));
 };
 function changeMode(value:RouteMode){controller.current?.abort();controller.current=null;setPending(false);setValidated(null);setRouteStatus('');setMode(value);}
 async function checkRoutes(){
  if(controller.current)return;
  const run=new AbortController();
  controller.current=run;setPending(true);setRouteStatus('');setValidated(null);
  const timer=window.setTimeout(()=>run.abort(),60_000);
  try{
   const before=snapshot(),idea=propose(before);
   if(!idea||idea.status!=='ready')return;
   // The structural review and scenario protections are always preserved.
   // Drive and transit evidence is read-only and never becomes an apply token.
   const legs=new Map<string,WalkLeg|null>();
   const lookup=comparisonLookup(()=>{if(controller.current===run)setRouteStatus('Today’s backup routing limit was reached.');});
   const capture:WalkLookup=async(query,signal)=>{const value=await lookup(query,signal);legs.set(parallelLegKey(query.origin,query.destination),value);return value;};
   const review=await reviewScenario(mode==='walk'?{...before.latest,transport:'Walking'}:before.latest,before.life,before.context,idea,mode==='walk'?capture:async()=>null,run.signal);
   if(run.signal.aborted||controller.current!==run)return;
   if(review.status!=='ready'){setRouteStatus(review.reason);return;}
   const traces=mode==='walk'?[parallelWalkTrace(review.routeItems.before,review.before,legs),parallelWalkTrace(review.routeItems.after,review.after,legs)]:
    await checkParallelRoutes([review.routeItems.before,review.routeItems.after],date,mode,run.signal,message=>{if(controller.current===run)setRouteStatus(message);});
   if(run.signal.aborted||controller.current!==run)return;
   const now=snapshot();
   if(now.raw!==before.raw||now.ledger!==before.ledger||JSON.stringify(now.life)!==JSON.stringify(before.life))throw Error('The trip changed. Compare the current plan again.');
   setValidated({review,mode,before:traces[0],after:traces[1]});
  }catch(error){if(controller.current===run&&!run.signal.aborted)setRouteStatus(error instanceof Error?error.message:'The route could not be checked.');}
  finally{
   window.clearTimeout(timer);
   if(controller.current===run){controller.current=null;setPending(false);if(run.signal.aborted)setRouteStatus('The route check timed out. Your original plan is unchanged.');}
  }
 }
 return <section className="ww-what-if-stage ww-parallel" aria-label="Parallel journey comparison">
  <div className="ww-what-if-actions"><ActionButton onClick={onBack}>Back to scenarios</ActionButton></div>
  <h3 style={{fontSize:"1.2rem",fontWeight:700}} tabIndex={-1} ref={heading}>Parallel journeys</h3>
  <p>See how one change reshapes your day before you decide. Your saved plan stays as it is.</p>
  <div className="ww-parallel-settings" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,11rem),1fr))",gap:".65rem"}}>
   {plan.days.length>1&&<label className="ww-what-if-day">Day to compare<select style={controlStyle} value={dayIndex} onChange={event=>onDayChange(Number(event.target.value))}>{plan.days.map((item,index)=><option key={item.id} value={index}>Day {index+1}</option>)}</select></label>}
   <label className="ww-what-if-day">What would you change?<select style={controlStyle} value={ideas.kind} onChange={event=>update('kind',event.target.value as Kind)}>{Object.entries(settings).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   {ideas.kind==='budget'&&<label className="ww-what-if-day">Savings goal ({plan.currency})<input style={controlStyle} type="number" min="1" step="any" inputMode="decimal" placeholder="e.g. 25" value={ideas.saving} onChange={event=>update('saving',event.target.value)}/></label>}
   {ideas.kind==='time'&&<label className="ww-what-if-day">Finish the last stop by<input style={controlStyle} type="time" value={ideas.finish} onChange={event=>update('finish',event.target.value)}/></label>}
   {ideas.kind==='weather'&&<label className="ww-what-if-day">Simulate weather<select style={controlStyle} value={ideas.weather} onChange={event=>update('weather',event.target.value as WeatherConditionId)}>{weatherScenarios.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
   {ideas.kind==='start'&&<label className="ww-what-if-day">Start later by<select style={controlStyle} value={ideas.delay} onChange={event=>update('delay',event.target.value)}>{[30,60,120].map(value=><option key={value} value={value}>{value} minutes</option>)}</select></label>}
   <label className="ww-what-if-day">Walking limit (min, optional)<input style={controlStyle} type="number" inputMode="numeric" min="1" step="1" placeholder="e.g. 30" value={ideas.walk} onChange={event=>setIdeas(old=>({...old,walk:event.target.value}))}/></label>
  </div>
  {ideas.kind==='closure'&&<label className="ww-what-if-day">If this stop is closed<select value={ideas.stop} onChange={event=>update('stop',event.target.value)}><option value="">Select a stop</option>{day.items.filter(item=>current&&!current.context.lockedIds.includes(item.id)).map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
  {ideas.kind==='closure'&&<p className="ww-small">Hypothetical scenario. We have not checked whether any attraction is actually closed. Booked, paid and already-started stops stay protected.</p>}
  <div className="ww-what-if-note" aria-live="polite">
   <strong>Pip’s suggestion</strong>
   <p>{proposal?.status==='ready'?proposal.summary:proposal?.reason??'Enter a setting to see what could change.'}</p>
   {alt&&<p>{changes.kept} kept · {changes.changed.size} adjusted · {changes.skipped.size} set aside{changes.added.size?' · '+changes.added.size+' added':''}.</p>}
   {budget&&budget.comparable>0&&<p className="ww-small">Budget {budget.remainingMinor<0?'over by':'remaining against recorded spending'}: {amountLabel(Math.abs(budget.remainingMinor)/10**currencyDecimals(budget.currency),budget.currency)} (unchanged for both journeys; excludes other currencies without conversion).</p>}
   {costComparison&&<div aria-label="Whole trip budget comparison" className="ww-small">
    <p><strong>Whole trip known estimates:</strong> {amountLabel(costComparison.before.known/10**currencyDecimals(plan.currency),plan.currency)} → {amountLabel(costComparison.after.known/10**currencyDecimals(plan.currency),plan.currency)}. Unknown prices are excluded; total is not a final forecast.</p>
    <p>Day {dayIndex+1} target: {amountLabel(costComparison.before.days[dayIndex].allocation/10**currencyDecimals(plan.currency),plan.currency)} → {amountLabel(costComparison.after.days[dayIndex].allocation/10**currencyDecimals(plan.currency),plan.currency)} · known estimates: {amountLabel(costComparison.before.days[dayIndex].fullKnown/10**currencyDecimals(plan.currency),plan.currency)} → {amountLabel(costComparison.after.days[dayIndex].fullKnown/10**currencyDecimals(plan.currency),plan.currency)}.</p>
    <p>Budget less known estimates: {amountLabel(costComparison.before.knownBalance/10**currencyDecimals(plan.currency),plan.currency)} → {amountLabel(costComparison.after.knownBalance/10**currencyDecimals(plan.currency),plan.currency)} · reserve target: {amountLabel(costComparison.before.reserve/10**currencyDecimals(plan.currency),plan.currency)} → {amountLabel(costComparison.after.reserve/10**currencyDecimals(plan.currency),plan.currency)}. Actual payments and the original plan are unchanged.</p>
   </div>}
   {weatherInfo&&<p className="ww-small">Simulation, not a forecast. {isWeatherCompare?'This preview only puts known flexible outdoor stops aside. ':''}<a href={weatherInfo.official.url} target="_blank" rel="noreferrer">{weatherInfo.official.label}</a></p>}
   {ideas.kind==='time'&&lastEnd(day.items)!==undefined&&<p className="ww-small">This cutoff is for visits, not hotel return or transport arrival.</p>}
  </div>
  <div className="ww-what-if-actions" role="group" aria-label="Travel mode">{(['walk','car','transit'] as const).map(value=><ActionButton key={value} aria-pressed={mode===value} onClick={()=>changeMode(value)}>{value==='walk'?'Walk':value==='car'?'Drive':'Transit'}</ActionButton>)}</div>
  {(alt?.length||pending)?<div className="ww-what-if-actions">
   {alt?.length&&!pending?<ActionButton onClick={()=>void checkRoutes()}>Check {modeLabels[mode].toLowerCase()} routes</ActionButton>:null}
   {pending&&<><span role="status">Checking {modeLabels[mode].toLowerCase()} routes…</span><ActionButton onClick={()=>{controller.current?.abort();controller.current=null;setPending(false);}}>Cancel check</ActionButton></>}
  </div>:null}
  <div className="ww-what-if-actions ww-parallel-switch" role="group" aria-label="Journey to view">
   <ActionButton aria-pressed={side==='original'} onClick={()=>setSide('original')}>Original Journey</ActionButton>
   <ActionButton aria-pressed={side==='alternative'} onClick={()=>setSide('alternative')}>Alternative Journey</ActionButton>
  </div>
  <p className="ww-small"><strong>Journey maps</strong> · Shared map scale and view. Numbered pins show saved stop order; only checked network paths are drawn.</p>
  <div className="ww-walk-metrics ww-parallel-pair">
   <JourneyColumn alternative={false} active={side==='original'} mountMap={!narrow||side==='original'} items={day.items} known changes={changes} currency={plan.currency} trace={active?.before} allowance={Number(ideas.walk)} camera={camera} city={city} mode={mode} alreadyStarted={!!activeReview?.remainingOnly}/>
   <JourneyColumn alternative active={side==='alternative'} mountMap={!narrow||side==='alternative'} items={alt??[]} known={!!alt} changes={changes} currency={plan.currency} trace={active?.after} allowance={Number(ideas.walk)} camera={camera} city={city} mode={mode} alreadyStarted={!!activeReview?.remainingOnly}/>
  </div>
  <p className="ww-small">Estimates exclude unpriced stops, different-currency estimates and hotel charges; they are not actual spending. A walking limit compares checked walking time; it does not reorder your stops.</p>
  {(activeReview?.before?.mealDetourUnverified||activeReview?.after?.mealDetourUnverified)&&<p className="ww-small">{mealDetourNote}</p>}
  {[...active?.before.sources??[],...active?.after.sources??[]].includes('geoapify')&&<GeoapifyAttribution/>}
  {status&&<p role="status">{status}</p>}
  <div className="ww-what-if-actions">
   <ActionButton onClick={()=>onOpenScenario('walk')}>Explore a shorter walk</ActionButton>
   {alt&&<ActionButton onClick={()=>onOpenScenario(({budget:'spend',time:'time',weather:'rain',start:'sleep',closure:'skip'} as const)[ideas.kind])}>Open full scenario to use a plan</ActionButton>}
  </div>
  {alt&&<p className="ww-small">This comparison is read-only. Open the full scenario and re-enter your settings to apply or undo a change.</p>}
 </section>;
}
