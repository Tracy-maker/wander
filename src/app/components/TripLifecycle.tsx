import {useEffect,useId,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import type {ReactNode} from 'react';
import {FiEdit2,FiFileText} from 'react-icons/fi';
import type {EditableDay,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {
 buildTripReport,dailyNoteLimit,dailyNoteTitleLimit,lifecycleEvent,lifecycleKey,lifecycleKeyPrefix,readTripLifecycle,readTripLifecycleForWrite,setStopVisited,
 setTripDayNote,setTripDayReviewed,tripStageName,writeTripLifecycle,
} from '../../utils/tripLifecycle.mjs';
import type {TripLifecycle as Lifecycle} from '../../utils/tripLifecycle.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import {money} from '../../utils/tripPlan.mjs';
import {mixedTripCurrencyNote,tripReportBalanceLabel,tripReportHasOtherCurrencies,tripReportSpending,tripReportSpendingText,tripReportVisitMap,type TripReportSpending} from '../../utils/tripInsights';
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
 const archived=life.stage==='finished';
 const [includeNotes,setIncludeNotes]=useState(false);
 useEffect(()=>setIncludeNotes(false),[plan.id,archived]);
 const spending=archived?tripReportSpending(plan,expenses):null;
 const mapped=archived?tripReportVisitMap(plan,life):null;
 const [preparingVisual,setPreparingVisual]=useState(false);
 function apply(action:()=>boolean){if(action())setConfirm(null);}
 async function download(visual=false){
  try{
   if(!spending||!mapped)return;
   const reportText=buildTripReport(plan.name,plan.destination,life,{includeNotes})+'\n\n'+tripReportSpendingText(spending)+'\n';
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
    :<p>Move this trip back to your active list? Saved visits and notes stay, and you can edit the plan again.</p>}
   <div className="ww-trip-actions">
    <button type="button" onClick={()=>apply(confirm==='finish'?onFinish:onReopen)}>{confirm==='finish'?'Finish & archive':'Confirm reopen'}</button>
    <button type="button" className="ww-secondary" onClick={()=>setConfirm(null)}>Cancel</button>
   </div>
  </div>}
  {feedback&&<p className="ww-small" role="status">{feedback}</p>}
  {error&&<p className="ww-small ww-trip-error" role="alert">{error}</p>}
  <p className="ww-small">Trip status, visits and daily notes stay in this browser. They aren’t synced with your itinerary.</p>
  {archived&&life.report&&<section className="ww-trip-lifecycle-report" aria-label="Trip summary">
   <h3>Trip summary</h3><p>{life.report.from} to {life.report.to} · {life.report.days} planned {life.report.days===1?'day':'days'} · {life.reviewedDates.length} {life.reviewedDates.length===1?'date':'dates'} reviewed</p>
   <p>{life.visits.length} {life.visits.length===1?'visit':'visits'} recorded · {life.report.unconfirmed} planned {life.report.unconfirmed===1?'stop':'stops'} not marked visited</p>
   <details><summary>See visits and notes</summary>
    <h4>Recorded visits</h4>
    {life.visits.length>0?<ul>{[...life.visits].sort((a,b)=>a.date.localeCompare(b.date)).map(visit=><li key={visit.id}><time>{visit.date}</time> · {visit.title}</li>)}</ul>:<p>No visits recorded.</p>}
    <h4>Daily notes</h4>
    {life.notes.length>0?<ol className="ww-journal-list">{[...life.notes].sort((a,b)=>b.date.localeCompare(a.date)).map(note=><li key={note.date}><JournalPost note={note}/></li>)}</ol>:<p>No notes recorded.</p>}
   </details>
   {mapped&&life.visits.length>0&&<details><summary>Visited places map</summary><VisitedPlacesOverview report={mapped}/></details>}
   {spending&&<ArchiveSpending report={spending}/>}
   <label className="ww-report-notes-option"><input type="checkbox" checked={includeNotes} onChange={event=>setIncludeNotes(event.target.checked)}/> Include daily notes in the download</label>
   <p className="ww-small">Both summaries are saved on this device. The visual copy is an HTML file that opens offline. Nothing is uploaded.</p>
   <div className="ww-trip-actions"><button type="button" className="ww-secondary" onClick={()=>void download()}>Download trip summary</button>
    <button type="button" className="ww-secondary" disabled={preparingVisual} onClick={()=>void download(true)}>{preparingVisual?'Preparing visual summary…':'Download visual summary'}</button>
    <Link to={'/trip?plan='+encodeURIComponent(plan.id)+'#trip-budget'}>See linked trip spending</Link></div>
   {downloadError&&<p role="alert">{downloadError}</p>}
  </section>}
 </section>;
}

export function TripDayNoteForm({date,life,change,onStatus:setStatus,onSaved,onCancel,allowArchived=false,compact=false}:{
 date:string;life:Lifecycle;change:Change;onStatus:(status:string)=>void;onSaved?:()=>void;onCancel?:()=>void;allowArchived?:boolean;compact?:boolean;
}){
 const savedNote=life.notes.find(note=>note.date===date);
 const currentNote=savedNote?.text||'',currentTitle=savedNote?.title||'';
 const [draft,setDraft]=useState(currentNote);
 const [title,setTitle]=useState(currentTitle);
 const noteHelp=useId(),noteCount=useId(),titleCount=useId();
 useEffect(()=>{setDraft(currentNote);setTitle(currentTitle);},[currentNote,currentTitle]);
 return <form className={'ww-note-editor'+(compact?' ww-note-compact':'')} aria-label="Daily note" onSubmit={event=>{
    event.preventDefault();
    if(!draft.trim()&&!title.trim())return;
    if(change(old=>setTripDayNote(old,{date,text:draft,title},{allowArchived}),'')){setStatus('Day note saved.');onSaved?.();}
    else setStatus('Could not save this change.');
   }}>
    <label>Note title (optional)<input type="text" aria-describedby={titleCount} maxLength={dailyNoteTitleLimit} value={title} onChange={event=>{setTitle(event.target.value);setStatus('');}} placeholder="e.g. A rainy afternoon"/></label>
    {compact?<span className="sr-only" id={titleCount}>{title.length} of {dailyNoteTitleLimit} characters</span>:
     <div className="ww-day-note-hint ww-small"><span id={titleCount}>{title.length} / {dailyNoteTitleLimit} characters</span></div>}
    <label>Day note (optional)<textarea aria-describedby={compact?noteCount:noteHelp+' '+noteCount} maxLength={dailyNoteLimit} value={draft} onChange={event=>{setDraft(event.target.value);setStatus('');}} rows={2}/></label>
    {!compact&&<div className="ww-day-note-hint ww-small">
     <span id={noteHelp}>A line or two about this day is enough.</span>
     <span id={noteCount}>{draft.length} / {dailyNoteLimit} characters</span>
    </div>}
    <div className="ww-note-actions"><button type="submit" className="ww-note-save" disabled={(!draft.trim()&&!title.trim())||(draft.trim()===currentNote&&title.trim()===currentTitle)}>Save day note</button>
    {onCancel&&<button type="button" className="ww-secondary" onClick={onCancel}>Cancel</button>}
    {compact&&<span className="ww-note-compact-count" id={noteCount}>{draft.length} / {dailyNoteLimit}<span className="sr-only"> characters</span></span>}</div>
   </form>;
}

const journalDate=new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
function JournalPost({note,edit,showDate=true}:{note:Lifecycle['notes'][number];edit?:ReactNode;showDate?:boolean}){
 const date=new Date(note.date+'T12:00:00Z');
 return <article className="ww-journal-post">
  {(showDate||edit)&&<div className="ww-journal-post-top">{showDate&&<time dateTime={note.date}>{Number.isNaN(date.valueOf())?note.date:journalDate.format(date)}</time>}{edit}</div>}
  {note.title&&<h4>{note.title}</h4>}
  {note.text&&<p>{note.text}</p>}
 </article>;
}
type JournalProps={
 date:string;life:Lifecycle;change:Change;editable:boolean;context?:ReactNode;hasMultipleContexts?:boolean;allowArchived?:boolean;compact?:boolean;
};
function DayJournal({date,life,change,editable,context,hasMultipleContexts,allowArchived=false,compact=false}:JournalProps){
 const [status,setStatus]=useState(''),[editing,setEditing]=useState(false),[confirmDelete,setConfirmDelete]=useState(false);
 const focusRef=useRef<HTMLElement|null>(null),returnFocus=useRef(false),action=useRef<HTMLButtonElement|null>(null);
 const note=life.notes.find(entry=>entry.date===date);
 const isEditing=editable&&editing;
 useEffect(()=>{
  if(isEditing)focusRef.current?.querySelector<HTMLElement>(confirmDelete?'[data-note-keep]':'input')?.focus({preventScroll:true});
  else if(returnFocus.current){returnFocus.current=false;action.current?.focus({preventScroll:true});}
 },[isEditing,confirmDelete]);
 function closeEditor(){returnFocus.current=true;setConfirmDelete(false);setEditing(false);}
 function remove(){
  if(change(old=>setTripDayNote(old,{date,text:'',title:''},{allowArchived}),'')){closeEditor();setStatus('Day note deleted.');}
  else setStatus('Could not delete this note.');
 }
 const open=(label:string,iconOnly=false)=><button ref={action} type="button" className={'ww-journal-action'+(iconOnly?' ww-journal-edit-icon':'')} aria-label={label}
  title={iconOnly?label:undefined} onClick={()=>{setStatus('');setEditing(true);}}>{iconOnly?<FiEdit2 aria-hidden="true" focusable="false"/>:label==='Edit note'?'Edit':label}</button>;
 return <section ref={focusRef} className={'ww-journal'+(compact?' ww-journal-calendar':'')} aria-label="Travel note for the selected day">
  <header className="ww-journal-header">
   <h3><FiFileText aria-hidden="true"/> {isEditing?(note?'Edit note':'New note'):'Notes'}</h3>
   {!note&&editable&&!isEditing&&open('Add note')}
   {compact&&note&&editable&&!isEditing&&open('Edit note',true)}
  </header>
  {context&&(isEditing||hasMultipleContexts)&&<div className="ww-journal-context">{context}</div>}
  {note&&!isEditing&&<JournalPost note={note} showDate={!compact} edit={editable&&!compact?open('Edit note'):undefined}/>}
  {isEditing&&!confirmDelete&&<TripDayNoteForm date={date} life={life} change={change} allowArchived={allowArchived} compact={compact}
   onStatus={setStatus} onSaved={closeEditor} onCancel={()=>{setStatus('');closeEditor();}}/>}
  {isEditing&&note&&!confirmDelete&&<button type="button" className="ww-journal-action ww-note-delete" onClick={()=>{setStatus('');setConfirmDelete(true);}}>Delete note</button>}
  {isEditing&&confirmDelete&&<div className="ww-journal-confirm" role="group" aria-label="Confirm note deletion">
   <p>Delete this note? Your expenses won’t change.</p><div className="ww-note-actions">
   <button type="button" data-note-keep className="ww-journal-action" onClick={()=>setConfirmDelete(false)}>Keep note</button>
   <button type="button" className="ww-journal-action ww-note-delete" onClick={remove}>Confirm delete note</button>
  </div></div>}
  {!note&&!isEditing&&<p className="ww-journal-empty">{editable?'No notes for this day.':'You can add a note on this date or later.'}</p>}
  {status&&<p role="status" className="ww-small ww-journal-status">{status}</p>}
 </section>;
}

export function SpendingTripNote({planId,...props}:Omit<JournalProps,'life'|'change'|'allowArchived'|'compact'>&{planId:string}){
 const {life,change}=useTripLifecycle(planId,true);
 return life?<DayJournal {...props} life={life} change={change} allowArchived compact/>:null;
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
    }):<p>No stops on this day. You can still leave a note.</p>}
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
 </details>{allowReview&&<DayJournal key={date} date={date} life={life} change={change} editable/>}</div>;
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
  const life=lifeById.get(plan.id),stage=life?.stage||'planning';
  return <article key={plan.id} className="ww-panel ww-saved-trip">
   <div className="ww-saved-trip-copy"><div className="ww-saved-trip-head"><h3>{plan.name}</h3><span className="ww-saved-trip-stage">{tripStageName[stage]}</span></div>
    <p className="ww-small ww-saved-trip-meta">{plan.destination} · {plan.startDate} to {dateAt(plan.startDate,plan.days.length-1)}</p></div>
   <Link className="ww-secondary ww-saved-trip-open" aria-label={plan.destination+' · '+plan.days.length+' days · '+plan.name} to={'/trip/pip/'+encodeURIComponent(plan.id)}>Open plan</Link>
  </article>;
 };
 return <>
  {active.length>0&&<section className="ww-saved-trips" aria-label="Saved itineraries">{active.map(card)}</section>}
  {archived.length>0&&<details className="ww-panel ww-trip-archive">
   <summary>Archived trips ({archived.length})</summary>
   <p className="ww-small">{archived.reduce((total,plan)=>total+(lifeById.get(plan.id)?.visits.length||0),0)} confirmed visits across these trips</p>
   <section className="ww-saved-trips" aria-label="Archived itineraries">{archived.map(card)}</section>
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
  </dl>:<p>No budget set.</p>}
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
