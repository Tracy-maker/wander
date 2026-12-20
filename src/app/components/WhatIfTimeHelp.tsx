import {useEffect,useRef,useState} from 'react';
import {ActionButton} from '../design/ActionButton';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {localClock,timeIssues,type TimeEdits} from '../../utils/whatIfTimeDraft';
import type {EditableActivity} from '../../utils/pipItinerary.mjs';

export default function WhatIfTimeHelp({items,locked,edits,estimate,onPreview,onSave,canSave,savedStart,showAll}:{
 items:EditableActivity[];locked:readonly string[];edits:TimeEdits;estimate:(start:number|undefined,entered:TimeEdits,signal:AbortSignal)=>Promise<{edits:TimeEdits;issues:string[]}>;
 onPreview:(edits:TimeEdits)=>void;onSave:(edits:TimeEdits,signal:AbortSignal)=>Promise<void>;canSave:boolean;savedStart:number|undefined;showAll:boolean;
}){
 const [start,setStart]=useState(''),[open,setOpen]=useState(false),[times,setTimes]=useState<Record<string,{from:string;to:string}>>({});
 const [messages,setMessages]=useState<string[]>([]),[busy,setBusy]=useState(false),[checked,setChecked]=useState(false);
 const pending=useRef<AbortController|null>(null);
 const issues=timeIssues(items);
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
    const result=explicit?{edits:manual,issues:[]}:await estimate(chosenStart,manual,controller.signal);
    controller.signal.throwIfAborted();
    setMessages(result.issues);
    if(Object.keys(result.edits).length){setTimes({});onPreview(result.edits);setOpen(true);setChecked(false);}
   }
  }catch(e){if(pending.current===controller)setMessages([controller.signal.aborted?'Time check timed out. Try again.':e instanceof Error?e.message:'Times could not be checked.']);}
  finally{window.clearTimeout(timeout);if(pending.current===controller){pending.current=null;setBusy(false);}}
 }
 return <section className="ww-walk-card ww-what-if-stage" aria-label="Times in this comparison">
  <h4>{issues.length?'A few times need checking':'Review the schedule'}</h4>
  {issues.length>0&&<ul>{issues.map(({item,issue})=><li key={item.id}>{item.title}: {issue}{locked.includes(item.id)?' · protected':''}</li>)}</ul>}
  {needStart&&<label className="ww-what-if-day">Set start time (local)<input type="time" value={start} onChange={e=>setStart(e.target.value)}/></label>}
  {needStart&&<div className="ww-what-if-actions" role="group" aria-label="Suggested starting times">{['09:00','10:00','11:00'].map(time=><ActionButton key={time} aria-pressed={time===start} onClick={()=>setStart(time)}>{time}</ActionButton>)}</div>}
  {editable.length>0&&<div className="ww-what-if-actions">
   {issues.length>0&&<ActionButton variant="primary" disabled={busy||(needStart&&chosenStart===undefined&&!Object.keys(times).length)} onClick={()=>void run()}>{busy?'Checking times…':Object.keys(times).length?'Review entered times':'Review suggested times'}</ActionButton>}
   <ActionButton aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Hide time details':'Edit missing details'}</ActionButton>
  </div>}
  {open&&editable.map(item=>{
   const slot=values(item);
   return <fieldset key={item.id}><legend>{item.title}{edits[item.id]?' · draft time':''}</legend>
    <div className="ww-what-if-actions">{(['from','to'] as const).map(key=><label key={key} className="ww-what-if-day">{key==='from'?'Start':'End'}<input type="time" value={slot[key]} onChange={e=>{setTimes({...times,[item.id]:{...slot,[key]:e.target.value}});setChecked(false);}}/></label>)}</div>
   </fieldset>;
  })}
  {open&&!issues.length&&Object.keys(times).length>0&&<div className="ww-what-if-actions"><ActionButton disabled={busy} onClick={()=>void run()}>Review entered times</ActionButton></div>}
  {Object.keys(edits).length>0&&<p>Draft visit times are estimates or your entries, not verified opening hours. My Plan is unchanged.</p>}
  {canSave&&(Object.keys(edits).length>0||Object.keys(times).length>0)&&<div className="ww-what-if-stage">
   <label><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> I’ve checked that these visit times work and the places are open.</label>
   <div className="ww-what-if-actions"><ActionButton disabled={!checked||busy} onClick={()=>void run(true)}>Save reviewed times to My Plan</ActionButton></div>
  </div>}
  {messages.length>0&&<ul role="status">{messages.map(message=><li key={message}>{message}</li>)}</ul>}
 </section>;
}
