import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {workspaceStorageEventKey} from '../../utils/deviceWorkspaceScope';
import PublicArtwork from './PublicArtwork';
import {ACTIVE_JOURNEY_LIMIT,activeJourneyLimitMessage,journeyDatesPassed,journeyStatus} from '../../utils/journeyCapacity';
import ScrollablePanel from './ScrollablePanel';
import {memoriesByDay,tripMemories} from '../../utils/tripMemories';
import {useEffect,useId,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {readItineraries} from '../../utils/pipItinerary.mjs';
import type {EditableDay,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {
 buildTripReport,lifecycleEvent,lifecycleKey,lifecycleKeyPrefix,readTripLifecycle,readTripLifecycleForWrite,setStopVisited,
 setTripDayReviewed,tripStageName,writeTripLifecycle,
} from '../../utils/tripLifecycle.mjs';
import type {TripLifecycle as Lifecycle} from '../../utils/tripLifecycle.mjs';
import {destinationCountry,tripCityLabel} from '../../utils/itineraryDestination';
import type {Expense} from '../../utils/tripPlan.mjs';
import type {StayDraft} from '../../utils/stayDraft';
import {stayFinanceReportText,summarizeStayFinance} from '../../utils/stayFinance';
import {money} from '../../utils/tripPlan.mjs';
import {mixedTripCurrencyNote,plannedBudgetIntentLabel,tripReportBalanceLabel,tripReportHasOtherCurrencies,tripReportSpending,tripReportSpendingText,tripReportVisitMap,type TripReportSpending} from '../../utils/tripInsights';
import {TripReportDailyCharts,VisitedPlacesOverview} from './TripReportVisuals';
import './tripLifecycle.css';

type Change=(next:(current:Lifecycle)=>Lifecycle,note:string)=>boolean;
export function useTripLifecycle(id:string,enabled:boolean){
 const storage=workspaceLocalStorage();
 const [life,setLife]=useState(()=>enabled?readTripLifecycle(id):null);
 const [feedback,setFeedback]=useState('');
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!enabled)return;
  const refresh=(event:Event)=>{
   if(event instanceof StorageEvent&&workspaceStorageEventKey(event)!==null&&workspaceStorageEventKey(event)!==lifecycleKey(id))return;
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
   if(!readItineraries().some(plan=>plan.id===id))throw Error('This trip is no longer on this device.');
   const saved=writeTripLifecycle(id,next(readTripLifecycleForWrite(id,storage)),storage);
   setLife(saved);setError('');setFeedback(note);
   window.dispatchEvent(new Event(lifecycleEvent));
   return true;
  }catch(reason){
   const message=reason instanceof Error?reason.message:'';
   setError(/^(?:Saved trip records could not be read|This trip has reached|This trip is no longer|This trip changed)/.test(message)?message:'This browser could not save this change. The earlier record was not replaced.');setFeedback('');
   return false;
  }
 };
 return {life,change,feedback,error};
}

const memoryDate=new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const readableDate=(date:string)=>memoryDate.format(new Date(date+'T12:00:00Z'));
function DayByDayMemories({memories}:{memories:ReturnType<typeof tripMemories>}){
 const days=memoriesByDay(memories);
 const [selected,setSelected]=useState('');
 const label=useId();
 const day=days.find(item=>item.date===selected)??days.filter(item=>item.recorded.length>0).at(-1)??days[0];
 const planned=day?.planned.length??0;
 const offPlan=new Set(memories.offPlanVisits.map(item=>item.id));
 return <details className="ww-trip-inline ww-memories-days">
  <summary>Compare the saved plan with recorded visits</summary>
  {day?<section aria-labelledby={label}>
   <div className="ww-trip-lifecycle-header">
    <h3 id={label}>Day by day</h3>
    {days.length>1&&<label>Day <select aria-label="Memory date" value={day.date} onChange={e=>setSelected(e.target.value)}>
     {days.map(item=><option key={item.date} value={item.date}>{readableDate(item.date)}</option>)}
    </select></label>}
   </div>
   <p className="ww-small">{days.length===1&&<><time dateTime={day.date}>{readableDate(day.date)}</time> · </>}{planned} planned · {day.recorded.length} recorded that day</p>
   <ScrollablePanel key={day.date} label="Planned versus visited list" initialItems={5} mobileItems={4} compactOnMobile>
    <ul className="ww-memory-rows">
     {day.planned.map(row=><li data-scroll-item key={row.id}>
      <strong>{row.title}</strong>
      <small>{row.plannedTime?'Planned '+row.plannedTime+' · ':''}{row.actualVisit
       ?<>Visited{row.actualVisit.date!==day.date&&<> on <time dateTime={row.actualVisit.date}>{readableDate(row.actualVisit.date)}</time></>}</>
       :'Not marked visited'}</small>
     </li>)}
     {day.otherVisits.map(visit=><li data-scroll-item key={'visit:'+visit.id}>
      <strong>{visit.title}</strong><small>{offPlan.has(visit.id)?'Recorded visit · Not on the saved plan':'Recorded visit · Planned for another day'}</small>
     </li>)}
    </ul>
   </ScrollablePanel>
   <p className="ww-small">Not marked visited means unconfirmed, not canceled.</p>
  </section>:<p>No stops or visits to compare yet.</p>}
 </details>;
}

export function TripLifecyclePanel({plan,life,expenses,stays=[],onStart,onFinish,onReopen,feedback,error,surface="all"}:{
 plan:SavedItinerary;life:Lifecycle;expenses:Expense[];stays?:readonly StayDraft[];onStart:()=>boolean;onFinish:()=>boolean;onReopen:()=>boolean;feedback:string;error:string;surface?:"all"|"management"|"memories";
}){
 const [confirm,setConfirm]=useState<'finish'|'reopen'|null>(null),[downloadError,setDownloadError]=useState('');
 // If another tab/cloud sync changed the trip during an open confirmation,
 // close the stale action. The mutation callback rechecks storage as well.
 const planVersion=JSON.stringify([plan.id,plan.startDate,plan.days.map(day=>[day.id,day.items.map(stop=>stop.id)])]);
 useEffect(()=>setConfirm(null),[life.stage,planVersion]);
 const memories=tripMemories(plan,life);
 const archived=life.stage==='finished';
 const past=journeyDatesPassed(plan);
 const spending=archived?tripReportSpending(plan,expenses):null;
 const mapped=archived?tripReportVisitMap(plan,life):null;
 const lodging=summarizeStayFinance(stays,expenses,plan.id);
 const lodgingText=stayFinanceReportText(lodging);
 const [preparingVisual,setPreparingVisual]=useState(false);
 function apply(action:()=>boolean){if(action())setConfirm(null);}
 async function download(visual=false){
  try{
   if(!spending||!mapped)return;
   const reportText=buildTripReport(plan.name,plan.destination,life)+'\n\n'+tripReportSpendingText(spending)+(lodgingText?'\n\n'+lodgingText:'')+'\n';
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
 const manage=surface!=="memories",journal=surface!=="management";
 const exportControls=archived&&life.report&&<div className="ww-trip-actions"><button type="button" className="ww-link-button" onClick={()=>void download()}>Download trip summary</button><button type="button" className="ww-secondary" disabled={preparingVisual} onClick={()=>void download(true)}>{preparingVisual?'Preparing visual summary…':'Download visual summary'}</button>{downloadError&&<p role="alert">{downloadError}</p>}</div>;
 return <section className="ww-panel ww-trip-panel ww-trip-lifecycle" aria-label={manage?"Trip status":"Travel memories"}>
  {manage&&<><div className="ww-trip-lifecycle-header"><div className="ww-trip-status-label"><h2>Trip status</h2><span className="ww-trip-status-badge">{tripStageName[life.stage]}</span></div>
   {life.stage==='planning'&&!confirm&&<div className="ww-trip-actions"><button type="button" className="ww-secondary" onClick={onStart}>Start trip</button><button type="button" className="ww-secondary" onClick={()=>setConfirm('finish')}>Archive trip</button></div>}
   {life.stage==='traveling'&&!confirm&&<button type="button" className="ww-secondary" onClick={()=>setConfirm('finish')}>End trip</button>}
   {archived&&!confirm&&<button type="button" className="ww-secondary" onClick={()=>setConfirm('reopen')}>Reopen trip</button>}
  </div>
  {confirm&&<div className="ww-trip-inline ww-memory-confirm" role="group" aria-label={confirm==='finish'?'Confirm end of trip':'Confirm reopening trip'}>
   {confirm==='finish'?<p>{life.stage==='planning'?'Move this plan to Archived trips? You can still open it or reopen it later.':'Finish and move this trip to Archived trips? Stops you haven’t checked won’t count as visited. You can still open the trip or reopen it later.'}</p>
    :<p>{past?'Reopen this trip to edit its plan? It stays in history until you choose new dates. Saved visits stay.':'Move this trip back to your active list? Saved visits stay, and you can edit the plan again.'}</p>}
   <div className="ww-trip-actions">
    <button type="button" onClick={()=>apply(confirm==='finish'?onFinish:onReopen)}>{confirm==='finish'?(life.stage==='planning'?'Confirm archive':'Finish & archive'):'Confirm reopen'}</button>
    <button type="button" className="ww-secondary" onClick={()=>setConfirm(null)}>Cancel</button>
   </div>
  </div>}
  {feedback&&<p className="ww-small" role="status">{feedback}</p>}
  {error&&<p className="ww-small ww-trip-error" role="alert">{error}</p>}
  {exportControls}</>}
  {journal&&<>
  <dl className="ww-memory-summary" aria-label="Travel memories at a glance"><div><dt>Visits recorded</dt><dd>{memories.visits.length}</dd></div><div><dt>Days reviewed</dt><dd>{life.reviewedDates.length}</dd></div><div><dt>Travel notes</dt><dd>{memories.notes.length}</dd></div></dl>
  <div className="ww-memory-journal">
  <section className="ww-trip-inline" aria-label="Recorded visits">
   <h3>Recorded visits</h3>
   {memories.visits.length>0?<ScrollablePanel label="Recorded visits list" initialItems={5} mobileItems={4} compactOnMobile><ol className="ww-memory-rows ww-memory-timeline">{memories.visits.map((visit,index)=><li data-scroll-item key={visit.id}>
    {(index===0||memories.visits[index-1].date!==visit.date)&&<small><time dateTime={visit.date}>{readableDate(visit.date)}</time></small>}<strong>{visit.title}</strong>
   </li>)}</ol></ScrollablePanel>:<p>No visits recorded. {archived?'Only places marked visited are counted.':<>Open <Link to={'/trip/pip/'+encodeURIComponent(plan.id)+'?view=plan'}>a day in your itinerary</Link> to mark places you visited.</>}</p>}
  </section>
  <section className="ww-trip-inline" aria-label="Trip notes">
   <h3>Trip notes</h3>
   {memories.notes.length>0?<ScrollablePanel label="Trip notes list" initialItems={3} compactOnMobile><ul className="ww-memory-rows">{memories.notes.map(note=><li data-scroll-item key={note.date}><small><time dateTime={note.date}>{readableDate(note.date)}</time></small>{note.title&&<strong>{note.title}</strong>}<p>{note.text}</p></li>)}</ul></ScrollablePanel>:<p>No saved travel notes.</p>}
  </section>
  </div>
  {lodging.rows.length>0&&<details className="ww-trip-inline" aria-label="Accommodation summary"><summary>Accommodation summary</summary>
   <p className="ww-small">Saved stays, not confirmed visits. Actual payments are already included in spending.</p>
   <ul>{lodging.rows.map(row=><li key={row.id}><strong>{row.name}</strong> · {row.checkIn??'Check-in not set'} to {row.checkOut??'Checkout not set'}{row.nights!==null?` · ${row.nights} ${row.nights===1?'night':'nights'}`:''}
    <p>Estimated: {row.estimate?money(row.estimate.total,row.estimate.currency)+' '+row.estimate.currency:'Not set'}. Linked payments: {row.paid.length?row.paid.map(payment=>money(payment.total,payment.currency)+' '+payment.currency).join(' + '):'None recorded'}.</p>
    {row.missingPaymentIds.length>0&&<small>Some linked payments cannot be verified.</small>}
   </li>)}</ul>
  </details>}
  {archived&&life.report&&<section className="ww-trip-lifecycle-report" aria-label="Trip summary">
   <h3>Trip summary</h3><p>{life.report.from} to {life.report.to} · {life.report.days} planned {life.report.days===1?'day':'days'} · {life.reviewedDates.length} {life.reviewedDates.length===1?'date':'dates'} reviewed</p>
   <p>{life.visits.length} {life.visits.length===1?'visit':'visits'} recorded · {life.report.unconfirmed} planned {life.report.unconfirmed===1?'stop':'stops'} not marked visited</p>
   <details><summary>See recorded visits</summary>
    <h4>Recorded visits</h4>
    {life.visits.length>0?<ScrollablePanel label="Archived visits list" initialItems={4} compactOnMobile><ul className="ww-memory-rows">{memories.visits.map(visit=><li data-scroll-item key={visit.id}><strong>{visit.title}</strong><small><time dateTime={visit.date}>{readableDate(visit.date)}</time></small></li>)}</ul></ScrollablePanel>:<p>No visits recorded.</p>}
   </details>
   {mapped&&life.visits.length>0&&<details><summary>Visited places map</summary><VisitedPlacesOverview report={mapped}/></details>}
   {spending&&<ArchiveSpending report={spending}/>}
   <p className="ww-small">Both summaries are saved on this device. The visual copy is an HTML file that opens offline. Nothing is uploaded.</p>
   <div className="ww-trip-actions"><Link to={'/trip/pip/'+encodeURIComponent(plan.id)+'?view=overview'}>Export from Overview</Link><Link to={'/trip?plan='+encodeURIComponent(plan.id)+'#trip-budget'}>See linked trip spending</Link></div>
  </section>}
  <DayByDayMemories key={plan.id} memories={memories}/>
  <small className="ww-small">Visits and notes stay on this device, with optional private workspace sync. Individual itinerary copies do not include them.</small>
  </>}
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

export function TripPlanList({plans,dateAt,now}:{
 plans:SavedItinerary[];dateAt:(start:string,index:number)=>string;now:Date;
}){
 const history=useRef<HTMLDetailsElement>(null);
 const [selections,setSelections]=useState(()=>plans.map(plan=>[plan.id,readTripLifecycle(plan.id)] as const));
 useEffect(()=>{
  const refresh=(event?:Event)=>{
   if(event instanceof StorageEvent&&workspaceStorageEventKey(event)!==null&&!workspaceStorageEventKey(event)?.startsWith(lifecycleKeyPrefix))return;
   setSelections(plans.map(plan=>[plan.id,readTripLifecycle(plan.id)] as const));
  };
  refresh();
  window.addEventListener('storage',refresh);window.addEventListener(lifecycleEvent,refresh);
  return()=>{window.removeEventListener('storage',refresh);window.removeEventListener(lifecycleEvent,refresh);};
 },[plans]);
 const lifeById=new Map(selections);
 const statusById=new Map(plans.map(plan=>[plan.id,journeyStatus(plan,lifeById.get(plan.id)?.stage??'planning',undefined,now)]));
 const archived=plans.filter(plan=>statusById.get(plan.id)!=='active').sort((a,b)=>dateAt(b.startDate,b.days.length-1).localeCompare(dateAt(a.startDate,a.days.length-1)));
 const pastCount=archived.filter(plan=>statusById.get(plan.id)==='past').length;
 const active=plans.filter(plan=>statusById.get(plan.id)==='active').sort((a,b)=>Number(lifeById.get(b.id)?.stage==='traveling')-Number(lifeById.get(a.id)?.stage==='traveling')||a.startDate.localeCompare(b.startDate));
 const atLimit=active.length>=ACTIVE_JOURNEY_LIMIT;
 const card=(plan:SavedItinerary,featured=false)=>{
  const headingId='saved-trip-'+encodeURIComponent(plan.id);
  const continuation=destinationCountry(plan.destination)?tripCityLabel(plan.destination):'';
  const life=lifeById.get(plan.id),stage=life?.stage||'planning';
  const lastDay=dateAt(plan.startDate,plan.days.length-1);
  const datesPassed=statusById.get(plan.id)==='past';
  const inHistory=statusById.get(plan.id)!=='active';
  const stops=plan.days.flatMap(day=>day.items),visited=new Set(life?.visits.map(visit=>visit.id));
  const confirmed=stops.filter(stop=>visited.has(stop.id)).length;
  return <article key={plan.id} data-scroll-item data-stage={stage} data-featured={featured||undefined} className="ww-panel ww-saved-trip">
   {featured&&<PublicArtwork src="/guide/my-trip-companions.webp" className="ww-fieldnotes-journey-art" alt="Two separate travel scenes: a woman raises her camera at an old-city viewpoint on the left and a man looks over the coast on the right" width={1600} height={600} loading="lazy" decoding="async"/>}
   <div className="ww-saved-trip-copy"><div className="ww-saved-trip-head"><h3 id={headingId}>{plan.name}</h3><span className="ww-saved-trip-stage">{datesPassed?'Dates passed':stage==='traveling'?'In progress':tripStageName[stage]}</span></div>
    <p className="ww-small ww-saved-trip-meta"><span>{plan.destination}</span> · {plan.startDate} to {lastDay}</p>
    {datesPassed&&<p className="ww-small">Your travel dates have passed. <Link to={'/trip/pip/'+encodeURIComponent(plan.id)+'?view=memories'} style={{textDecoration:"underline"}}>Review your memories</Link> whenever you’re ready.</p>}
    <p className="ww-saved-trip-progress">{plan.days.length} {plan.days.length===1?'day':'days'} · {stops.length?confirmed+' of '+stops.length+' planned stops visited':'No stops planned yet'}</p>
    {stops.length>0&&<progress className="ww-journey-progress" max={stops.length} value={confirmed} aria-label={'Confirmed visits for '+plan.name}/>}</div>
   <div className="ww-trip-actions">
   <Link className="ww-secondary ww-saved-trip-open" aria-label={plan.destination+' · '+plan.days.length+' days · '+plan.name} to={'/trip/pip/'+encodeURIComponent(plan.id)+(inHistory?'?view=memories':'')}>{inHistory?'View memories':'Continue plan'}</Link>
    {inHistory&&<details className="ww-journey-more"><summary>History options</summary>
     <p className="ww-small">{datesPassed?'To restore an active trip, change its dates.':'Open memories to reopen this trip.'}</p>
     <Link className="ww-secondary ww-saved-trip-open" to={'/trip/pip/'+encodeURIComponent(plan.id)+'?view=plan&page=settings'}>{datesPassed?'Restore or delete plan':'Manage or delete plan'}</Link>
    </details>}
   {continuation&&!atLimit&&<details className="ww-journey-more"><summary>More journey options</summary><Link className="ww-secondary ww-saved-trip-open ww-saved-trip-continuation" aria-label={'Continue from here: '+continuation} aria-describedby={headingId} to="/trip#trip-starter" state={{continueFrom:plan.id}}>Continue from here</Link></details>}

   </div>
   {featured&&<p className="ww-small">Different journeys. One little travel companion.</p>}
  </article>;
 };
 return <>
  {pastCount>0&&<div className="ww-panel ww-trip-lifecycle ww-trip-lifecycle-header"><p className="ww-small" role="status">{pastCount} past {pastCount===1?'trip has':'trips have'} moved to your trip history. Your plans, memories and spending records are kept.</p><button type="button" className="ww-secondary" onClick={()=>{if(history.current){history.current.open=true;history.current.querySelector('summary')?.focus();}}}>View history</button></div>}
  {active.length>0&&<ScrollablePanel label="Saved trips list" initialItems={3} mobileItems={3} compactOnMobile><section className="ww-saved-trips" aria-label="Saved itineraries">{active.map((plan,index)=>card(plan,index===0))}</section></ScrollablePanel>}
  {atLimit&&<p className="ww-small">{activeJourneyLimitMessage()}</p>}
  {archived.length>0&&<details className="ww-panel ww-trip-archive" ref={history}>
   <summary>Archived trips ({archived.length})</summary>
   <p className="ww-small">{archived.reduce((total,plan)=>total+(lifeById.get(plan.id)?.visits.length||0),0)} confirmed visits across these trips</p>
   <ScrollablePanel label="Archived trips list" initialItems={3} mobileItems={3} compactOnMobile><section className="ww-saved-trips" aria-label="Archived itineraries">{archived.map(plan=>card(plan))}</section></ScrollablePanel>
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
