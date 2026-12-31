import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {tripDate,type EditableActivity,type SavedItinerary} from '../../utils/pipItinerary.mjs';
import {samplePayments} from '../../utils/sampleMelbourneTrip';
import {tripReportSpending} from '../../utils/tripInsights';
import {money} from '../../utils/tripPlan.mjs';
import {proposeClockWindowDraft} from '../../utils/whatIfAdaptive';
import {proposeRain,proposeSkip,stopChangeProtection} from '../../utils/whatIfStops';
import {proposeSpendLess} from '../../utils/whatIfBudget';
import type {SimulationContext} from '../../utils/whatIfSimulation';
import type {ScenarioProposal} from '../../utils/whatIfReview';
import {scenarioGuidance,WhatHappensNext,type GuidanceKind} from './WhatIfGuidance';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {clockLabel,lastEnd,amountLabel,journeyChanges} from '../../utils/whatIfPresentation';
import {FiArrowLeft,FiCloudLightning,FiMoon,FiMapPin,FiTag,FiClock,FiXCircle} from 'react-icons/fi';
import ScrollablePanel from './ScrollablePanel';
import TripPlanningEstimates from './TripPlanningEstimates';
import type {CSSProperties} from 'react';
const surface:CSSProperties={display:'grid',gap:'1rem',padding:'clamp(1rem,2.4vw,1.5rem)'};
const controls:CSSProperties={display:'flex',flexWrap:'wrap',gap:'.5rem'};
const layout:CSSProperties={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,260px),1fr))',gap:'1rem'};
const list:CSSProperties={display:'grid',gap:'.45rem',margin:'.5rem 0',paddingInlineStart:'1.4rem'};

type Shared={plan:SavedItinerary;dayIndex:number;onDayChange:(index:number)=>void};
function SampleDayPicker({plan,dayIndex,onDayChange}:Shared){
 return <div className="ww-sample-day-picker" style={{...controls,alignItems:"center",justifyContent:"space-between"}}><button type="button" className="ww-control" data-variant="secondary" aria-label="Previous day" disabled={dayIndex===0} onClick={()=>onDayChange(dayIndex-1)}>Previous</button>
 <h2 data-workspace-heading tabIndex={-1} style={{fontSize:"1.1rem",margin:0}}>Day {dayIndex+1} · {tripDate(plan.startDate,dayIndex)}</h2>
 <button type="button" className="ww-control" data-variant="secondary" aria-label="Next day" disabled={dayIndex===plan.days.length-1} onClick={()=>onDayChange(dayIndex+1)}>Next</button></div>;
}
function Pins({items}:{items:EditableActivity[]}){
 const [selected,setSelected]=useState<string|null>(null);
 const [wide,setWide]=useState(()=>window.matchMedia("(min-width:960px)").matches);
 const [open,setOpen]=useState(wide);
 useEffect(()=>{const media=window.matchMedia("(min-width:960px)"),update=()=>{setWide(media.matches);setOpen(media.matches);};media.addEventListener("change",update);return()=>media.removeEventListener("change",update);},[]);
 const placed=items.flatMap((item,index)=>item.place?[{item,index,lat:item.place.latitude,lng:item.place.longitude}]:[]);
 const lowLat=Math.min(...placed.map(p=>p.lat)),hiLat=Math.max(...placed.map(p=>p.lat)),lowLng=Math.min(...placed.map(p=>p.lng)),hiLng=Math.max(...placed.map(p=>p.lng));
 const centerLat=(hiLat+lowLat)/2,centerLng=(hiLng+lowLng)/2;
 const latScale=400/Math.max(.001,hiLat-lowLat),lngScale=560/Math.max(.001,hiLng-lowLng);
 const scale=Math.min(latScale,lngScale);
 return <><button type="button" className="ww-control" data-variant="secondary" aria-expanded={open} aria-controls="sample-route-stops" onClick={()=>setOpen(v=>!v)}>{open?"Hide stops":"Show stops"} · {items.length}</button><div className="ww-sample-route-grid" style={{display:"grid",gridTemplateColumns:wide&&open?"minmax(0,3.6fr) minmax(0,1fr)":"minmax(0,1fr)",gap:12}}>
  <figure className="ww-sample-pins-diagram" style={{margin:0,minWidth:0}} role="region" aria-label="Map of this day's confirmed stops">
   {placed.length>0?<svg style={{display:"block",width:"100%",height:"auto",minHeight:"min(340px,48svh)",maxHeight:"65svh",border:"1px solid #d8dfd6",borderRadius:".6rem"}} role="img" aria-label="Illustrative geographical stop positions, not road navigation" viewBox="0 0 640 480">
    <defs><pattern id="sample-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#d8dfd6" strokeWidth="1"/></pattern></defs>
    <rect width="640" height="480" fill="#f4f6ef"/><rect width="640" height="480" fill="url(#sample-grid)"/>
    <text x="18" y="25" fill="#304846" fontSize="14">N ↑ · Geographic pins</text>
    {placed.map(({item,index,lat,lng})=>{const x=320+(lng-centerLng)*scale,y=240-(lat-centerLat)*scale;return <g key={item.id}><circle cx={x} cy={y} r="17" fill={selected===item.id?'#b15b43':'#266964'} stroke="#fff" strokeWidth="2"/><text x={x} y={y+5} textAnchor="middle" fontSize="14" fill="#fff">{index+1}</text></g>;})}
   </svg>:<p>No sample map pins for this day.</p>}
   <figcaption style={{fontSize:".85rem",marginTop:".5rem"}}>Public location pins only. No streets, route lines, travel times or distances have been verified.</figcaption>
  </figure>
  <div id="sample-route-stops" hidden={!open} style={{maxHeight:"45vh",overflow:"auto"}}><h3>Stops in order</h3><ol className="ww-sample-stops" style={list}>{items.map((item,index)=><li key={item.id}><button className="ww-control" data-variant="secondary" type="button" aria-label={'Stop '+(index+1)+': '+item.title} style={{textAlign:"start",maxWidth:"100%",whiteSpace:"normal",...(selected===item.id?{outline:"2px solid #266964"}:{})}} aria-pressed={selected===item.id} disabled={!item.place} onClick={()=>setSelected(item.id)}><span>{index+1}.</span> {item.title}</button><small style={{display:"block"}}>{item.time}{!item.place?' · no map pin':''}</small></li>)}</ol>
   {selected&&<p role="status">{items.find(i=>i.id===selected)?.title}</p>}
  </div>
 </div></>;
}
export function SampleRoute(props:Shared){
 const [mode,setMode]=useState('Walk');
 return <section className="ww-panel ww-workspace-card ww-sample-workbench" style={surface} aria-label="Sample route">
  <SampleDayPicker {...props}/><h3>My Routes · sample preview</h3>
  <div className="ww-sample-control-row" style={controls} role="group" aria-label="Transport mode">{['Walk','Drive'].map(item=><button type="button" key={item} className="ww-control" data-variant="secondary" style={mode===item?{outline:"2px solid #266964"}:undefined} aria-pressed={mode===item} onClick={()=>setMode(item)}>{item}</button>)}</div>
  <p role="status">{mode}: this example shows the planned order and public locations only. Create your own trip to check a real route when routing data is available.</p>
  <Pins key={props.dayIndex} items={props.plan.days[props.dayIndex].items}/>
 </section>;
}
const scenarios=[['rain','Bad weather',FiCloudLightning],['sleep','Sleep more',FiMoon],['walk','Walk less',FiMapPin],['spend','Spend less',FiTag],['time','Less time',FiClock],['skip','Skip a stop',FiXCircle]] as const;
function SampleComparison({items,label}:{items:EditableActivity[];label:string}){
 return <section className="ww-walk-card"><h4>{label}</h4>{!items.length?<p>No stops in this example.</p>:<ScrollablePanel label={label+' schedule'} initialItems={4} mobileOnly><ol className="ww-sample-comparison-list" style={list}>{items.map(item=><li data-scroll-item key={item.id}><small>{item.time||'Time not set'}</small> {item.title}</li>)}</ol></ScrollablePanel>}</section>;
}
const sampleMinute=(value:string)=>dayTimeSlot(value)?.from;
const sampleFirst=(items:EditableActivity[])=>sampleMinute(items[0]?.time??'');
const shownTime=(value:number|undefined)=>value===undefined?'Not set':clockLabel(value);
export function SampleWhatIf({plan,dayIndex,onDayChange,onApply}:Shared&{onApply:(items:EditableActivity[])=>void}){
 const day=plan.days[dayIndex], [scenario,setScenario]=useState<GuidanceKind|null>(null);
 const [delay,setDelay]=useState(120),[customStart,setCustomStart]=useState(''),[finishMode,setFinishMode]=useState('original');
 const [finish,setFinish]=useState(''),[earlier,setEarlier]=useState('15:30'),[saving,setSaving]=useState('20'),[walking,setWalking]=useState('1');
 const [picked,setPicked]=useState(day.items[0]?.id??'');
 const [comparison,setComparison]=useState<ScenarioProposal|null>(null);
 const [undo,setUndo]=useState<EditableActivity[]|null>(null),[notice,setNotice]=useState('');
 const choices=useRef<Partial<Record<GuidanceKind,HTMLButtonElement|null>>>({}),heading=useRef<HTMLHeadingElement>(null),lastChoice=useRef<GuidanceKind|null>(null);
 const life={stage:'planning' as const,visits:[],reviewedDates:[]}, expenses=samplePayments(plan),date=tripDate(plan.startDate,dayIndex);
 // Sample dates deliberately represent a future day. No provider or storage call.
 const all:SimulationContext={dayId:day.id,localToday:tripDate(plan.startDate,-1),lockedIds:[],movableIds:day.items.map(i=>i.id)};
 const fixed=day.items.filter(i=>stopChangeProtection(i,life,all,plan,date,expenses)).map(i=>i.id);
 const context={...all,lockedIds:fixed,movableIds:all.movableIds.filter(id=>!fixed.includes(id))};
 const first=sampleFirst(day.items),end=lastEnd(day.items);
 const start=delay===-1?sampleMinute(customStart):first===undefined?undefined:first+delay;
 const latest=finishMode==='flexible'?1439:finishMode==='custom'?sampleMinute(finish):end;
 const clear=()=>{setComparison(null);setNotice('');};
 const choose=(kind:GuidanceKind)=>{lastChoice.current=kind;setScenario(kind);clear();requestAnimationFrame(()=>heading.current?.focus());};
 const back=()=>{setScenario(null);clear();requestAnimationFrame(()=>{if(lastChoice.current)choices.current[lastChoice.current]?.focus();});};
 function compare(){
  let result:ScenarioProposal;
  if(scenario==='sleep'&&start!==undefined&&latest!==undefined)result=proposeClockWindowDraft(plan,life,context,{kind:'sleep',start,finishBy:latest});
  else if(scenario==='time'&&sampleMinute(earlier)!==undefined)result=proposeClockWindowDraft(plan,life,context,{kind:'time',finishBy:sampleMinute(earlier)!});
  else if(scenario==='rain')result=proposeRain(plan,life,context,{expenses,conditionLabel:'Rain · sample simulation'});
  else if(scenario==='spend')result=proposeSpendLess(plan,life,context,Number(saving),{
   // The illustrated ledger is a separate fictional example, not actual
   // receipts for these sample stops. The marked optional estimate is unpaid.
   // Named/fixed stops are still protected in context; real trips use actual ledgers.
   expenses:[],
  });
  else if(scenario==='skip')result=proposeSkip(plan,life,context,picked,expenses);
  else if(scenario==='walk')result={status:'unavailable',reason:'A real walking comparison needs verified walking routes. This sample does not contact routing services. Try Skip a stop to see a change without a route.'};
  else result={status:'unavailable',reason:'Choose a start time and a later finish time.'};
  setComparison(result);setNotice('');
 }
 const changes=comparison?.status==='ready'?journeyChanges(day.items,comparison.items):null;
 const removed=comparison?.status==='ready'?day.items.filter(i=>!comparison.items.some(j=>j.id===i.id)):[];
 const cost=comparison?.status==='ready'&&'budget' in comparison?comparison.budget as {original:number;suggested:number}:null;
 const goal=scenario==='sleep'?`${delay===-1?'Custom start':delay===120?'2 hours later':delay===60?'1 hour later':'30 min later'} · Requested start: ${shownTime(start)} · ${finishMode==='flexible'?'Flexible finish':'Finish by '+shownTime(latest)}`:scenario==='time'?'Finish by '+earlier:scenario==='spend'?'Savings goal: '+amountLabel(Number(saving)||0,plan.currency):scenario==='walk'?'Reduce walking by '+walking+' km':scenario==='skip'?'Skip '+(day.items.find(i=>i.id===picked)?.title??'a stop'):'Rain simulation';
 const canCompare=scenario==='sleep'?start!==undefined&&latest!==undefined&&start<latest&&start<1440:scenario==='time'?sampleMinute(earlier)!==undefined:scenario==='spend'?Number(saving)>0:scenario==='walk'?Number(walking)>0:scenario==='skip'?context.movableIds.includes(picked):true;
 return <section className="ww-panel ww-workspace-card ww-sample-workbench ww-what-if" style={surface} aria-label="What If?">
  <header className="ww-what-if-head"><div><h2 data-workspace-heading tabIndex={-1}>What If</h2><p className="ww-card-title">Plans change. Your trip can too.</p></div><details className="ww-walk-detail"><summary>How it works</summary><p className="ww-small">Choose a scenario, compare a new plan, then apply or keep the original.</p></details></header>
  <p className="ww-small">Example only · no live forecast, route, price or opening hours are checked.</p>
  <SampleDayPicker plan={plan} dayIndex={dayIndex} onDayChange={onDayChange}/>
  {!scenario?<section className="ww-what-if-stage" aria-label="Choose a sample scenario"><h3>What would you like to change today?</h3>
   <div className="ww-what-if-scenarios">{scenarios.map(([id,name,Icon])=><button type="button" className="ww-what-if-choice" ref={node=>{choices.current[id]=node;}} key={id} aria-label={name} onClick={()=>choose(id)}><Icon aria-hidden="true"/><strong>{name}</strong><small>{scenarioGuidance[id].short}</small></button>)}</div>
  </section>:<>
   <div className="ww-what-if-steps"><button type="button" className="ww-control" data-variant="secondary" onClick={back}><FiArrowLeft aria-hidden="true"/> Back to scenarios</button><h3 ref={heading} tabIndex={-1}>{scenarios.find(([id])=>id===scenario)?.[1]}</h3></div>
   <p className="ww-small">{scenarioGuidance[scenario].purpose}</p>
   {!comparison&&<section className="ww-what-if-stage" aria-label="Scenario settings">
    {scenario==='sleep'&&<>
     <p>How much later?</p><div className="ww-what-if-actions" aria-label="Start later by" role="group">{[[30,'30 min'],[60,'1 hour'],[120,'2 hours'],[-1,'Custom']].map(([value,label])=><button type="button" className="ww-control" data-variant="secondary" key={value} aria-pressed={delay===value} onClick={()=>{setDelay(Number(value));clear();}}>{label}</button>)}</div>
     {delay===-1&&<label className="ww-what-if-day">Start no earlier than (local time)<input type="time" value={customStart} onChange={e=>setCustomStart(e.target.value)}/></label>}
     <label className="ww-what-if-day">When should the day end?<select value={finishMode} onChange={e=>setFinishMode(e.target.value)}><option value="original">Keep original finish ({shownTime(end)})</option><option value="custom">Choose latest finish</option><option value="flexible">Flexible finish</option></select></label>
     {finishMode==='custom'&&<label className="ww-what-if-day">Finish by (local time)<input type="time" value={finish} onChange={e=>setFinish(e.target.value)}/></label>}
     <p className="ww-small">Requested start: {shownTime(start)} · {finishMode==='flexible'?'Flexible finish': 'Finish by '+shownTime(latest)}</p>
    </>}
    {scenario==='time'&&<label className="ww-what-if-day">Finish by (local time)<input type="time" value={earlier} onChange={e=>setEarlier(e.target.value)}/></label>}
    {scenario==='rain'&&<p>Assume rain. This example sets aside flexible outdoor places rather than inventing an open venue.</p>}
    {scenario==='spend'&&<label className="ww-what-if-day">Savings goal (AUD)<input type="number" min="1" value={saving} onChange={e=>setSaving(e.target.value)}/></label>}
    {scenario==='walk'&&<label className="ww-what-if-day">Reduce walking by (km)<input type="number" min=".1" step=".1" value={walking} onChange={e=>setWalking(e.target.value)}/></label>}
    {scenario==='skip'&&<label className="ww-what-if-day">Choose a stop<select value={picked} onChange={e=>setPicked(e.target.value)}>{day.items.filter(i=>context.movableIds.includes(i.id)).map(i=><option key={i.id} value={i.id}>{i.title}</option>)}</select></label>}
    <WhatHappensNext kind={scenario}/>
    <div className="ww-what-if-actions"><button type="button" className="ww-control" data-variant="primary" disabled={!canCompare} onClick={compare}>Compare sample day</button></div>
   </section>}
   {comparison&&<p className="ww-small" aria-label="Selected comparison goal">{goal}</p>}
   {comparison?.status==='unavailable'&&<section className="ww-what-if-comparison" aria-label="Sample comparison"><h3>No verified alternative</h3><p role="status">{comparison.reason}</p><div className="ww-what-if-actions"><button type="button" className="ww-control" data-variant="secondary" onClick={clear}>Change settings</button><button type="button" className="ww-control" data-variant="secondary" onClick={back}>Keep original</button></div></section>}
   {comparison?.status==='ready'&&<section className="ww-what-if-comparison" aria-label="Sample comparison">
    <h3>Example recommendation (not route-verified)</h3><h4 className="ww-walk-gain">{comparison.summary}</h4>
    <div className="ww-walk-metrics ww-what-if-decision"><div className="ww-what-if-stage">
     <table className="ww-what-if-metric-table" aria-label="Sample plan comparison"><thead><tr><th scope="col">Metric</th><th scope="col">Original</th><th scope="col">Suggested</th></tr></thead><tbody>
      <tr><th scope="row">Start</th><td>{shownTime(first)}</td><td>{shownTime(sampleFirst(comparison.items))}</td></tr>
      <tr><th scope="row">Finish</th><td>{shownTime(end)}</td><td>{shownTime(lastEnd(comparison.items))}</td></tr>
      <tr><th scope="row">Stops</th><td>{day.items.length}</td><td>{comparison.items.length}</td></tr>
      {cost&&<tr><th scope="row">Example optional cost</th><td>{amountLabel(cost.original,plan.currency)}</td><td>{amountLabel(cost.suggested,plan.currency)}</td></tr>}
     </tbody></table>
     <p className="ww-small">{changes?.kept} kept · {changes?.changed.size} adjusted · {changes?.skipped.size} set aside</p>
     {!!removed.length&&<p className="ww-small"><strong>Left out:</strong> {removed.map(i=>i.title).join(', ')}.</p>}
    </div><div className="ww-what-if-stage"><p className="ww-what-if-note">Example only. These times and prices are fictional; routes and opening hours are not checked. Your own trips are unchanged.</p>
     <div className="ww-what-if-actions"><button className="ww-control" data-variant="primary" type="button" onClick={()=>{setUndo(day.items);onApply(comparison.items);back();setNotice('Sample plan changed in this page only.');}}>Apply to sample</button><button type="button" className="ww-control" data-variant="secondary" onClick={back}>Keep original</button><button type="button" className="ww-control" data-variant="text" onClick={clear}>Change settings</button></div></div></div>
    <details className="ww-walk-detail"><summary>Compare schedules and details</summary><div className="ww-walk-metrics"><SampleComparison items={day.items} label="Original plan"/><SampleComparison items={comparison.items} label="Suggested plan"/></div>{comparison.details?.length?<ul>{comparison.details.map((detail,index)=><li key={index}>{detail}</li>)}</ul>:null}</details>
   </section>}
  </>}
  {notice&&<p role="status">{notice}</p>}
  {undo&&<button type="button" className="ww-control" data-variant="secondary" onClick={()=>{onApply(undo);setUndo(null);setComparison(null);setNotice('Original sample restored.');}}>Undo sample change</button>}
 </section>;
}
export function SampleSpending({plan}:{plan:SavedItinerary}){
 const expenses=samplePayments(plan),report=tripReportSpending(plan,expenses,plan.startDate),actual=report.currencies[0]?.total??0;
 return <section className="ww-panel ww-workspace-card ww-sample-workbench" style={surface} aria-label="My Spending"><h2 data-workspace-heading tabIndex={-1}>My Spending</h2><p>Fictional payments demonstrate the budget calculation. These are not your expenses or market prices, and nothing is saved.</p>
  <dl className="ww-workspace-overview-facts"><div><dt>Sample budget</dt><dd>{money(Math.round(plan.budget*100),'AUD')} AUD</dd></div><div><dt>Example payments</dt><dd>{money(actual,'AUD')} AUD</dd></div><div><dt>Example remaining</dt><dd>{money(Math.round(plan.budget*100)-actual,'AUD')} AUD</dd></div></dl>
  <h3>Example transactions</h3><ul className="ww-sample-stops" style={list}>{expenses.map(e=><li key={e.id}>{e.name} · {e.category} · {money(e.amount,e.currency)} {e.currency}</li>)}</ul>
  <TripPlanningEstimates plan={plan} stays={[]}/>
 </section>;
}
export function SampleMemories(){
 return <section className="ww-panel ww-workspace-card ww-sample-workbench" style={surface}><h2 data-workspace-heading tabIndex={-1}>My Memories</h2><p>Example journal — fictional notes, not a record of your visits.</p>
  <div className="ww-sample-compare-grid" style={layout}><article className="ww-trip-inline"><h3>Federation Square</h3><small>Sample visit · Day 1</small><p>Started the day in the city square.</p></article><article className="ww-trip-inline"><h3>Royal Botanic Gardens Melbourne</h3><small>Sample visit · Day 2</small><p>A quiet break from the city.</p></article></div>
  <p>Real trips can store visited places and travel reports in My Memories. This sample creates neither.</p>
  <Link className="ww-control" data-variant="secondary" to="/trip#trip-starter">Make your own trip</Link>
 </section>;
}
export function SampleOverview({plan}:{plan:SavedItinerary}){
 return <section className="ww-panel ww-workspace-card ww-sample-workbench" style={surface}><h2 data-workspace-heading tabIndex={-1}>Overview</h2><p>{plan.days.length} days · {plan.days.reduce((sum,day)=>sum+day.items.length,0)} sample stops · AUD {plan.budget} example budget</p>
  <p>Try the itinerary, routes, What If, spending and memories using the navigation above. No provider requests or private data are needed for this demonstration.</p>
  <Link className="ww-control" data-variant="primary" to="?view=plan&page=day">Open My Itinerary</Link>
 </section>;
}
