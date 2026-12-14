import {useId} from 'react';
import {MAX_TRAVELERS} from '../../utils/tripParty';
import './trip-party.css';

const counts=Array.from({length:MAX_TRAVELERS},(_,index)=>index+1);

export default function TripPartyPicker({count,onChange,label='Travelers (optional)',disabled=false}:{
 count:number;onChange:(count:number)=>void;label?:string;disabled?:boolean;
}){
 const hint=useId(),legacy=count>MAX_TRAVELERS;
 return <div className="ww-trip-party-field">
  <label className="ww-trip-party-picker">{label}
   <select value={count} disabled={disabled} aria-describedby={hint} onChange={event=>onChange(Number(event.target.value))}>
    {legacy&&<option value={count} disabled>{count} travelers (saved)</option>}
    {counts.map(n=><option key={n} value={n}>{n} {n===1?'traveler':'travelers'}</option>)}
   </select>
  </label>
  <small id={hint} className="ww-small">{legacy
   ?'Saved headcount kept. Changes are limited to 1–'+MAX_TRAVELERS+' travelers.'
   :'For solo travelers and small groups (1–'+MAX_TRAVELERS+'). No expense splitting.'}</small>
 </div>;
}
