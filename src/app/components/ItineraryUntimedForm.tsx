import {useState} from 'react';
import type {EditableActivity} from '../../utils/pipItinerary.mjs';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {localClock} from '../../utils/whatIfTimeDraft';
import {itineraryDisplayTitle} from '../../utils/itineraryDisplayTitle';
import {ActionButton} from '../design/ActionButton';

type TimeDraft={from:string;to:string};
type Suggest=(start:number,manual:Record<string,string>)=>Record<string,string>;
function buildSuggestions(suggest:Suggest,start:number,times:Record<string,TimeDraft>,manual:Record<string,string>){
 const next:Record<string,TimeDraft>={};
 try{
  for(const [id,time] of Object.entries(suggest(start,manual))){
   const slot=dayTimeSlot(time);if(slot&&!times[id]?.from&&!times[id]?.to)next[id]={from:localClock(slot.from),to:localClock(slot.until)};
  }
  const added=Object.keys(next);
  return {times:next,estimated:added,notice:added.length?added.length+' suggested visit times. Review and edit them before saving. Routes and opening hours have not been checked.':'No additional visit times could be safely suggested. Check the saved clock gaps or enter times manually.'};
 }catch(error){return {times:next,estimated:[],notice:error instanceof Error?error.message:'Pip could not suggest times. You can enter them manually.'};}
}

/** Manual or local Pip suggestions. Nothing is written until Save times. */
export default function ItineraryUntimedForm({items,editableIds,suggest,onSave,onCancel,initialMode='manual'}:{items:EditableActivity[];editableIds:string[];suggest:Suggest;initialMode?:'manual'|'pip';onSave:(rows:{stop:EditableActivity;time:string}[])=>void;onCancel:()=>void}){
 // A direct Itinerary Pip action builds the same local-only draft on open.
 // This initializer is pure: no API request, mutation or automatic save.
 const [initial]=useState(()=>initialMode==='pip'?buildSuggestions(suggest,540,{},{}):{times:{},estimated:[],notice:''});
 const [times,setTimes]=useState<Record<string,TimeDraft>>(initial.times),[estimated,setEstimated]=useState<string[]>(initial.estimated);
 const [start,setStart]=useState('09:00'),[notice,setNotice]=useState(initial.notice),[usePip,setUsePip]=useState(initialMode==='pip'),[reviewed,setReviewed]=useState(false);
 const [attempted,setAttempted]=useState(false);
 const editable=new Set(editableIds);
 const edit=(id:string,key:keyof TimeDraft,value:string)=>{
  setTimes(current=>({...current,[id]:{from:current[id]?.from??'',to:current[id]?.to??'',[key]:value}}));
  setReviewed(false);
 };
 const rows=items.flatMap(stop=>editable.has(stop.id)&&times[stop.id]?.from?[{stop,time:times[stop.id].from+(times[stop.id].to?'–'+times[stop.id].to:'')}]:[]);
 const invalid=rows.some(row=>!dayTimeSlot(row.time))||items.some(stop=>editable.has(stop.id)&&times[stop.id]?.to&&!times[stop.id]?.from);
 const pendingEstimate=rows.some(row=>estimated.includes(row.stop.id));
 return <form className="ww-trip-inline ww-time-entry-form" aria-label="Set stop times" onSubmit={event=>{event.preventDefault();setAttempted(true);if(rows.length&&!invalid&&(!pendingEstimate||reviewed))onSave(rows);}}>
  <header className="ww-studio-dialog-head"><h3>Set stop times</h3><ActionButton onClick={onCancel}>Cancel</ActionButton></header>
  <p className="ww-small">Set local visit times. Already timed or protected stops and their order stay unchanged.</p>
  <div className="ww-trip-actions"><ActionButton variant={!usePip?'primary':'secondary'} aria-pressed={!usePip} onClick={()=>setUsePip(false)}>Manual</ActionButton><ActionButton variant={usePip?'primary':'secondary'} aria-pressed={usePip} onClick={()=>setUsePip(true)}>Pip: suggest times</ActionButton></div>
  {usePip&&<div className="ww-trip-inline"><p className="ww-small">Pip uses typical visit durations and saved clock gaps to prepare a draft. Routes and opening hours are not checked. Review transfer time before saving.</p>
   <div className="ww-time-entry-start"><label>Start drafting from <input aria-label="Draft start time" type="time" value={start} onChange={event=>setStart(event.target.value)}/></label></div>
   <ActionButton disabled={!dayTimeSlot(start)} onClick={()=>{
    const next=buildSuggestions(suggest,dayTimeSlot(start)!.from,times,Object.fromEntries(rows.map(row=>[row.stop.id,row.time])));
    // Manual entries remain the user's choices; only fill blank rows.
    setTimes(current=>({...current,...next.times}));
    setEstimated(current=>[...new Set([...current,...next.estimated])]);setReviewed(false);
    setNotice(next.notice);
   }}>Suggest visit times</ActionButton>
   {notice&&<p role="status" className="ww-small">{notice}</p>}
  </div>}
  <div className="ww-itinerary-plan-detail"><div className="ww-trip-settings-fields ww-time-entry-rows">{items.map(stop=>{
   const title=itineraryDisplayTitle(stop.title).title;
   return <div key={stop.id} className="ww-time-entry-row"><strong>{title}</strong>{editable.has(stop.id)?<><label>Start<input type="time" aria-label={'Time for '+title} value={times[stop.id]?.from||''} onChange={event=>edit(stop.id,'from',event.target.value)}/></label>
    <label>End (optional)<input type="time" aria-label={'End time for '+title} value={times[stop.id]?.to||''} onChange={event=>edit(stop.id,'to',event.target.value)}/></label>{estimated.includes(stop.id)&&<span className="ww-small">Pip estimate · check visit and travel times</span>}</>:<p className="ww-small">Protected or no longer editable. Nothing will be changed.</p>}</div>;
  })}</div></div>
  <div className="ww-time-entry-footer">{pendingEstimate&&<label><input type="checkbox" checked={reviewed} onChange={event=>setReviewed(event.target.checked)}/> I reviewed the proposed visit times and will check travel and opening hours.</label>}
  {attempted&&invalid&&<p role="alert">Enter a valid start and an end after the start.</p>}
  <div className="ww-trip-actions"><ActionButton type="submit" variant="primary" disabled={!rows.length||invalid||pendingEstimate&&!reviewed}>Save times</ActionButton></div></div>
 </form>;
}
