export type OptionalArrivalChoice={mode:''|'open'|'after';time:string};

export default function OptionalTripArrival({choice,onChange}:{
 choice:OptionalArrivalChoice;onChange:(next:OptionalArrivalChoice)=>void;
}){
 return <details className="ww-optional-trip-arrival" open={choice.mode?true:undefined}>
  <summary>Arrival day (optional)</summary>
  <label>First day <select aria-label="First day" value={choice.mode} onChange={e=>onChange({mode:e.target.value as OptionalArrivalChoice['mode'],time:choice.time})}>
   <option value="">No arrival restrictions</option>
   <option value="open">Leave the day open</option>
   <option value="after">Plan after I arrive</option>
  </select></label>
  {choice.mode==='after'&&<label>First-day arrival time (local)
   <input aria-label="First-day arrival time (local)" type="time" value={choice.time} onChange={e=>onChange({...choice,time:e.target.value})}/>
  </label>}
 </details>;
}
