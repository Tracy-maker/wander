import {useEffect,useRef,useState} from 'react';
import GeoapifyAttribution from './GeoapifyAttribution';
import ScrollablePanel from './ScrollablePanel';
import {ActionButton} from '../design/ActionButton';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {localClock,timeIssues,type TimeEdits} from '../../utils/whatIfTimeDraft';
import type {EditableActivity} from '../../utils/pipItinerary.mjs';

export default function WhatIfTimeHelp({items,locked,edits,estimate,onPreview,onSave,canSave,savedStart,showAll}:{
 items:EditableActivity[];locked:readonly string[];edits:TimeEdits;estimate:(start:number|undefined,entered:TimeEdits,signal:AbortSignal)=>Promise<{edits:TimeEdits;issues:string[];geoapify?:boolean}>;
 onPreview:(edits:TimeEdits)=>void;onSave:(edits:TimeEdits,signal:AbortSignal)=>Promise<void>;canSave:boolean;savedStart:number|undefined;showAll:boolean;
}){
 const [start,setStart]=useState(''),[open,setOpen]=useState(false),[times,setTimes]=useState<Record<string,{from:string;to:string}>>({});
 const [messages,setMessages]=useState<string[]>([]),[busy,setBusy]=useState(false),[checked,setChecked]=useState(false);
 const [geoapify,setGeoapify]=useState(false);
 const pending=useRef<AbortController|null>(null);
 const issues=timeIssues(items);
 const protectedIssues=issues.filter(({item})=>locked.includes(item.id));
 const openIssues=issues.filter(({item})=>!locked.includes(item.id));
 const labels:Record<string,string>={'start and end time':'Time missing','end time':'End time missing','overlapping time':'Overlap'};
 const list=(rows:typeof issues,name:string)=><ScrollablePanel label={name} initialItems={5} mobileItems={4} compactOnMobile><ul className="ww-time-issues">
  {rows.map(({item,issue})=><li data-scroll-item key={item.id}><strong>{item.title}</strong><small>{labels[issue]??issue}</small></li>)}
 </ul></ScrollablePanel>;
 const editable=items.filter(item=>!locked.includes(item.id)&&(showAll||issues.some(row=>row.item.id===item.id)));
 const needStart=savedStart===undefined&&editable.some(item=>item.id===items[0]?.id);
 const chosenStart=dayTimeSlot(start)?.from;
 useEffect(()=>()=>pending.current?.abort(),[]);
 const values=(item:EditableActivity)=>{
  const slot=dayTimeSlot(edits[item.id]??item.time);
  return times[item.id]??{from:slot?localClock(slot.from):'',to:slot&&slot.from!==slot.until?localClock(slot.until):''};
 };
 function entered(){
  const next={...edits};
  for(const [id,{from,to}] of Object.entries(times)){
   const value=from&&to?from+'–'+to:'';
   if(!dayTimeSlot(value)){setMessages([items.find(item=>item.id===id)?.title+': enter a start and an end after it.']);return null;}
   next[id]=value;
  }
  return next;
 }
 async function run(save=false){
  if(pending.current)return;
  const manual=entered();
  if(!manual)return;
  const controller=new AbortController();
  const timeout=window.setTimeout(()=>controller.abort(),60_000);
  pending.current=controller;setBusy(true);setMessages([]);
  try{
   if(save)await onSave(manual,controller.signal);
   else {
    const explicit=Object.keys(times).length>0&&!timeIssues(items.map(item=>({...item,time:manual[item.id]??item.time}))).length;
    const result=explicit?{edits:manual,issues:[],geoapify:false}:await estimate(chosenStart,manual,controller.signal);
    controller.signal.throwIfAborted();
    setMessages(result.issues);setGeoapify(result.geoapify===true);
    if(Object.keys(result.edits).length){setTimes({});onPreview(result.edits);setOpen(true);setChecked(false);}
   }
  }catch(e){if(pending.current===controller)setMessages([controller.signal.aborted?'Time check timed out. Try again.':e instanceof Error?e.message:'Times could not be checked.']);}
  finally{window.clearTimeout(timeout);if(pending.current===controller){pending.current=null;setBusy(false);}}
 }
 return <section className="ww-walk-card ww-what-if-stage" aria-label="Times in this comparison">
  <header className="ww-what-if-head ww-time-head">
   <div><h4>{issues.length?'Visit times':'Review the schedule'}</h4>
    {!!openIssues.length&&<p className="ww-small">{openIssues.length} {openIssues.length===1?'stop needs':'stops need'} attention</p>}
   </div>
   {editable.length>0&&<div className="ww-what-if-actions">
    {(issues.length>0||Object.keys(times).length>0)&&<ActionButton variant="primary" disabled={busy||(needStart&&chosenStart===undefined&&!Object.keys(times).length)} onClick={()=>void run()}>{busy?'Checking times…':Object.keys(times).length?'Review entered times':'Review suggested times'}</ActionButton>}
    <ActionButton aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Hide time details':'Edit missing details'}</ActionButton>
   </div>}
  </header>
  {needStart&&<div className="ww-what-if-head">
   <label className="ww-what-if-day">Set start time (local)<input type="time" value={start} onChange={e=>setStart(e.target.value)}/></label>
   <div className="ww-what-if-actions" role="group" aria-label="Suggested starting times">{['09:00','10:00','11:00'].map(time=><ActionButton key={time} aria-pressed={time===start} onClick={()=>setStart(time)}>{time}</ActionButton>)}</div>
  </div>}
  {!open&&openIssues.length>0&&list(openIssues,'Stops that need times')}
  {protectedIssues.length>0&&<details className="ww-walk-detail"><summary>{protectedIssues.length} protected {protectedIssues.length===1?'stop':'stops'}</summary>
   <p className="ww-small">Already started, or the saved time can’t safely be changed.</p>
   {list(protectedIssues,'Protected stops with missing times')}
  </details>}
  {open&&editable.length>0&&<ScrollablePanel label="Edit visit times" initialItems={4} mobileItems={3} compactOnMobile>
  {editable.map(item=>{
   const slot=values(item);
   return <fieldset data-scroll-item key={item.id}><legend>{item.title}{edits[item.id]?' · draft time':''}</legend>
    <div className="ww-what-if-actions">{(['from','to'] as const).map(key=><label key={key} className="ww-what-if-day">{key==='from'?'Start':'End'}<input type="time" value={slot[key]} onChange={e=>{setTimes({...times,[item.id]:{...slot,[key]:e.target.value}});setChecked(false);}}/></label>)}</div>
   </fieldset>;
  })}
  </ScrollablePanel>}
  {Object.keys(edits).length>0&&<p>Draft visit times are estimates or your entries, not verified opening hours. My Itinerary is unchanged.</p>}
  {geoapify&&Object.keys(edits).length>0&&<GeoapifyAttribution/>}
  {canSave&&(Object.keys(edits).length>0||Object.keys(times).length>0)&&<div className="ww-what-if-stage">
   <label><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> I’ve checked that these visit times work and the places are open.</label>
   <div className="ww-what-if-actions"><ActionButton disabled={!checked||busy} onClick={()=>void run(true)}>Save reviewed times to My Itinerary</ActionButton></div>
  </div>}
  {messages.length>0&&<div role="status"><ScrollablePanel label="Time check messages" initialItems={4} mobileItems={3} compactOnMobile><ul>
   {messages.map(message=><li data-scroll-item key={message}>{message}</li>)}
  </ul></ScrollablePanel></div>}
 </section>;
}
