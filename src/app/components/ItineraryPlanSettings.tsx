import type {RefObject} from 'react';
import {Link} from 'react-router-dom';
import type {NavigateFunction} from 'react-router-dom';
import {fullDeviceTripStorage,pipTripLimitMessage} from '../../utils/pipItinerary.mjs';
import type {ItineraryPatch,SavedItinerary,TripArrival} from '../../utils/pipItinerary.mjs';
import type {tripDateOverlaps} from '../../utils/tripArrival';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';
import TripPartyPicker from './TripPartyPicker';
import PipTripQuestions from './TravelBuddy/PipTripQuestions';

export type ArrivalEdit={tripId:string;date:string;originalStart:string;originalArrival?:TripArrival;time:string;departureDate:string;mode:'plan'|'open'|''};
type SettingsProps={
 visible:boolean;
 trip:{id:string;plan:SavedItinerary;plans:SavedItinerary[];preview:boolean;archived:boolean;travelerCount:number;dateOverlaps:ReturnType<typeof tripDateOverlaps>};
 editor:{arrivalEdit:ArrivalEdit|null;setArrivalEdit:(value:ArrivalEdit|null)=>void;dateError:string;setDateError:(value:string)=>void;
  editStartDate:(value:string)=>void;confirmArrivalEdit:()=>void;update:(patch:ItineraryPatch,feedback?:string)=>SavedItinerary|undefined};
 actions:{navigate:NavigateFunction;saveOffline:()=>void;removePlan:()=>Promise<void>;budgetLink:string;showBudget:boolean;
  newPipDialog:RefObject<HTMLDialogElement>;newPipOpen:boolean;setNewPipOpen:(value:boolean)=>void};
 feedback:{message:string;error:string;downloadNote:string};
};

/** Plan settings and utility actions. The workspace retains draft state across tabs. */
export default function ItineraryPlanSettings({visible,trip,editor,actions,feedback}:SettingsProps){
 const {id,plan,plans,preview,archived,travelerCount,dateOverlaps}=trip;
 const {arrivalEdit,setArrivalEdit,dateError,setDateError,editStartDate,confirmArrivalEdit,update}=editor;
 const {navigate,saveOffline,removePlan,budgetLink,showBudget,newPipDialog,newPipOpen,setNewPipOpen}=actions;
 const {message,error,downloadNote}=feedback;
 return <div className="ww-trip-detail-extras ww-plan-bookmark-panel" hidden={!visible} aria-label="Trip details and settings">
   <h2 className="ww-section-title" data-workspace-heading={visible?true:undefined} tabIndex={-1}>Plan settings</h2>
   {message&&visible&&<p role="status" className="ww-trip-feedback">{message}</p>}
   {error&&visible&&<p role="alert" className="ww-trip-feedback ww-trip-error">{error}</p>}
   {!preview&&plans.length>1&&<label className="ww-mobile-trip-switch">Switch trip <select value={id} onChange={event=>navigate('/trip/pip/'+encodeURIComponent(event.target.value))}>
    {plans.map(item=><option key={item.id} value={item.id}>{item.name||item.destination}</option>)}
   </select></label>}

  {!preview&&<div className="ww-trip-utility-actions">
   <button type="button" className="ww-link-button ww-trip-utility-control" aria-label="Download trip plan" aria-describedby="trip-download-help" onClick={saveOffline}>
    <strong>Download trip plan</strong><small id="trip-download-help">Open it offline</small>
   </button>
   <Link className="ww-link-button ww-trip-utility-control" to={budgetLink} aria-label="View trip budget" aria-describedby="trip-budget-glance-amount">
    <strong>View trip budget</strong><small id="trip-budget-glance-amount">{showBudget?<><span>{travelerCount>1?'Group budget':'Planned budget'}</span>: <span>{plan.currency} {plan.budget.toLocaleString(undefined,{maximumFractionDigits:currencyDecimals(plan.currency)})}</span></>:'See or edit your budget'}</small>
   </Link>
   {downloadNote&&<p role="status" className="ww-small">{downloadNote}</p>}
  </div>}
  <section className="ww-panel ww-trip-panel ww-trip-plan-sidebar" aria-labelledby="trip-your-plans">
   <h2 id="trip-your-plans" className="ww-section-title"><span className="ww-all-trip-label">Your plans</span><span className="ww-mobile-settings-label">This trip</span></h2>
   <div className="ww-chips">{plans.map(p=><button type="button" key={p.id} aria-pressed={p.id===id} onClick={()=>navigate('/trip/pip/'+encodeURIComponent(p.id))}>{p.name||p.destination}</button>)}</div>
  <div className="ww-itinerary-plan-detail">
   <div className="ww-trip-settings-fields"><label>Plan name <input aria-label="Plan name" value={plan.name} maxLength={100} readOnly={archived} onChange={event=>update({name:event.target.value})}/><small>Display name only.</small></label>
   <label>Start date <input type="date" value={arrivalEdit?.date??plan.startDate} readOnly={archived} onChange={event=>editStartDate(event.target.value)}
    aria-invalid={Boolean(dateError)} aria-describedby={dateError?'trip-start-date-error':undefined}/></label>
   {!preview&&<TripPartyPicker count={travelerCount} label="Travelers" disabled={archived} onChange={value=>{update({travelerCount:value},'Travelers updated.');}}/>}</div>
   {!archived&&!arrivalEdit&&(plan.arrival||dateOverlaps.some(row=>!row.sameCity&&row.canShareBoundary&&!row.transfer&&row.first===plan.startDate))&&<button type="button" className="ww-secondary" onClick={()=>editStartDate(plan.startDate)}>Edit arrival details</button>}
   {!archived&&arrivalEdit&&<fieldset className="ww-trip-inline">
    <legend>Confirm arrival on {arrivalEdit.date}</legend>
    <p className="ww-small">Your current dates and arrival details stay unchanged until you confirm. Times are local to your destination.</p>
    {plan.arrival&&<p className="ww-small">Previously saved: {plan.arrival.date}{plan.arrival.time?' at '+plan.arrival.time:''}{plan.arrival.departureDate?' · Departure '+plan.arrival.departureDate:''}.</p>}
    <div className="ww-trip-settings-fields">
     <label>Departure date (optional) <input type="date" max={arrivalEdit.date} value={arrivalEdit.departureDate} onChange={e=>setArrivalEdit({...arrivalEdit,departureDate:e.target.value})}/></label>
     <label>Arrival time (local) <input type="time" value={arrivalEdit.time} onChange={e=>setArrivalEdit({...arrivalEdit,time:e.target.value})}/></label>
     <label>Arrival day <select aria-label="Arrival day" value={arrivalEdit.mode} onChange={e=>setArrivalEdit({...arrivalEdit,mode:e.target.value as typeof arrivalEdit.mode})}>
      <option value="">Choose one</option><option value="plan">Plan after arrival</option><option value="open">Leave arrival day open</option>
     </select></label>
    </div>
    <div className="ww-trip-actions"><button type="button" onClick={confirmArrivalEdit}>Confirm arrival details</button>
     <button type="button" className="ww-secondary" onClick={()=>{setArrivalEdit(null);setDateError('');}}>Cancel date change</button></div>
   </fieldset>}
   {dateError&&<p role="alert" className="ww-small ww-trip-error" id="trip-start-date-error">{dateError}</p>}
   {archived&&<p>Reopen this trip to change the plan.</p>}
   {!preview&&<div className="ww-trip-settings-actions">
    <button type="button" className="ww-secondary ww-trip-delete-link" aria-describedby="delete-trip-warning" onClick={removePlan}>Delete plan</button>
    <span id="delete-trip-warning" className="ww-trip-settings-warning">Deletes this trip’s plan, accommodation and progress from this device. Payments and favorites are kept. Can’t be undone.</span>
   </div>}
  </div>
  </section>
{!preview&&<div className="ww-itinerary-new-trip" role="group" aria-label="Start a separate trip">
   <span className="ww-itinerary-new-label">Start a new trip</span>
   <Link to="/trip#trip-starter" state={{fromPlan:id}} className="ww-link-button ww-itinerary-new-control">Make a trip</Link>
   <button type="button" className="ww-itinerary-new-control ww-itinerary-pip-control" aria-haspopup="dialog" onClick={()=>{
    newPipDialog.current?.showModal();setNewPipOpen(true);
   }}>Plan with Pip</button>
  </div>}
  {!preview&&<dialog ref={newPipDialog} className="ww-pip-fill-dialog" aria-labelledby="new-trip-pip-title" onClose={()=>setNewPipOpen(false)}>
   <header className="ww-pip-fill-head"><h2 id="new-trip-pip-title">Plan a new trip</h2>
    <button type="button" className="ww-secondary" onClick={()=>newPipDialog.current?.close()}>Close</button>
   </header>
   <div className="ww-pip-fill-body">{newPipOpen&&(()=>{
    const limit=fullDeviceTripStorage();
    return limit?<p role="alert">{pipTripLimitMessage(limit)} <Link to="/trip#trip-plans">See saved trips</Link></p>:
     <PipTripQuestions onClose={()=>newPipDialog.current?.close()} onSave={()=>newPipDialog.current?.close()}/>;
   })()}</div>
  </dialog>}
  </div>;
}
