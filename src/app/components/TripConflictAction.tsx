import {useEffect,useId,useRef,useState} from 'react';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {reviewTripTimeRepair,tripTimeRepairOptions} from '../../utils/tripTimeRepair.ts';
import type {TimeRepairClock,TimeRepairLife,TimeRepairReview,TimeRepairScope} from '../../utils/tripTimeRepair.ts';

export default function TripConflictAction({plan,life,scope,getClock,onApply}:{plan:SavedItinerary;life:TimeRepairLife;scope:TimeRepairScope;
 getClock:()=>TimeRepairClock;onApply:(review:TimeRepairReview)=>boolean;}){
 const labelId=useId();
 const trigger=useRef<HTMLButtonElement>(null),heading=useRef<HTMLHeadingElement>(null),returnFocus=useRef(false);
 const [open,setOpen]=useState(false),[preview,setPreview]=useState<TimeRepairReview|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  if(open)heading.current?.focus({preventScroll:true});
  else if(returnFocus.current){returnFocus.current=false;trigger.current?.focus({preventScroll:true});}
 },[open,preview]);
 let options:ReturnType<typeof tripTimeRepairOptions>=[];
 try{if(open&&!preview)options=tripTimeRepairOptions(plan,scope,life,getClock());}catch{/* Manual editing below remains available. */}

 function cancel(){
  returnFocus.current=true;
  setOpen(false);setPreview(null);setError('');
 }
 return <>
  {!open&&<button ref={trigger} type="button" className="ww-secondary" onClick={()=>setOpen(true)}>Review time options</button>}
  {open&&<section className="ww-conflict-action" aria-labelledby={labelId}>
   <h4 id={labelId} ref={heading} tabIndex={-1}>{preview?'Preview time change':'Choose a time to preview'}</h4>
   <p className="ww-small">Checks recorded times only, not opening hours, bookings or travel time.</p>
   {preview?<><p><strong>{preview.before.title}</strong> · {scope.date}</p>
    <p>Before: {preview.before.time} · After: {preview.after.time}</p>
    {preview.unchecked>0&&<p className="ww-small">{preview.unchecked} other stop(s) lack an exact time and could not be checked.</p>}
    <p className="ww-small">Only this stop’s time changes. Nothing will be booked or cancelled.</p>
    <div className="ww-trip-actions">
     <button type="button" onClick={()=>{
      if(!onApply(preview))setError('The change was not saved. Cancel and review the latest day before trying again.');
     }}>Confirm time change</button>
     <button type="button" className="ww-secondary" onClick={()=>{setPreview(null);setError('');}}>Back to time options</button>
     <button type="button" className="ww-secondary" onClick={cancel}>Cancel time change</button>
    </div>
   </>:<>
    {!options.length&&<p role="status">No checked time option is available. Review the times yourself in the day editor below. Nothing has been changed.</p>}
    {options.map(option=><div key={option.id} className="ww-conflict-options">
     <p><strong>{option.title}</strong></p>
     <div className="ww-trip-actions">{option.times.map(time=><button key={time} type="button" className="ww-secondary"
      aria-label={'Preview '+option.title+' at '+time} onClick={()=>{
       try{setPreview(reviewTripTimeRepair(plan,scope,life,getClock(),option.id,time));setError('');}
       catch(e){setError(e instanceof Error?e.message:'Could not preview that time.');}
      }}>{time}</button>)}</div>
    </div>)}
    <button type="button" className="ww-secondary" onClick={cancel}>Cancel time change</button>
   </>}
   {error&&<p role="alert">{error}</p>}
  </section>}
 </>;
}
