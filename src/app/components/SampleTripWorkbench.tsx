import {useState} from 'react';
import {Link} from 'react-router-dom';
import {tripDate,type EditableActivity,type SavedItinerary} from '../../utils/pipItinerary.mjs';
import {samplePayments} from '../../utils/sampleMelbourneTrip';
import {tripReportSpending} from '../../utils/tripInsights';
import {money} from '../../utils/tripPlan.mjs';
import {proposeClockWindowDraft} from '../../utils/whatIfAdaptive';
import {proposeRain,proposeSkip} from '../../utils/whatIfStops';
import {proposeSpendLess} from '../../utils/whatIfBudget';
import type {SimulationContext} from '../../utils/whatIfSimulation';
import type {ScenarioProposal} from '../../utils/whatIfReview';
import {scenarioGuidance,type GuidanceKind} from './WhatIfGuidance';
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
 const placed=items.flatMap((item,index)=>item.place?[{item,index,lat:item.place.latitude,lng:item.place.longitude}]:[]);
 const lowLat=Math.min(...placed.map(p=>p.lat)),hiLat=Math.max(...placed.map(p=>p.lat)),lowLng=Math.min(...placed.map(p=>p.lng)),hiLng=Math.max(...placed.map(p=>p.lng));
 const centerLat=(hiLat+lowLat)/2,centerLng=(hiLng+lowLng)/2;
 const latScale=400/Math.max(.001,hiLat-lowLat),lngScale=560/Math.max(.001,hiLng-lowLng);
 const scale=Math.min(latScale,lngScale);
 return <div className="ww-sample-route-grid" style={layout}>
  <figure className="ww-sample-pins-diagram" style={{margin:0,minWidth:0}} role="region" aria-label="Map of this day's confirmed stops">
   {placed.length>0?<svg style={{display:"block",width:"100%",height:"auto",maxHeight:"25rem",border:"1px solid #d8dfd6",borderRadius:".6rem"}} role="img" aria-label="Illustrative geographical stop positions, not road navigation" viewBox="0 0 640 480">
    <defs><pattern id="sample-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#d8dfd6" strokeWidth="1"/></pattern></defs>
    <rect width="640" height="480" fill="#f4f6ef"/><rect width="640" height="480" fill="url(#sample-grid)"/>
    <text x="18" y="25" fill="#304846" fontSize="14">N ↑ · Geographic pins</text>
    {placed.map(({item,index,lat,lng})=>{const x=320+(lng-centerLng)*scale,y=240-(lat-centerLat)*scale;return <g key={item.id}><circle cx={x} cy={y} r="17" fill={selected===item.id?'#b15b43':'#266964'} stroke="#fff" strokeWidth="2"/><text x={x} y={y+5} textAnchor="middle" fontSize="14" fill="#fff">{index+1}</text></g>;})}
   </svg>:<p>No sample map pins for this day.</p>}
   <figcaption style={{fontSize:".85rem",marginTop:".5rem"}}>Public location pins only. No streets, route lines, travel times or distances have been verified.</figcaption>
  </figure>
  <div><h3>Stops in order</h3><ol className="ww-sample-stops" style={list}>{items.map((item,index)=><li key={item.id}><button className="ww-control" data-variant="secondary" type="button" aria-label={'Stop '+(index+1)+': '+item.title} style={{textAlign:"start",maxWidth:"100%",whiteSpace:"normal",...(selected===item.id?{outline:"2px solid #266964"}:{})}} aria-pressed={selected===item.id} disabled={!item.place} onClick={()=>setSelected(item.id)}><span>{index+1}.</span> {item.title}</button><small style={{display:"block"}}>{item.time}{!item.place?' · no map pin':''}</small></li>)}</ol>
   {selected&&<p role="status">{items.find(i=>i.id===selected)?.title}</p>}
  </div>
 </div>;
}
export function SampleRoute(props:Shared){
 const [mode,setMode]=useState('Walk');
 return <section className="ww-panel ww-workspace-card ww-sample-workbench" style={surface} aria-label="Sample route">
  <SampleDayPicker {...props}/><h3>My Routes · sample preview</h3>
  <div className="ww-sample-control-row" style={controls} role="group" aria-label="Transport mode">{['Walk','Transit','Drive'].map(item=><button type="button" key={item} className="ww-control" data-variant="secondary" style={mode===item?{outline:"2px solid #266964"}:undefined} aria-pressed={mode===item} onClick={()=>setMode(item)}>{item}</button>)}</div>
  <p role="status">{mode}: this example shows the planned order and public locations only. Create your own trip to check a real route when routing data is available.</p>
  <Pins key={props.dayIndex} items={props.plan.days[props.dayIndex].items}/>
 </section>;
}
const scenarios:ReadonlyArray<[GuidanceKind,string]>=[['rain','Bad weather'],['sleep','Sleep more'],['walk','Walk less'],['spend','Spend less'],['time','Less time'],['skip','Skip a stop']];
function SampleComparison({items,label}:{items:EditableActivity[];label:string}){
 return <section><h4>{label}</h4>{!items.length?<p>No stops in this example.</p>:<ol className="ww-sample-comparison-list" style={list}>{items.map(item=><li key={item.id}><small>{item.time||'Time not set'}</small> {item.title}</li>)}</ol>}</section>;
}
export function SampleWhatIf({plan,dayIndex,onDayChange,onApply}:Shared&{onApply:(items:EditableActivity[])=>void}){
 const day=plan.days[dayIndex], [scenario,setScenario]=useState<GuidanceKind>('sleep');
 const [picked,setPicked]=useState(day.items[0]?.id??'');
 const [comparison,setComparison]=useState<ScenarioProposal|null>(null);
 const [undo,setUndo]=useState<EditableActivity[]|null>(null),[notice,setNotice]=useState('');
 const life={stage:'planning' as const,visits:[],reviewedDates:[]};
 // This scenario represents a planned future day regardless of current clock.
 const context:SimulationContext={dayId:day.id,localToday:tripDate(plan.startDate,-1),lockedIds:[],movableIds:day.items.map(i=>i.id)};
 function compare(){
  let result:ScenarioProposal;
  if(scenario==='sleep')result=proposeClockWindowDraft(plan,life,context,{kind:'sleep',start:690,finishBy:1155});
  else if(scenario==='time')result=proposeClockWindowDraft(plan,life,context,{kind:'time',finishBy:930});
  else if(scenario==='rain')result=proposeRain(plan,life,context);
  else if(scenario==='spend')result=proposeSpendLess(plan,life,context,20,{expenses:[]});
  else if(scenario==='skip')result=proposeSkip(plan,life,context,picked);
  else result={status:'unavailable',reason:'A real walking comparison needs verified walking routes. This sample does not contact routing services. Use the Skip a stop example to see how removing a place changes the itinerary.'};
  setComparison(result);setUndo(null);setNotice('');
 }
 return <section className="ww-panel ww-workspace-card ww-sample-workbench" style={surface} aria-label="What If?">
  <h2 data-workspace-heading tabIndex={-1}>What If</h2><p>Plans change. Your trip can too. Try a sample comparison with the existing planning rules; no live forecast, routes, prices or opening hours are checked.</p>
  <SampleDayPicker plan={plan} dayIndex={dayIndex} onDayChange={onDayChange}/>
  <div className="ww-sample-control-row" style={controls} role="group" aria-label="Choose a sample scenario">{scenarios.map(([id,name])=><button type="button" className="ww-control" data-variant={scenario===id?"primary":"secondary"} key={id} style={scenario===id?{outline:"2px solid #266964"}:undefined} aria-pressed={scenario===id} onClick={()=>{setScenario(id);setComparison(null);setUndo(null);setNotice('');}}>{name}</button>)}</div>
  <h3>{scenarios.find(([id])=>id===scenario)?.[1]}</h3><p>{scenarioGuidance[scenario].purpose}</p>
  {scenario==='sleep'&&<p>Example: start at 11:30, finish by 19:15.</p>}
  {scenario==='time'&&<p>Example: finish by 15:30.</p>}
  {scenario==='rain'&&<p>Assume rain. Set aside flexible outdoor stops rather than inventing an open venue.</p>}
  {scenario==='spend'&&<p>Example: save AUD 20 from an optional, unpaid activity. Its estimated price is fictional.</p>}
  {scenario==='skip'&&<label>Choose a stop <select value={picked} onChange={e=>setPicked(e.target.value)}>{day.items.map(i=><option key={i.id} value={i.id}>{i.title}</option>)}</select></label>}
  <button type="button" className="ww-control" data-variant="primary" onClick={compare}>Compare sample day</button>
  {comparison?.status==='unavailable'&&<p role="status">{comparison.reason}</p>}
  {comparison?.status==='ready'&&<div className="ww-sample-compare" style={{display:"grid",gap:"1rem"}}>
   <p><strong>Example recommendation (not route-verified)</strong> · {comparison.summary}</p>
   <div className="ww-sample-compare-grid" style={layout}><SampleComparison items={day.items} label="Original plan"/><SampleComparison items={comparison.items} label="Suggested plan"/></div>
   {comparison.details?.length?<details><summary>Why this plan changed</summary><ul>{comparison.details.map((detail,index)=><li key={index}>{detail}</li>)}</ul></details>:null}
   <p>Changes are for illustration only. The proposed times, costs and route feasibility have not been checked.</p>
   <div className="ww-sample-control-row" style={controls}><button className="ww-control" data-variant="primary" type="button" onClick={()=>{setUndo(day.items);onApply(comparison.items);setComparison(null);setNotice('Sample plan changed in this page only.');}}>Apply to sample</button><button type="button" className="ww-control" data-variant="secondary" onClick={()=>setComparison(null)}>Keep original</button></div>
  </div>}
  {notice&&<p role="status">{notice}</p>}
  {undo&&<button type="button" className="ww-control" data-variant="secondary" onClick={()=>{onApply(undo);setUndo(null);setNotice('Original sample restored.');}}>Undo sample change</button>}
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
