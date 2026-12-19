import ScrollablePanel from './ScrollablePanel';
import {tripMemories} from '../../utils/tripMemories';
import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import type {EditableDay,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {
 buildTripReport,lifecycleEvent,lifecycleKey,lifecycleKeyPrefix,readTripLifecycle,readTripLifecycleForWrite,setStopVisited,
 setTripDayReviewed,tripStageName,writeTripLifecycle,
} from '../../utils/tripLifecycle.mjs';
import type {TripLifecycle as Lifecycle} from '../../utils/tripLifecycle.mjs';
import {destinationCountry,tripCityLabel} from '../../utils/itineraryDestination';
import type {Expense} from '../../utils/tripPlan.mjs';
import {money} from '../../utils/tripPlan.mjs';
import {mixedTripCurrencyNote,plannedBudgetIntentLabel,tripReportBalanceLabel,tripReportHasOtherCurrencies,tripReportSpending,tripReportSpendingText,tripReportVisitMap,type TripReportSpending} from '../../utils/tripInsights';
import {TripReportDailyCharts,VisitedPlacesOverview} from './TripReportVisuals';
import './tripLifecycle.css';

type Change=(next:(current:Lifecycle)=>Lifecycle,note:string)=>boolean;
export function useTripLifecycle(id:string,enabled:boolean){
 const [life,setLife]=useState(()=>enabled?readTripLifecycle(id):null);
 const [feedback,setFeedback]=useState('');
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!enabled)return;
  const refresh=(event:Event)=>{
   if(event instanceof StorageEvent&&event.key!==null&&event.key!==lifecycleKey(id))return;
   setLife(readTripLifecycle(id));
  };
  window.addEventListener('storage',refresh);
  window.addEventListener(lifecycleEvent,refresh);
  return()=>{
   window.removeEventListener('storage',refresh);
   window.removeEventListener(lifecycleEvent,refresh);
  };
 },[id,enabled]);
 const change:Change=(next,note)=>{
  if(!enabled)return false;
  try{
   const saved=writeTripLifecycle(id,next(readTripLifecycleForWrite(id)));
   setLife(saved);setError('');setFeedback(note);
   window.dispatchEvent(new Event(lifecycleEvent));
   return true;
  }catch{
   setError('This browser could not save this change. The earlier record was not replaced.');setFeedback('');
   return false;
  }
 };
 return {life,change,feedback,error};
}

export function TripLifecyclePanel({plan,life,expenses,onStart,onFinish,onReopen,feedback,error}:{
 plan:SavedItinerary;life:Lifecycle;expenses:Expense[];onStart:()=>boolean;onFinish:()=>boolean;onReopen:()=>boolean;feedback:string;error:string;
}){
 const [confirm,setConfirm]=useState<'finish'|'reopen'|null>(null),[downloadError,setDownloadError]=useState('');
 const memories=tripMemories(plan,life);
 const archived=life.stage==='finished';
 const spending=archived?tripReportSpending(plan,expenses):null;
 const mapped=archived?tripReportVisitMap(plan,life):null;
 const [preparingVisual,setPreparingVisual]=useState(false);
 function apply(action:()=>boolean){if(action())setConfirm(null);}
 async function download(visual=false){
  try{
   if(!spending||!mapped)return;
   const reportText=buildTripReport(plan.name,plan.destination,life)+'\n\n'+tripReportSpendingText(spending)+'\n';
   let content=reportText;
   if(visual){
    setPreparingVisual(true);
    const {buildVisualTripReportExport}=await import('./visualTripReportExport');
    content=buildVisualTripReportExport(plan.name,reportText,mapped,spending);
   }
   const data=new Blob([content],{type:visual?'text/html;charset=utf-8':'text/plain;charset=utf-8'});
   const url=URL.createObjectURL(data),link=document.createElement('a');
   const slug=plan.name.replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,55);
   link.href=url;link.download=(slug||'trip')+'-summary.'+(visual?'html':'txt');
   document.body.appendChild(link);link.click();link.remove();
   window.setTimeout(()=>URL.revokeObjectURL(url),1_000);
   setDownloadError('');
  }catch{setDownloadError('Could not download the trip summary. Please try again.');}
  finally{if(visual)setPreparingVisual(false);}
 }
 return <section className="ww-panel ww-trip-panel ww-trip-lifecycle" aria-label="Trip status">
  <div className="ww-trip-lifecycle-header"><div className="ww-trip-status-label"><h2>Trip status</h2><span className="ww-trip-status-badge">{tripStageName[life.stage]}</span></div>
   {life.stage==='planning'&&<button type="button" className="ww-secondary" onClick={onStart}>Start trip</button>}
   {life.stage==='traveling'&&!confirm&&<button type="button" className="ww-secondary" onClick={()=>setConfirm('finish')}>End trip</button>}
   {archived&&!confirm&&<button type="button" className="ww-secondary" onClick={()=>setConfirm('reopen')}>Reopen trip</button>}
  </div>
  {confirm&&<div className="ww-trip-inline" role="group" aria-label={confirm==='finish'?'Confirm end of trip':'Confirm reopening trip'}>
   {confirm==='finish'?<p>Finish and move this trip to Archived trips? Stops you haven’t checked won’t count as visited. You can still open the trip or reopen it later.</p>
    :<p>Move this trip back to your active list? Saved visits stay, and you can edit the plan again.</p>}
   <div className="ww-trip-actions">
    <button type="button" onClick={()=>apply(confirm==='finish'?onFinish:onReopen)}>{confirm==='finish'?'Finish & archive':'Confirm reopen'}</button>
    <button type="button" className="ww-secondary" onClick={()=>setConfirm(null)}>Cancel</button>
   </div>
  </div>}
  {feedback&&<p className="ww-small" role="status">{feedback}</p>}
  {error&&<p className="ww-small ww-trip-error" role="alert">{error}</p>}
  <p className="ww-small">Trip status and visits stay in this browser. They aren’t synced with your itinerary.</p>
  {!archived&&<section className="ww-trip-inline" aria-label="Recorded visits">
   <h3>Recorded visits</h3>
   {memories.visits.length>0?<ScrollablePanel label="Recorded visits list" initialItems={4} mobileOnly><ul>{memories.visits.map(visit=><li data-scroll-item key={visit.id}><time dateTime={visit.date}>{visit.date}</time> · {visit.title}</li>)}</ul></ScrollablePanel>:<p>No visits recorded. Use the day review to mark the stops you visited.</p>}
  </section>}
  {memories.notes.length>0&&<details className="ww-trip-inline"><summary>Trip notes</summary>
   <ScrollablePanel label="Trip notes list" initialItems={3} mobileOnly><ul>{memories.notes.map(note=><li data-scroll-item key={note.date}><time dateTime={note.date}>{note.date}</time>{note.title&&<> · <strong>{note.title}</strong></>}<p>{note.text}</p></li>)}</ul></ScrollablePanel>
  </details>}
  {archived&&life.report&&<section className="ww-trip-lifecycle-report" aria-label="Trip summary">
   <h3>Trip summary</h3><p>{life.report.from} to {life.report.to} · {life.report.days} planned {life.report.days===1?'day':'days'} · {life.reviewedDates.length} {life.reviewedDates.length===1?'date':'dates'} reviewed</p>
   <p>{life.visits.length} {life.visits.length===1?'visit':'visits'} recorded · {life.report.unconfirmed} planned {life.report.unconfirmed===1?'stop':'stops'} not marked visited</p>
   <details><summary>See recorded visits</summary>
    <h4>Recorded visits</h4>
    {life.visits.length>0?<ScrollablePanel label="Archived visits list" initialItems={4} mobileOnly><ul>{memories.visits.map(visit=><li data-scroll-item key={visit.id}><time>{visit.date}</time> · {visit.title}</li>)}</ul></ScrollablePanel>:<p>No visits recorded.</p>}
   </details>
   {mapped&&life.visits.length>0&&<details><summary>Visited places map</summary><VisitedPlacesOverview report={mapped}/></details>}
   {spending&&<ArchiveSpending report={spending}/>}
   <p className="ww-small">Both summaries are saved on this device. The visual copy is an HTML file that opens offline. Nothing is uploaded.</p>
   <div className="ww-trip-actions"><button type="button" className="ww-secondary" onClick={()=>void download()}>Download trip summary</button>
    <button type="button" className="ww-secondary" disabled={preparingVisual} onClick={()=>void download(true)}>{preparingVisual?'Preparing visual summary…':'Download visual summary'}</button>
    <Link to={'/trip?plan='+encodeURIComponent(plan.id)+'#trip-budget'}>See linked trip spending</Link></div>
   {downloadError&&<p role="alert">{downloadError}</p>}
  </section>}
  <details className="ww-trip-inline">
   <summary>Compare the saved plan with recorded visits</summary>
   <p className="ww-small">Only confirmed visits count. A stop not marked visited is unconfirmed, not canceled. Cancellation history is not recorded.</p>
   {memories.rows.length>0?<ScrollablePanel label="Planned versus visited list" initialItems={4} mobileOnly><ul>{memories.rows.map(row=><li data-scroll-item key={row.id}>
    <strong>{row.title}</strong> · planned <time dateTime={row.plannedDate}>{row.plannedDate}</time>{row.plannedTime?' at '+row.plannedTime:''}
    {row.actualVisit?<> · visited <time dateTime={row.actualVisit.date}>{row.actualVisit.date}</time></>:' · not marked visited'}
   </li>)}</ul></ScrollablePanel>:<p>No stops on the saved plan.</p>}
   {memories.offPlanVisits.length>0&&<><h3>Recorded visits not on the saved plan</h3><ul>{memories.offPlanVisits.map(visit=><li key={visit.id}><time dateTime={visit.date}>{visit.date}</time> · {visit.title}</li>)}</ul></>}
  </details>
 </section>;
}

export function TripDayReview({active,date,allowReview,showEveningPrompt,life,change}:{
 active:EditableDay;date:string;allowReview:boolean;showEveningPrompt:boolean;life:Lifecycle;change:Change;
}){
 const [status,setStatus]=useState('');
 const visits=life.visits.filter(visit=>visit.date===date);
 const missingVisits=visits.filter(visit=>!active.items.some(stop=>stop.id===visit.id));
 const reviewed=life.reviewedDates.includes(date);
 return <div className="ww-trip-day-recap"><details className="ww-trip-inline ww-trip-day-review">
  <summary><strong>{showEveningPrompt&&!reviewed?'Where did you go today?':'Review this day'}</strong><span>{reviewed?'Reviewed · ':''}{visits.length} {visits.length===1?'visit':'visits'} recorded</span></summary>
  {!allowReview?<p>When it’s {date} or later, you can record the stops you actually visited.</p>:<>
   <fieldset>
    <legend>Which stops did you actually visit?</legend>
    {active.items.length?active.items.map(stop=>{
     const visited=life.visits.find(visit=>visit.id===stop.id);
     return <label key={stop.id}>
      <input type="checkbox" checked={Boolean(visited)} onChange={event=>{
       const checked=event.target.checked;
       if(change(old=>setStopVisited(old,{id:stop.id,date,title:stop.title,placeId:stop.place?.id},checked),'')){
        setStatus(checked?'Visit recorded.':'Visit mark removed.');
       }else setStatus('Could not save this change.');
      }}/>
      <span>{stop.title}{visited&&visited.date!==date&&<small>Marked visited on {visited.date}</small>}</span>
     </label>;
    }):<p>No stops on this day.</p>}
   </fieldset>
   {missingVisits.length>0&&<div><p>Recorded visits no longer on this day’s plan:</p><ul>{missingVisits.map(visit=><li key={visit.id}>{visit.title} <button type="button" className="ww-secondary" onClick={()=>{
    if(change(old=>setStopVisited(old,visit,false),''))setStatus('Visit mark removed.');else setStatus('Could not save this change.');
   }}>Remove visit mark</button></li>)}</ul></div>}
   <p className="ww-small">Only checked stops count as visited. You can still plan to visit the same place again.</p>
   <button type="button" className="ww-secondary" onClick={()=>{
    if(change(old=>setTripDayReviewed(old,date,!reviewed),''))setStatus(reviewed?'Day review reopened.':'Day marked reviewed.');
    else setStatus('Could not save this change.');
   }}>{reviewed?'Undo day review':'Mark day reviewed'}</button>
   {status&&<p role="status" className="ww-small">{status}</p>}
  </>}
 </details></div>;
}

export function TripPlanList({plans,dateAt}:{
 plans:SavedItinerary[];dateAt:(start:string,index:number)=>string;
}){
 const [selections,setSelections]=useState(()=>plans.map(plan=>[plan.id,readTripLifecycle(plan.id)] as const));
 useEffect(()=>{
  const refresh=(event?:Event)=>{
   if(event instanceof StorageEvent&&event.key!==null&&!event.key.startsWith(lifecycleKeyPrefix))return;
   setSelections(plans.map(plan=>[plan.id,readTripLifecycle(plan.id)] as const));
  };
  refresh();
  window.addEventListener('storage',refresh);window.addEventListener(lifecycleEvent,refresh);
  return()=>{window.removeEventListener('storage',refresh);window.removeEventListener(lifecycleEvent,refresh);};
 },[plans]);
 const lifeById=new Map(selections),archived=plans.filter(plan=>lifeById.get(plan.id)?.stage==='finished');
 const active=plans.filter(plan=>lifeById.get(plan.id)?.stage!=='finished');
 const card=(plan:SavedItinerary)=>{
  const headingId='saved-trip-'+encodeURIComponent(plan.id);
  const continuation=destinationCountry(plan.destination)?tripCityLabel(plan.destination):'';
  const life=lifeById.get(plan.id),stage=life?.stage||'planning';
  return <article key={plan.id} data-scroll-item className="ww-panel ww-saved-trip">
   <div className="ww-saved-trip-copy"><div className="ww-saved-trip-head"><h3 id={headingId}>{plan.name}</h3><span className="ww-saved-trip-stage">{tripStageName[stage]}</span></div>
    <p className="ww-small ww-saved-trip-meta">{plan.destination} · {plan.startDate} to {dateAt(plan.startDate,plan.days.length-1)}</p></div>
   <div className="ww-trip-actions">
   <Link className="ww-secondary ww-saved-trip-open" aria-label={plan.destination+' · '+plan.days.length+' days · '+plan.name} to={'/trip/pip/'+encodeURIComponent(plan.id)}>Open plan</Link>
   {continuation&&<Link className="ww-secondary ww-saved-trip-open" aria-label={'Continue from here: '+continuation} aria-describedby={headingId} to="/trip#trip-starter" state={{continueFrom:plan.id}}>Continue from here</Link>}
   </div>
  </article>;
 };
 return <>
  {active.length>0&&<ScrollablePanel label="Saved trips list" initialItems={3} mobileOnly><section className="ww-saved-trips" aria-label="Saved itineraries">{active.map(card)}</section></ScrollablePanel>}
  {archived.length>0&&<details className="ww-panel ww-trip-archive">
   <summary>Archived trips ({archived.length})</summary>
   <p className="ww-small">{archived.reduce((total,plan)=>total+(lifeById.get(plan.id)?.visits.length||0),0)} confirmed visits across these trips</p>
   <ScrollablePanel label="Archived trips list" initialItems={3} mobileOnly><section className="ww-saved-trips" aria-label="Archived itineraries">{archived.map(card)}</section></ScrollablePanel>
  </details>}
 </>;
}


function ArchiveSpending({report}:{report:TripReportSpending}){
 const budget=report.budget;
 const amount=(n:number,code:string)=>money(n,code)+' '+code;
 return <section className="ww-report-spending" aria-label="Trip report spending">
  <h4>Budget and recorded spending</h4>
  <p className="ww-small">Only payments linked to this trip count, including advance purchases. Amounts are not converted.</p>
  {budget?<dl>
   <div><dt>Budget:</dt><dd>{amount(budget.planned,budget.currency)}</dd></div>
   <div><dt>Recorded against budget:</dt><dd>{budget.recorded===undefined?'No linked payments in '+budget.currency:amount(budget.recorded,budget.currency)}</dd></div>
   {budget.balance!==undefined&&<div><dt>{tripReportBalanceLabel(report)}:</dt><dd>{amount(Math.abs(budget.balance),budget.currency)}</dd></div>}
  </dl>:<p>{report.budgetIntent?'Planned budget: '+plannedBudgetIntentLabel(report.budgetIntent):'No budget set.'}</p>}
  {tripReportHasOtherCurrencies(report)&&<p className="ww-small">{mixedTripCurrencyNote}</p>}
  {report.currencies.length?<details><summary>Linked payments by category</summary>
   {report.currencies.map(row=><section key={row.currency} aria-label={'Linked payments in '+row.currency}>
    <h5>{row.currency} · {amount(row.total,row.currency)}</h5>
    <dl>{row.categories.map(([label,total])=><div key={label}><dt>{label}</dt><dd>{amount(total,row.currency)}</dd></div>)}</dl>
   </section>)}
  </details>:<p>No linked payments recorded.</p>}
  {report.currencies.length>0&&<details><summary>Linked payments by date</summary>
   <TripReportDailyCharts spending={report}/>
  </details>}
 </section>;
}
