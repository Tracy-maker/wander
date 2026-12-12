import {useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {FiCalendar} from 'react-icons/fi';
import {addDiscoveryTripStop,discoveryTripDays} from '../../utils/discoveryTrip';
import type {DiscoveryTripDay,DiscoveryTripLocation} from '../../utils/discoveryTrip';
import {readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import {readItineraries} from '../../utils/pipItinerary.mjs';
import type {SavedPlace} from '../../utils/tripPlan.mjs';
import './add-discovery-trip-stop.css';

const tripUrl=(row:DiscoveryTripDay)=>'/trip/pip/'+encodeURIComponent(row.tripId)+'?date='+encodeURIComponent(row.date);
export default function AddDiscoveryTripStop({item,location,eventDate}:{item:SavedPlace|null;location:DiscoveryTripLocation;eventDate?:string}){
 const id=useId(),dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const [rows,setRows]=useState<DiscoveryTripDay[]>([]),[selected,setSelected]=useState(''),[error,setError]=useState(''),[added,setAdded]=useState<DiscoveryTripDay|null>(null);
 if(!item)return null;
 const entry=item;
 function open(){
  const next=discoveryTripDays(readItineraries().filter(plan=>readTripLifecycle(plan.id).stage!=='finished'),entry,location,eventDate);
  setRows(next);setSelected(next.length===1?'0':'');setError('');setAdded(null);
  dialog.current?.showModal();
 }
 function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const row=selected!==''?rows[Number(selected)]:undefined;
  if(!row)return;
  try{addDiscoveryTripStop(localStorage,row,entry,location,eventDate);setAdded(row);setError('');}
  catch(problem){setError(problem instanceof Error?problem.message:'This stop could not be saved.');}
 }
 const view=added?tripUrl(added):null;
 return <><button ref={trigger} className="ww-discovery-trip-open" type="button" aria-label={'Add '+item.name+' to a trip'} onClick={open}><FiCalendar aria-hidden="true"/><span>Add to trip</span></button>
  {createPortal(<dialog className="ww-discovery-trip-dialog" ref={dialog} aria-labelledby={id+'-title'} onClose={()=>trigger.current?.focus()}>
   <form onSubmit={save}>
    <h2 id={id+'-title'}>Add to a trip</h2>
    <p>{item.name}</p>
    {view?<><p role="status">Added to {added!.tripName} · {added!.date}.</p><Link to={view} onClick={()=>dialog.current?.close()}>Open this day</Link></>:
     rows.length?<><label htmlFor={id+'-day'}>Trip and day</label><select id={id+'-day'} value={selected} onChange={event=>setSelected(event.target.value)}>
      <option value="">Choose a trip and day</option>
      {rows.map((row,index)=><option value={index} key={row.tripId+':'+row.dayId}>{row.tripName} · {row.date}</option>)}
     </select>
     {item.kind==='event'&&<p>Check times and availability with the organiser. Adding an event does not buy a ticket.</p>}
     {error&&<p role="alert">{error}</p>}
     </>:<><p>{item.kind==='event'?'No available trip day in this city for this event date.':'No matching trip day in this city. A place already on a day won’t be added twice.'}</p><Link to="/trip" onClick={()=>dialog.current?.close()}>Open My Trip</Link></>}
    <div className="ww-discovery-trip-actions"><button type="button" className="ww-secondary" onClick={()=>dialog.current?.close()}>{added?'Close':'Cancel'}</button>{!added&&rows.length>0&&<button type="submit" disabled={selected===''}>Add to day</button>}</div>
   </form>
  </dialog>,document.body)}</>;
}
