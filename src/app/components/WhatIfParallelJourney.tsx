import {useEffect,useMemo,useRef,useState} from 'react';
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
import {amountLabel,km,lastEnd,min,usesGeoapify,journeyChanges} from '../../utils/whatIfPresentation';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';
import {mealDetourNote} from '../../utils/whatIfMealWindows';
import type {WalkPoint,WalkMetric} from '../../utils/walkLessSimulation';

type Kind='budget'|'time'|'weather'|'start'|'closure';
type Ideas={kind:Kind;saving:string;finish:string;weather:WeatherConditionId;delay:string;walk:string;stop:string};
type Day=SavedItinerary['days'][number];
const controlStyle={width:"100%",minWidth:0,border:"1px solid var(--ww-line)",borderRadius:".5rem",paddingInline:".55rem",background:"#fffdf7",color:"var(--ww-dark)"};
const settings={budget:'Spend less',time:'Finish earlier',weather:'Change the weather',start:'Start later',closure:'Attraction closed (hypothetical)'} as const;
const mapPoint=(item:EditableActivity):WalkPoint|null=>{
 const point=coordinate(item.place?.latitude,item.place?.longitude);
 return point?[point.lat,point.lng]:null;
};

function sharedProjection(points:WalkPoint[]){
 if(!points.length)return null;
 const anchor=points[0][1];
 const project=([lat,lng]:WalkPoint)=>{
  const latitude=Math.max(-85,Math.min(85,lat))*Math.PI/180;
  return [((lng-anchor+540)%360)-180,Math.log(Math.tan(Math.PI/4+latitude/2))*-180/Math.PI];
 };
 const coordinates=points.map(project);
 const xs=coordinates.map(([x])=>x),ys=coordinates.map(([,y])=>y);
 const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
 const scale=Math.min(260/Math.max(.006,right-left),108/Math.max(.006,bottom-top));
 return (point:WalkPoint)=>{
  const [x,y]=project(point);
  return [(x-(left+right)/2)*scale+160,(y-(top+bottom)/2)*scale+76] as const;
 };
}

function savedEstimates(items:EditableActivity[],currency:string){
 const known=items.filter(item=>item.estimate!==null&&Number.isFinite(item.estimate)&&item.estimate>=0);
 if(!known.length)return 'Not recorded';
 const total=known.reduce((sum,item)=>sum+(item.estimate??0),0);
 return amountLabel(total,currency)+(known.length<items.length?' + '+(items.length-known.length)+' unpriced':'');
}

function JourneyColumn({alternative,active,items,known,changes,metric,allowance,project,currency,alreadyStarted}:{
 alternative:boolean;active:boolean;items:EditableActivity[];known:boolean;changes:ReturnType<typeof journeyChanges>;metric?:WalkMetric|null;
 allowance:number;project:ReturnType<typeof sharedProjection>;currency:string;alreadyStarted:boolean;
}){
 const pins=items.flatMap((item,index)=>{const point=mapPoint(item);return point&&project?[{id:item.id,index,xy:project(point)}]:[];});
 const allowanceSet=Number.isFinite(allowance)&&allowance>0;
 return <section className="ww-walk-card" data-active={active} data-proposed={alternative}>
  <h4>{alternative?'Alternative Journey':'Original Journey'}</h4>
  <div className="ww-parallel-map" style={{display:"grid",placeItems:"center",minHeight:"9rem",color:"#254a44",background:"repeating-linear-gradient(0deg,transparent 0 23px,#43645b13 24px),repeating-linear-gradient(90deg,transparent 0 23px,#43645b13 24px),#edf1e8",borderRadius:".5rem"}}>
   {project&&known&&pins.length>0?<svg style={{display:"block",width:"100%",maxHeight:"12rem"}} viewBox="0 0 320 152" role="img" aria-label={metric?.paths?.length?'Saved pins and checked walking route':'Saved locations on the shared scale'}>
    <g aria-hidden="true" textAnchor="middle"><path d="M295 31V20m-3 3 3-3 3 3" fill="none" stroke="currentColor"/><text x="295" y="16" fill="currentColor" fontSize="9">N</text></g>
    {metric?.paths?.map((line,index)=><polyline key={index} points={line.map(point=>project(point).join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="2"/>)}
    {pins.map(({id,index,xy:[x,y]})=><g key={id}><circle cx={x} cy={y} r="9" fill="currentColor"/><text x={x} y={y} dy=".35em" textAnchor="middle" fontSize="10" fill="#fff">{index+1}</text></g>)}
   </svg>:<p style={{padding:".5rem"}}>{known?'No saved locations to show.':'Choose an idea to see a second journey.'}</p>}
  </div>
  <p className="ww-small" style={{margin:".4rem 0 .7rem"}}>{known?(metric?.paths?.length?(alreadyStarted?'Remaining route checked':'Walking route checked'):'Saved pins · route not checked'):'No alternative checked'}</p>
  <dl>
   <div><dt>Activities</dt><dd>{known?items.length:'—'}</dd></div>
   <div><dt>Travel time · walking</dt><dd>{metric?min(metric.seconds)+' estimated':'Not checked'}</dd></div>
   <div><dt>Walking distance</dt><dd>{metric?km(metric.metres):'Not checked'}</dd></div>
   <div><dt>Saved cost estimates</dt><dd>{known?savedEstimates(items,currency):'—'}</dd></div>
  </dl>
  {metric&&allowanceSet&&<p className="ww-small">{Math.ceil(metric.seconds/60)>allowance?'Over':'Within'} your {allowance}-min walking limit{alreadyStarted?' for the remaining route':''}.</p>}
  {known&&items.length>0&&<ol className="ww-walk-timeline" aria-label={alternative?'Alternative itinerary':'Original itinerary'}>
   {items.map((item,index)=><li key={item.id} data-changed={changes.changed.has(item.id)||changes.added.has(item.id)||!alternative&&changes.skipped.has(item.id)}>
    <span aria-hidden="true" className="ww-walk-index">{index+1}</span>
    <div><strong>{item.title}</strong><small>{item.time||'Time not set'}</small></div>
    <span className="ww-walk-badge">{changes.skipped.has(item.id)?'Set aside':changes.added.has(item.id)?'Added':changes.changed.has(item.id)?'Adjusted':'Kept'}</span>
   </li>)}
  </ol>}
 </section>;
}

export default function WhatIfParallelJourney({plan,day,date,dayIndex,onDayChange,staySelection,userLocks,onBack,onOpenScenario}:{
 plan:SavedItinerary;day:Day;date:string;dayIndex:number;onDayChange:(index:number)=>void;staySelection:StaySelection;userLocks:readonly string[];
 onBack:()=>void;onOpenScenario:(scenario:'spend'|'time'|'rain'|'sleep'|'walk'|'skip')=>void;
}){
 const [ideas,setIdeas]=useState<Ideas>({kind:'budget',saving:'',finish:'',weather:'rain',delay:'30',walk:'',stop:''});
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus();},[]);
 const [side,setSide]=useState<'original'|'alternative'>('alternative');
 const [validated,setValidated]=useState<ReadyReview|null>(null);
 const [routeStatus,setRouteStatus]=useState('');
 const [pending,setPending]=useState(false);
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>()=>{const active=controller.current;controller.current=null;active?.abort();},[]);
 const snapshot=()=>{
  const current=readForReview(plan,{dayId:day.id,movableIds:[],userLocks,...staySelection});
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
 const activeReview=validated&&alt&&JSON.stringify(validated.original)===JSON.stringify(day.items)&&JSON.stringify(validated.suggested)===JSON.stringify(alt)?validated:null;
 const changes=journeyChanges(day.items,alt??day.items);
 const routePoints=[...day.items,...alt??[],...activeReview?.routeItems.before??[],...activeReview?.routeItems.after??[]].flatMap(item=>{const point=mapPoint(item);return point?[point]:[];});
 const paths=[...activeReview?.before?.paths??[],...activeReview?.after?.paths??[]].flat();
 const scaleKey=JSON.stringify([...routePoints,...paths]);
 // The same scale and centre are used for both journeys, including checked route endpoints.
 const projection=useMemo(()=>sharedProjection(JSON.parse(scaleKey)),[scaleKey]);
 const weatherInfo=ideas.kind==='weather'?whatIfWeather(favoriteTripCity(plan),date,null,new Date(),ideas.weather):null;
 const isWeatherCompare=!!weatherInfo&&weatherInfo.risk<3;
 const status=routeStatus||(activeReview?.block??(activeReview?'Walking route review complete.':''));
 const update=<K extends keyof Ideas>(field:K,value:Ideas[K])=>{
  controller.current?.abort();controller.current=null;setValidated(null);setRouteStatus('');setPending(false);
  setIdeas(previous=>({...previous,[field]:value}));
 };
 async function checkRoutes(){
  if(controller.current)return;
  const run=new AbortController();
  controller.current=run;setPending(true);setRouteStatus('');setValidated(null);
  const timer=window.setTimeout(()=>run.abort(),60_000);
  try{
   const before=snapshot(),idea=propose(before);
   if(!idea||idea.status!=='ready')return;
   const review=await reviewScenario(before.latest,before.life,before.context,idea,comparisonLookup(()=>{if(controller.current===run)setRouteStatus('Today’s backup routing limit was reached.');}),run.signal);
   if(run.signal.aborted||controller.current!==run)return;
   const now=snapshot();
   if(now.raw!==before.raw||now.ledger!==before.ledger||JSON.stringify(now.life)!==JSON.stringify(before.life))throw Error('The trip changed. Compare the current plan again.');
   if(review.status==='ready')setValidated(review);
   else setRouteStatus(review.reason);
  }catch(error){if(controller.current===run&&!run.signal.aborted)setRouteStatus(error instanceof Error?error.message:'The walking route could not be checked.');}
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
   {weatherInfo&&<p className="ww-small">Simulation, not a forecast. {isWeatherCompare?'This preview only puts known flexible outdoor stops aside. ':''}<a href={weatherInfo.official.url} target="_blank" rel="noreferrer">{weatherInfo.official.label}</a></p>}
   {ideas.kind==='time'&&lastEnd(day.items)!==undefined&&<p className="ww-small">This cutoff is for visits, not hotel return or transport arrival.</p>}
  </div>
  {(alt?.length||pending)?<div className="ww-what-if-actions">
   {alt?.length&&!pending?<ActionButton onClick={()=>void checkRoutes()}>Check walking routes</ActionButton>:null}
   {pending&&<><span role="status">Checking walking routes…</span><ActionButton onClick={()=>{controller.current?.abort();controller.current=null;setPending(false);}}>Cancel check</ActionButton></>}
  </div>:null}
  <div className="ww-what-if-actions ww-parallel-switch" role="group" aria-label="Journey to view">
   <ActionButton aria-pressed={side==='original'} onClick={()=>setSide('original')}>Original Journey</ActionButton>
   <ActionButton aria-pressed={side==='alternative'} onClick={()=>setSide('alternative')}>Alternative Journey</ActionButton>
  </div>
  <p className="ww-small"><strong>Location overview</strong> · Numbered stops, same scale, not a street map.</p>
  <div className="ww-walk-metrics ww-parallel-pair">
   <JourneyColumn alternative={false} active={side==='original'} items={day.items} known changes={changes} currency={plan.currency} metric={activeReview?.before} allowance={Number(ideas.walk)} project={projection} alreadyStarted={!!activeReview?.remainingOnly}/>
   <JourneyColumn alternative active={side==='alternative'} items={alt??[]} known={!!alt} changes={changes} currency={plan.currency} metric={activeReview?.after} allowance={Number(ideas.walk)} project={projection} alreadyStarted={!!activeReview?.remainingOnly}/>
  </div>
  <p className="ww-small">Estimates exclude unpriced stops and hotel charges; they are not actual spending. A walking limit compares checked walking time; it does not reorder your stops.</p>
  {(activeReview?.before?.mealDetourUnverified||activeReview?.after?.mealDetourUnverified)&&<p className="ww-small">{mealDetourNote}</p>}
  {usesGeoapify(activeReview?.before,activeReview?.after)&&<GeoapifyAttribution/>}
  {status&&<p role="status">{status}</p>}
  <div className="ww-what-if-actions">
   <ActionButton onClick={()=>onOpenScenario('walk')}>Explore a shorter walk</ActionButton>
   {alt&&<ActionButton onClick={()=>onOpenScenario(({budget:'spend',time:'time',weather:'rain',start:'sleep',closure:'skip'} as const)[ideas.kind])}>Open full scenario to use a plan</ActionButton>}
  </div>
  {alt&&<p className="ww-small">This comparison is read-only. Open the full scenario and re-enter your settings to apply or undo a change.</p>}
 </section>;
}
