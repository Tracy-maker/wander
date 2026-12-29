import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {FormEvent} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {FiCalendar} from 'react-icons/fi';
import {addDiscoveryTripStop,discoveryTripDays,discoveryTripStarter,existingDiscoveryTripDay} from '../../utils/discoveryTrip';
import type {DiscoveryTripDay,DiscoveryTripLocation} from '../../utils/discoveryTrip';
import {currentJourneyContext} from '../../utils/journeyContext';
import {readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import {fullDeviceTripStorage,readItineraries} from '../../utils/pipItinerary.mjs';
import type {SavedPlace} from '../../utils/tripPlan.mjs';
import './add-discovery-trip-stop.css';

const tripUrl=(row:DiscoveryTripDay)=>'/trip/pip/'+encodeURIComponent(row.tripId)+'?date='+encodeURIComponent(row.date);
export default function AddDiscoveryTripStop({item,location,eventDate,labelSuffix=""}:{item:SavedPlace|null;location:DiscoveryTripLocation;eventDate?:string;labelSuffix?:string}){
 const localStorage=workspaceLocalStorage();
 const route=useLocation();
 const id=useId(),dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const [rows,setRows]=useState<DiscoveryTripDay[]>([]),[selected,setSelected]=useState(''),[error,setError]=useState(''),[added,setAdded]=useState<DiscoveryTripDay|null>(null);
 const [opened,setOpened]=useState(false);
 useEffect(()=>{if(opened&&!dialog.current?.open)dialog.current?.showModal();},[opened]);
 const [existing,setExisting]=useState<DiscoveryTripDay|null>(null),[full,setFull]=useState(false);
 if(!item)return null;
 const entry=item;
 const starter=discoveryTripStarter({item:entry,location,eventDate,returnTo:route.pathname+route.search});
 function open(){
  const plans=readItineraries().filter(plan=>readTripLifecycle(plan.id).stage!=='finished');
  const next=discoveryTripDays(plans,entry,location,eventDate);
  setExisting(existingDiscoveryTripDay(plans,entry,location,eventDate)||null);setFull(Boolean(fullDeviceTripStorage()));
  const context=currentJourneyContext(route.pathname,route.search);
  const preferred=context?.linked?next.findIndex(row=>row.tripId===context.tripId&&row.date===context.date):-1;
  setRows(next);setSelected(preferred>=0?String(preferred):!context?.linked&&next.length===1?'0':'');setError('');setAdded(null);
  setOpened(true);
 }
 function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const row=selected!==''?rows[Number(selected)]:undefined;
  if(!row)return;
  try{addDiscoveryTripStop(localStorage,row,entry,location,eventDate);setAdded(row);setError('');}
  catch(problem){setError(problem instanceof Error?problem.message:'This stop could not be saved.');}
 }
 const view=added?tripUrl(added):null;
 return <><button ref={trigger} className="ww-discovery-trip-open" type="button" aria-label={'Add '+item.name+' to a trip'+labelSuffix} onClick={open}><FiCalendar aria-hidden="true"/><span>Add to trip</span></button>
  {opened&&createPortal(<dialog className="ww-discovery-trip-dialog" ref={dialog} aria-labelledby={id+'-title'} onClose={()=>{setOpened(false);trigger.current?.focus();}}>
   <form onSubmit={save}>
    <h2 id={id+'-title'}>Add to a trip</h2>
    <p>{item.name}</p>
    {view?<><p role="status">Added to {added!.tripName} · {added!.date}.</p><Link to={view} onClick={()=>dialog.current?.close()}>Open this day</Link> <Link to={view+'&page=map'} onClick={()=>dialog.current?.close()}>Open day map</Link></>:
     rows.length?<>{existing&&<p>Already planned in {existing.tripName} · {existing.date}. Choose another day only if needed.</p>}<label htmlFor={id+'-day'}>Trip and day</label><select id={id+'-day'} value={selected} onChange={event=>setSelected(event.target.value)}>
      <option value="">Choose a trip and day</option>
      {rows.map((row,index)=><option value={index} key={row.tripId+':'+row.dayId}>{row.tripName} · {row.date}</option>)}
     </select>
     {item.kind==='event'&&<p>Check times and availability with the organiser. Adding an event does not buy a ticket.</p>}
     {error&&<p role="alert">{error}</p>}
     </>:existing?<><p>Already planned in {existing.tripName} · {existing.date}.</p><Link to={tripUrl(existing)} onClick={()=>dialog.current?.close()}>Open this day</Link></>:
     starter&&!full?<><p>No matching day in your saved trips. Start a trip in {starter.destination} with {item.name} already selected.</p>
      <Link className="ww-discovery-trip-create" to="/trip#trip-starter" state={{discoveryStarter:starter}} onClick={()=>dialog.current?.close()}>{item.kind==='event'?'Create a trip with this event':'Create a trip with this place'}</Link></>:
     <><p>{full?'Your saved trips are full. Free up a space in My Trip before creating another.':item.kind==='event'?'No available trip day in this city for this event date.':'Search for a named city in Explore first so we can put this place in the right trip.'}</p><Link to="/trip" onClick={()=>dialog.current?.close()}>Open My Trip</Link></>}

    <div className="ww-discovery-trip-actions"><button type="button" className="ww-secondary" onClick={()=>dialog.current?.close()}>{added?'Keep exploring':'Cancel'}</button>{!added&&rows.length>0&&<button type="submit" disabled={selected===''}>Add to day</button>}</div>
   </form>
  </dialog>,document.body)}</>;
}
