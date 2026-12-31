import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {FiCalendar,FiFileText} from 'react-icons/fi';
import {StayTransportForm} from './ItineraryControls';

export default function ItineraryCalendar({dates,active,onSelect,accommodation,transport,onSaveLogistics,onDayPicked,preview,surface='all',stayEditor,openStayEditor,onStayClose,calendarLabel,dayIds,calendarActions}: {dates: string[]; active: number; onSelect: (index: number)=>void; accommodation:string; transport:string; onSaveLogistics?:(details:{accommodation:string;transport:string})=>void; onDayPicked:()=>void; preview:boolean;surface?:'all'|'calendar'|'logistics';stayEditor?:ReactNode;openStayEditor?:boolean;onStayClose?:()=>void;calendarLabel?:string;dayIds?:readonly string[];calendarActions?:ReactNode}){
 const logisticsDialog=useRef<HTMLDialogElement>(null);
 const calendarDisclosure=useRef<HTMLDetailsElement>(null);
 const [browsingMonth,setBrowsingMonth]=useState<string|null>(null);
 const [editingLogistics,setEditingLogistics]=useState(false);
 const [logisticsOpen,setLogisticsOpen]=useState(false);
 useEffect(()=>{if(openStayEditor&&logisticsDialog.current&&!logisticsDialog.current.open){const menu=logisticsDialog.current.closest('details.ww-studio-menu');if(menu instanceof HTMLDetailsElement)menu.open=true;setEditingLogistics(false);setLogisticsOpen(true);logisticsDialog.current.showModal();}},[openStayEditor]);
 function dismissLogistics(){
  const dialog=logisticsDialog.current;
  if(!dialog)return;
  dialog.close();
  const menu=dialog.closest('details.ww-studio-menu');
  if(menu instanceof HTMLDetailsElement)menu.open=false;
 }
 const hasLogistics=Boolean(accommodation||transport);
 const date=dates[active],displayMonth=browsingMonth??date.slice(0,7),[year,month]=displayMonth.split('-').map(Number);
 const first=new Date(displayMonth+'-01T12:00:00Z');
 const last=new Date(first);last.setUTCFullYear(year,month,0);
 const offset=(first.getUTCDay()+6)%7,count=last.getUTCDate();
 const months=Array.from(new Set(dates.map(day=>day.slice(0,7))));
 return <>
  {surface!=='logistics'&&<details className="ww-trip-date-picker" ref={calendarDisclosure} onToggle={event=>{if(!event.currentTarget.open)setBrowsingMonth(null);}}>
   <summary role="button" aria-label="Calendar"><FiCalendar aria-hidden="true"/><span className="ww-calendar-copy">{calendarLabel||'Calendar'}</span></summary>
   <section className="ww-panel ww-trip-panel ww-trip-calendar-panel" aria-label="Trip calendar">
  <div className="ww-trip-section-heading"><div><span className="ww-kicker">TRIP CALENDAR</span><h2 className="ww-section-title">{first.toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}</h2></div>
   <span className="ww-trip-calendar-dates"><FiCalendar aria-hidden="true"/> {dates[0]}{dates.length>1?' to '+dates[dates.length-1]:''}</span>
  </div>
  {dayIds&&<label className="ww-small">Jump to day <select aria-label="Itinerary day" value={dayIds[active]} onChange={event=>{const index=dayIds.indexOf(event.target.value);if(index>=0){onSelect(index);if(calendarDisclosure.current)calendarDisclosure.current.open=false;onDayPicked();}}}>{dates.map((d,i)=><option key={dayIds[i]} value={dayIds[i]}>Day {i+1} · {d}</option>)}</select></label>}
  {months.length>1&&<label className="ww-small">Calendar month <select aria-label="Calendar month" value={displayMonth} onChange={event=>setBrowsingMonth(event.target.value)}>{months.map(key=><option key={key} value={key}>{new Date(key+'-01T12:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}</option>)}</select></label>}
   <div className="ww-pip-calendar">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><small key={d}>{d}</small>)}{Array.from({length:offset},(_,i)=><span key={'blank'+i}/>)}{Array.from({length:count},(_,i)=>{
    const d=displayMonth+'-'+String(i+1).padStart(2,'0'),index=dates.indexOf(d);
    return <button type="button" key={d} disabled={index<0} aria-pressed={d===date} onClick={()=>{onSelect(index);if(calendarDisclosure.current)calendarDisclosure.current.open=false;onDayPicked();}}>{i+1}{index>=0&&<small>Day {index+1}</small>}</button>;
   })}</div>
   {calendarActions}
   </section></details>}
  {surface!=='calendar'&&(hasLogistics||onSaveLogistics||stayEditor)&&<div className="ww-trip-notes-indicator">
   <button type="button" className="ww-secondary" onClick={()=>{setEditingLogistics(!hasLogistics&&Boolean(onSaveLogistics));setLogisticsOpen(true);logisticsDialog.current?.showModal();}} aria-haspopup="dialog">
    {hasLogistics?<><FiFileText aria-hidden="true"/> Stay &amp; transport</>:'Add stay & transport'}
   </button>
   <dialog className="ww-panel ww-trip-note-summary ww-trip-notes-dialog" ref={logisticsDialog} aria-labelledby="trip-travel-notes" onCancel={event=>{if(event.target!==event.currentTarget)return;event.preventDefault();dismissLogistics();}} onClose={()=>{if(logisticsDialog.current?.open)return;setEditingLogistics(false);setLogisticsOpen(false);onStayClose?.();}}>
    <div><h3 id="trip-travel-notes">Stay &amp; transport</h3><p className="ww-small">For the whole trip</p></div>
    {logisticsOpen&&stayEditor}
    {!editingLogistics&&<dl>{accommodation&&<div><dt>Staying near</dt><dd>{accommodation}</dd></div>}
     {transport&&<div><dt>Getting around</dt><dd>{transport}</dd></div>}</dl>}
    {editingLogistics&&onSaveLogistics&&<StayTransportForm accommodation={accommodation} transport={transport} preview={preview} onSave={onSaveLogistics}/>}
    <div className="ww-trip-actions">
     {!editingLogistics&&onSaveLogistics&&<button type="button" className="ww-secondary" onClick={()=>setEditingLogistics(true)}>Edit stay &amp; transport</button>}
     <button type="button" className="ww-secondary" onClick={dismissLogistics}>Close</button>
    </div>
   </dialog>
  </div>}
 </>;
}
