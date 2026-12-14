import {useState} from 'react';
import {tripDate,validDate} from '../../utils/pipItinerary.mjs';

export default function TripTransferDates({lastDate,initialDeparture,initialArrival,onChoose}:{lastDate:string;initialDeparture?:string;initialArrival?:string;onChoose:(dates:{departure:string;arrival:string})=>void}){
 const [departure,setDeparture]=useState(initialDeparture||lastDate);
 const [arrival,setArrival]=useState(initialArrival||'');
 const valid=validDate(departure)&&validDate(arrival)&&arrival>=departure&&(!lastDate||departure>=lastDate);
 return <fieldset className="ww-starter-transfer"><legend>When do you leave and arrive?</legend>
  {lastDate&&<p className="ww-small">The earlier trip is planned through {lastDate}. Choose when you leave and when you arrive in the next city.</p>}
  <label>Departure date <input type="date" min={lastDate||undefined} value={departure} onChange={e=>{setDeparture(e.target.value);setArrival('');}}/></label>
  {validDate(departure)&&<div className="ww-trip-actions" role="group" aria-label="Arrival date choices">
   <button type="button" className="ww-secondary" onClick={()=>setArrival(departure)}>Arrive the same day</button>
   <button type="button" className="ww-secondary" onClick={()=>setArrival(tripDate(departure,1))}>Arrive the next day</button>
  </div>}
  <label>Arrival date <input type="date" min={departure||lastDate||undefined} value={arrival} onChange={e=>setArrival(e.target.value)}/></label>
  <button type="button" disabled={!valid} onClick={()=>onChoose({departure,arrival})}>Use arrival date</button>
 </fieldset>;
}
