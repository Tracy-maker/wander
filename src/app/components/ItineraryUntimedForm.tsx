import {useState} from 'react';
import type {EditableActivity} from '../../utils/pipItinerary.mjs';
import type {suggestItineraryTimeDraft} from '../../utils/itineraryTimeEntry';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {localClock} from '../../utils/whatIfTimeDraft';
import {itineraryDisplayTitle} from '../../utils/itineraryDisplayTitle';
import {ActionButton} from '../design/ActionButton';

type TimeDraft={from:string;to:string};
type Schedule=ReturnType<typeof suggestItineraryTimeDraft>;
type Suggest=(start:number,manual:Record<string,string>,selected?:string[])=>Schedule;
function buildSuggestions(suggest:Suggest,start:number,times:Record<string,TimeDraft>,manual:Record<string,string>,selected:string[]=[]){
 const next:Record<string,TimeDraft>={};
 try{
  const result=suggest(start,manual,selected);
  for(const [id,time] of Object.entries(result.times)){
   const slot=dayTimeSlot(time);if(slot&&!times[id]?.from&&!times[id]?.to)next[id]={from:localClock(slot.from),to:localClock(slot.until)};
  }
  const added=Object.keys(next);
  return {times:next,estimated:added,notice:added.length?added.length+' suggested visit times. Review before saving; check any unverified venue hours and travel.':'No additional visit times could be safely suggested. Check the saved clock gaps or enter times manually.',result};
 }catch(error){return {times:next,estimated:[],notice:error instanceof Error?error.message:'Pip could not suggest times. You can enter them manually.',result:undefined};}
}

/** Manual or local Pip suggestions. Nothing is written until Save times. */
export default function ItineraryUntimedForm({items,allItems,editableIds,replannableIds,suggest,onSave,onCancel,onMove,initialMode='manual'}:{items:EditableActivity[];allItems:EditableActivity[];editableIds:string[];replannableIds:string[];suggest:Suggest;initialMode?:'manual'|'pip';onSave:(rows:{stop:EditableActivity;time:string}[],order?:string[],unplaced?:Schedule['unplaced'],selectedReplanIds?:string[],clearIds?:string[])=>void;onCancel:()=>void;onMove?:(stop:EditableActivity)=>void}){
 // A direct Itinerary Pip action builds the same local-only draft on open.
 // This initializer is pure: no API request, mutation or automatic save.
 const [initial]=useState(()=>initialMode==='pip'?buildSuggestions(suggest,540,{},{}):{times:{},estimated:[],notice:'',result:undefined});
 const [schedule,setSchedule]=useState<Schedule|undefined>(initial.result);
 const [acceptOrder,setAcceptOrder]=useState(false);
 const [selectedReplan,setSelectedReplan]=useState<string[]>([]),[selectionDirty,setSelectionDirty]=useState(false),[acceptClear,setAcceptClear]=useState(false);
 const [times,setTimes]=useState<Record<string,TimeDraft>>(initial.times),[estimated,setEstimated]=useState<string[]>(initial.estimated);
 const [start,setStart]=useState('09:00'),[notice,setNotice]=useState(initial.notice),[usePip,setUsePip]=useState(initialMode==='pip'),[reviewed,setReviewed]=useState(false);
 const [attempted,setAttempted]=useState(false);
 const editable=new Set([...editableIds,...selectedReplan]);
 const activeItems=allItems.filter(stop=>items.some(item=>item.id===stop.id)||selectedReplan.includes(stop.id));
 const edit=(id:string,key:keyof TimeDraft,value:string)=>{
  setTimes(current=>({...current,[id]:{from:current[id]?.from??'',to:current[id]?.to??'',[key]:value}}));
  setEstimated(current=>current.filter(value=>value!==id));setReviewed(false);setAcceptOrder(false);setAcceptClear(false);
 };
 const rows=activeItems.flatMap(stop=>editable.has(stop.id)&&times[stop.id]?.from?[{stop,time:times[stop.id].from+(times[stop.id].to?'–'+times[stop.id].to:'')}]:[]);
 const invalid=rows.some(row=>!dayTimeSlot(row.time))||activeItems.some(stop=>editable.has(stop.id)&&times[stop.id]?.to&&!times[stop.id]?.from);
 const pendingEstimate=rows.some(row=>estimated.includes(row.stop.id));
 const orderChanged=!!schedule&&schedule.order.some((id,index)=>id!==allItems[index]?.id);
 const unplaced=(schedule?.unplaced??[]).filter(stop=>!times[stop.id]?.from);
 const shownItems=orderChanged&&acceptOrder?schedule!.order.flatMap(id=>activeItems.find(item=>item.id===id)??[]):activeItems;
 const clearIds=(schedule?.clearIds??[]).filter(id=>selectedReplan.includes(id)&&!times[id]?.from);
 const reviewNeeded=pendingEstimate||selectedReplan.length>0;
 const readyToSave=!!(rows.length||clearIds.length)&&!invalid&&!selectionDirty&&(!reviewNeeded||reviewed)&&(!orderChanged||acceptOrder)&&(!clearIds.length||acceptClear);
 function generate(){
  const clock=dayTimeSlot(start);if(!clock)return;
  const kept=Object.fromEntries(Object.entries(times).filter(([id])=>editable.has(id)&&!estimated.includes(id)));
  const manual=Object.fromEntries(rows.filter(row=>!estimated.includes(row.stop.id)).map(row=>[row.stop.id,row.time]));
  const next=buildSuggestions(suggest,clock.from,kept,manual,selectedReplan);
  setTimes({...kept,...next.times});setEstimated(next.estimated);setReviewed(false);setAcceptClear(false);
  setNotice(next.notice);setSchedule(next.result);setAcceptOrder(false);setSelectionDirty(!next.result);
 }
 return <form className="ww-trip-inline ww-time-entry-form" aria-label="Set stop times" onSubmit={event=>{event.preventDefault();setAttempted(true);if(readyToSave)onSave(rows,orderChanged&&acceptOrder?schedule!.order:undefined,unplaced,selectedReplan,acceptClear?clearIds:[]);}}>
  <header className="ww-studio-dialog-head"><h3>Set stop times</h3><ActionButton onClick={onCancel}>Cancel</ActionButton></header>
  <p className="ww-small">Set local visit times. Saved times stay unchanged unless you explicitly select a flexible stop to replan. Protected stops stay unchanged.</p>
  <div className="ww-trip-actions"><ActionButton variant={!usePip?'primary':'secondary'} aria-pressed={!usePip} onClick={()=>setUsePip(false)}>Manual</ActionButton><ActionButton variant={usePip?'primary':'secondary'} aria-pressed={usePip} onClick={()=>setUsePip(true)}>Pip: suggest times</ActionButton></div>
  {usePip&&<div className="ww-trip-inline"><p className="ww-small">Pip uses a reasonable daytime visit window and saved clock gaps. Reliable existing hours and routes are used when available. Unknown hours and transfers must be checked before travel.</p>
   <div className="ww-time-entry-start"><label>Start drafting from <input aria-label="Draft start time" type="time" value={start} onChange={event=>setStart(event.target.value)}/></label></div>
   {replannableIds.length>0&&<details className="ww-trip-inline"><summary>Replan flexible times</summary><p className="ww-small">Choose only the saved times you want to replace. Other times and bookings stay unchanged.</p>{allItems.filter(stop=>replannableIds.includes(stop.id)).map(stop=><label key={stop.id} style={{display:'block'}}><input type="checkbox" checked={selectedReplan.includes(stop.id)} onChange={event=>{setSelectedReplan(current=>event.target.checked?[...current,stop.id]:current.filter(id=>id!==stop.id));setSelectionDirty(true);setReviewed(false);setAcceptOrder(false);setAcceptClear(false);}}/> {itineraryDisplayTitle(stop.title).title} · {stop.time}</label>)}<ActionButton disabled={!dayTimeSlot(start)||!selectedReplan.length&&!items.length} onClick={generate}>Replan selected times</ActionButton></details>}
   <ActionButton disabled={!dayTimeSlot(start)} onClick={generate}>Suggest visit times</ActionButton>
   {selectionDirty&&<p role="status" className="ww-small">Selection changed. Generate a new draft before saving.</p>}
   {notice&&<p role="status" className="ww-small">{notice}</p>}
   {!!schedule?.notes.length&&<details className="ww-trip-inline"><summary>Timing evidence &amp; assumptions</summary>{schedule.notes.map((note,i)=><p className="ww-small" key={i}>{note}</p>)}</details>}
   {orderChanged&&<div className="ww-trip-inline"><strong>Suggested stop order</strong><p className="ww-small">{schedule!.order.map((id,i)=>(i+1)+'. '+itineraryDisplayTitle(allItems.find(item=>item.id===id)?.title??'').title).join(' · ')}</p><label><input type="checkbox" checked={acceptOrder} onChange={event=>{setAcceptOrder(event.target.checked);setReviewed(false);}}/> Use this order with the suggested times.</label><p className="ww-small">Cancel to keep the original order and times.</p></div>}
  </div>}
  <div className="ww-itinerary-plan-detail"><div className="ww-trip-settings-fields ww-time-entry-rows">{shownItems.map(stop=>{
   const title=itineraryDisplayTitle(stop.title).title;
   return <div key={stop.id} className="ww-time-entry-row"><strong>{title}</strong>{editable.has(stop.id)?<><label>Start<input type="time" aria-label={'Time for '+title} value={times[stop.id]?.from||''} onChange={event=>edit(stop.id,'from',event.target.value)}/></label>
    <label>End (optional)<input type="time" aria-label={'End time for '+title} value={times[stop.id]?.to||''} onChange={event=>edit(stop.id,'to',event.target.value)}/></label>{estimated.includes(stop.id)&&<span className="ww-small">Pip estimate · {schedule?.hours[stop.id]?<a href={schedule.hours[stop.id].url} target="_blank" rel="noreferrer">Listed hours {schedule.hours[stop.id].opens}–{schedule.hours[stop.id].closes}</a>:'Daytime window (hours unknown)'}{schedule?.travelBefore[stop.id]&&<> · {schedule.travelBefore[stop.id].minutes} min {schedule.travelBefore[stop.id].kind==='checked'?'checked walk':'planning buffer (route unknown)'}</>}</span>}{unplaced.some(item=>item.id===stop.id)&&<div><strong>No suitable time yet</strong><p className="ww-small">{unplaced.find(item=>item.id===stop.id)?.reason} The stop stays in your plan.</p>{onMove&&!stop.time.trim()&&<ActionButton onClick={()=>onMove(stop)}>Discard draft and move</ActionButton>}</div>}</>:<p className="ww-small">Protected or no longer editable. Nothing will be changed.</p>}</div>;
  })}</div></div>
  <div className="ww-time-entry-footer">{clearIds.length>0&&<label><input type="checkbox" checked={acceptClear} onChange={event=>setAcceptClear(event.target.checked)}/> Leave the {clearIds.length} selected visits without a time; keep every stop for another day or manual timing.</label>}{reviewNeeded&&<label><input type="checkbox" checked={reviewed} onChange={event=>setReviewed(event.target.checked)}/> I reviewed the proposed visit times and will check travel and opening hours.</label>}
  {attempted&&invalid&&<p role="alert">Enter a valid start and an end after the start.</p>}
  <div className="ww-trip-actions"><ActionButton type="submit" variant="primary" disabled={!readyToSave}>Save times</ActionButton></div></div>
 </form>;
}
