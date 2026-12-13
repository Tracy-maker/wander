import {MAX_TRAVELERS} from '../../utils/tripParty';
import './trip-party.css';

const counts=Array.from({length:MAX_TRAVELERS},(_,index)=>index+1);

export default function TripPartyPicker({count,onChange,label='Travelers (optional)',disabled=false}:{
 count:number;onChange:(count:number)=>void;label?:string;disabled?:boolean;
}){
 return <label className="ww-trip-party-picker">{label}
  <select value={count} disabled={disabled} onChange={event=>onChange(Number(event.target.value))}>
   {counts.map(n=><option key={n} value={n}>{n} {n===1?'traveler':'travelers'}</option>)}
  </select>
 </label>;
}
