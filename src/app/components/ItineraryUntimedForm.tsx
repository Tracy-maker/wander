import {useState} from 'react';
import type {EditableActivity} from '../../utils/pipItinerary.mjs';
import {itineraryDisplayTitle} from '../../utils/itineraryDisplayTitle';
import {ActionButton} from '../design/ActionButton';

/** Manual-only time entry. Existing times and the stop order are unchanged. */
export default function ItineraryUntimedForm({items,onSave,onCancel}:{items:EditableActivity[];onSave:(rows:{stop:EditableActivity;time:string}[])=>void;onCancel:()=>void}){
 const [times,setTimes]=useState<Record<string,string>>({});
 const rows=items.flatMap(stop=>times[stop.id]?[{stop,time:times[stop.id]}]:[]);
 return <form className="ww-trip-inline" aria-label="Set stop times" onSubmit={event=>{event.preventDefault();if(rows.length&&rows.every(row=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.time)))onSave(rows);}}>
  <header className="ww-studio-dialog-head"><h3>Set stop times</h3><ActionButton onClick={onCancel}>Cancel</ActionButton></header>
  <p className="ww-small">Enter local times only for stops you know. Leave others blank; your stop order stays the same.</p>
  <div className="ww-itinerary-plan-detail"><div className="ww-trip-settings-fields">{items.map(stop=><label key={stop.id}>{itineraryDisplayTitle(stop.title).title}<input type="time" aria-label={'Time for '+itineraryDisplayTitle(stop.title).title} value={times[stop.id]||''} onChange={event=>setTimes(current=>({...current,[stop.id]:event.target.value}))}/></label>)}</div></div>
  <div className="ww-trip-actions"><ActionButton type="submit" variant="primary" disabled={!rows.length}>Save times</ActionButton></div>
 </form>;
}
