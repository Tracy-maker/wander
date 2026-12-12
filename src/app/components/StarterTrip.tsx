import {countUsage} from '../../utils/localUsage';
import React,{useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {buildStarterItinerary,localDate,MAX_TRIP_DAYS,saveItinerary} from '../../utils/pipItinerary.mjs';
import {destinationCountry,exactDestinationCity} from '../../utils/itineraryDestination';
import {currencyForCountry} from '../../utils/tripCurrency.mjs';

export default function StarterTrip({currency}: {currency: string}){
 const navigate=useNavigate(),location=useLocation(),starter=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  if(location.hash!=='#trip-starter'||!starter.current)return;
  starter.current.open=true;
  starter.current.scrollIntoView({block:'start'});
 },[location.hash,location.key]);
 const origin=typeof location.state?.fromPlan==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(location.state.fromPlan)?'/trip/pip/'+encodeURIComponent(location.state.fromPlan):'/trip#trip-plans';
 const [destination,setDestination]=useState(''),[error,setError]=useState('');
 const code=currencyForCountry(exactDestinationCity(destination)?.country||destinationCountry(destination))||currency||'USD';
 function create(event: FormEvent<HTMLFormElement>){
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  try{
   const draft=buildStarterItinerary({
    destination:fields.get('destination'),startDate:fields.get('start-date'),
    days:Number(fields.get('duration')),currency:code,budget:0
   });
   const saved=saveItinerary(window.localStorage,draft);
   countUsage('manual_plan_created');
   event.currentTarget.reset();setDestination('');
   navigate('/trip/pip/'+encodeURIComponent(saved.id));
  }catch(e){setError((e as {message?: string}).message||'This plan could not be saved. Try again.');}
 }
 return <details ref={starter} id="trip-starter" className="ww-panel ww-trip-panel" style={{marginBottom:16}}>
  <summary><strong>Make a trip</strong></summary>
  <p>Start with open days, then add your own stops. You can change the length at any time.</p>
  <form className="ww-trip-form" aria-label="Create a starter itinerary" onSubmit={create} onChange={()=>{if(error)setError('');}}>
   <label>Destination <input name="destination" value={destination} onChange={event=>setDestination(event.target.value)} required maxLength={100} placeholder="e.g. Tokyo"/></label>
   <label>Start date <input name="start-date" type="date" required defaultValue={localDate()}/></label>
   <label>Days <input name="duration" type="number" min={1} max={MAX_TRIP_DAYS} step={1} defaultValue={2} required/></label>
   <small className="ww-small">You can set a budget later in Budget &amp; spending.</small>
   {error&&<p id="starter-error" role="alert">{error}</p>}
   <div className="ww-trip-actions"><button type="submit">Create and save plan</button><Link className="ww-secondary" to={origin} onClick={()=>{if(starter.current)starter.current.open=false;}}>Cancel</Link></div>
  </form>
 </details>;
}
