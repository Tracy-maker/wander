import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import ScrollablePanel from './ScrollablePanel';
import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {BudgetForm} from './ItineraryControls';
import {tripDate,updateItinerary} from '../../utils/pipItinerary.mjs';
import type {SavedItinerary,EditableActivity} from '../../utils/pipItinerary.mjs';
import {amountError,CURRENCIES,minorUnits} from '../../utils/tripPlan.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import StructuredTripBudget from './StructuredTripBudget';
import TripSpendComparison from './TripSpendComparison';
import {perPersonBudget,tripTravelerCount} from '../../utils/tripParty';
import {destinationCountry,exactDestinationCity} from '../../utils/itineraryDestination';
import {currencyDecimals,currencyForCountry} from '../../utils/tripCurrency.mjs';
import {editTripStop} from '../../utils/itineraryEditor.mjs';
import {readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import {foreignActivityEstimate} from '../../utils/activityEstimate';
import {useStayScope} from './useStayScope';
import {readTripStays,tripStaysChanged} from '../../utils/stayStorage';
import TripPlanningEstimates from './TripPlanningEstimates';

function StopEstimate({plan,dayId,stop}: {plan:SavedItinerary;dayId:string;stop:EditableActivity}){
 const localStorage=workspaceLocalStorage();
 const [feedback,setFeedback]=useState(''),[error,setError]=useState('');
 const foreign=foreignActivityEstimate(stop,plan.currency);
 return <form data-scroll-item className="ww-trip-estimate-row" aria-label={'Estimate for '+stop.title} onSubmit={event=>{
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  const amount=String(fields.get('estimate')??'').trim();
  const removeForeign=foreign&&fields.get('removeForeignEstimate')==='on';
  const invalid=amount?amountError(amount,plan.currency,true):'';
  setFeedback('');setError(invalid);
  if(invalid)return;
  try{
   const estimate=amount&&!removeForeign?minorUnits(amount,plan.currency)!/10**currencyDecimals(plan.currency):null;
   updateItinerary(localStorage,plan.id,current=>{
    if(current.currency!==plan.currency)throw Error('The budget currency changed. Reopen the estimate.');
    if(foreign&&!amount&&!removeForeign)return {days:editTripStop(current.days,dayId,stop.id,{estimate:stop.estimate,optionalUnpaidEstimateCurrency:stop.optionalUnpaidEstimateCurrency},stop)};
    const optionalUnpaidEstimateCurrency=estimate!==null&&estimate>0&&fields.get('optionalUnpaidEstimate')==='on'?plan.currency:undefined;
    return {days:editTripStop(current.days,dayId,stop.id,{estimate,optionalUnpaidEstimateCurrency},stop)};
   });
   setFeedback('Estimate saved.');
  }catch{setError('Could not save this estimate. Your previous value is unchanged.');}
 }}>
  <label>{stop.title} <input name="estimate" aria-label={'Estimated cost for '+stop.title+' ('+plan.currency+')'} inputMode="decimal" maxLength={15}
   defaultValue={foreign?'':stop.estimate??''} placeholder="Not estimated" onChange={()=>{setFeedback('');setError('');}}/></label>
  {foreign&&<><small>Original estimate: {stop.optionalUnpaidEstimateCurrency} {stop.estimate}. Not included in {plan.currency} totals. Enter a replacement in {plan.currency}, or leave empty to keep the original.</small><label><span><input name="removeForeignEstimate" type="checkbox"/> Remove the original estimate</span></label></>}
  <label><span><input name="optionalUnpaidEstimate" type="checkbox" defaultChecked={stop.optionalUnpaidEstimateCurrency===plan.currency}/> Use in What If (optional and unpaid)</span></label>
  <button type="submit" className="ww-secondary">Save estimate</button>
  {error&&<p role="alert" className="ww-save-form-error">{error}</p>}
  {feedback&&<p role="status" className="ww-save-form-status">{feedback}</p>}
 </form>;
}

export default function TripBudget({plans,requestedPlan,expenses,comparisonCurrency}: {plans:SavedItinerary[];requestedPlan:string;expenses:Expense[];comparisonCurrency:string}){
 const localStorage=workspaceLocalStorage();
 const [id,setId]=useState(requestedPlan),[currencyStatus,setCurrencyStatus]=useState('');
 useEffect(()=>{setId(requestedPlan);setCurrencyStatus('');},[requestedPlan]);
 const selected=plans.find(plan=>plan.id===id),scope=useStayScope();
 // Read only the current authenticated scope, never a different account or a
 // guest fallback during sign-in. Refresh after scoped stay/sync writes.
 const [,refreshStays]=useState(0);
 useEffect(()=>{const refresh=()=>refreshStays(n=>n+1);window.addEventListener('storage',refresh);window.addEventListener(tripStaysChanged,refresh);return()=>{window.removeEventListener('storage',refresh);window.removeEventListener(tripStaysChanged,refresh);};},[]);
 let stays=null;
 if(selected&&scope.ready&&!scope.unavailable)try{const read=readTripStays(localStorage,selected.id,scope.ownerId);if(read.ok)stays=read.stays;}catch{/* Unreadable and pending are unknown, not an empty stay list. */}
 const perPerson=selected?perPersonBudget(selected):null;
 const travelers=tripTravelerCount(selected?.travelerCount);
 const archived=selected?readTripLifecycle(selected.id).stage==='finished':false;
 const hasEstimates=Boolean(selected?.days.some(day=>day.items.some(stop=>stop.estimate!==null)));
 const display=(n:number)=>selected?.currency+' '+n.toLocaleString(undefined,{maximumFractionDigits:4});
 if(!plans.length)return <section className="ww-panel ww-trip-panel ww-trip-budget" id="trip-budget" aria-label="Trip budgets">
  <h2>Trip budgets</h2><p>No trips to budget yet.</p><Link to="/trip">View My Journeys</Link>
 </section>;
 return <section className="ww-panel ww-trip-panel ww-trip-budget" id="trip-budget" aria-label="Trip budgets">
  <div className="ww-trip-budget-top"><div><h2>Trip budgets</h2><p className="ww-small">Plan ahead in the trip’s saved currency. This is separate from what you actually paid.</p></div>
   <label className="ww-trip-budget-picker">Trip <select aria-label="Trip for budget" value={selected?.id||''} onChange={event=>{setId(event.target.value);setCurrencyStatus('');}}>
    <option value="">Choose a trip</option>{plans.map(plan=><option key={plan.id} value={plan.id}>{plan.name} · {plan.currency}</option>)}
   </select></label>
  </div>
  {selected&&<div className="ww-trip-budget-body" key={selected.id}>
   <p><strong>{selected.name}</strong> · {selected.destination} · {selected.currency} <Link to={'/trip/pip/'+encodeURIComponent(selected.id)}>Open plan</Link></p>
   {!archived&&!hasEstimates&&selected.budget===0&&<label>Plan currency <select aria-label="Plan currency" value={selected.currency} onChange={event=>{
    const currency=event.target.value;
    if(!CURRENCIES.includes(currency))return;
    try{updateItinerary(localStorage,selected.id,latest=>{
     if(latest.budget!==0||latest.days.some(d=>d.items.some(stop=>stop.estimate!==null)))throw Error('Budget or estimates have changed.');
     return {currency};
    });setCurrencyStatus('Plan currency saved.');}catch{setCurrencyStatus('Could not change the plan currency. Saved values are unchanged.');}
   }}>{Array.from(new Set([selected.currency,...CURRENCIES])).map(code=><option key={code}>{code}</option>)}</select><small>Available before you add a budget or estimates.</small></label>}
   {perPerson&&<p className="ww-small">Group budget for {travelers} travelers: {display(selected.budget)} · Estimated per person: {perPerson}</p>}
   {currencyStatus&&<p role="status" className="ww-small">{currencyStatus}</p>}
   {archived?<p className="ww-small">Archived planned budget: {(selected.budget||selected.budgetIntent==='zero')?display(selected.budget):selected.budgetIntent==='free'?'free activities only':'not set'}. Reopen this itinerary to edit planning estimates.</p>:<>
    {selected.budgetIntent==='free'&&<p className="ww-small">Free activities only. Meals, lodging and transport may cost extra. Saving a budget amount removes this preference.</p>}
    <BudgetForm key={selected.id+':'+selected.currency} budget={selected.budget} budgetIntent={selected.budgetIntent} currency={selected.currency}
     onSave={(budget,reviewed,intent)=>{updateItinerary(localStorage,selected.id,latest=>{if(latest.currency!==selected.currency||latest.budget!==reviewed.budget||latest.budgetIntent!==reviewed.budgetIntent)throw Error('Trip budget changed.');return {budget,budgetIntent:intent};});}}/>
   </>}
   <TripPlanningEstimates plan={selected} stays={stays}/>
   <Link to="/currency" state={{budgetReference:{from:selected.currency,to:comparisonCurrency&&comparisonCurrency!==selected.currency?comparisonCurrency:selected.currency==='USD'?'AUD':'USD',amount:selected.budget||100}}}>Check a reference exchange rate</Link>
   <StructuredTripBudget key={selected.id} plan={selected} expenses={expenses} stays={stays} editable={!archived}/>
   <TripSpendComparison plan={selected} expenses={expenses}/>
   {!archived&&selected.days.some(day=>day.items.length>0)&&<details>
    <summary>Stop cost estimates (optional)</summary>
    <ScrollablePanel label="Stop cost estimate list" initialItems={3} mobileOnly>{selected.days.filter(day=>day.items.length>0).map(day=><section key={day.id}><h3>Day {day.day}</h3>
     {day.items.map(stop=><StopEstimate key={stop.id+':'+selected.currency} plan={selected} dayId={day.id} stop={stop}/>)}
    </section>)}</ScrollablePanel>
   </details>}
  </div>}
 </section>;
}

const tripsOnDay=(plans:SavedItinerary[],date:string)=>plans.filter(plan=>date>=plan.startDate&&date<=tripDate(plan.startDate,plan.days.length-1));
const regionCountries:Record<string,string>={bali:'ID',denpasar:'ID','seminyak':'ID',ubud:'ID','巴厘岛':'ID','峇里島':'ID'};
export function expenseDayCurrencies(plans:SavedItinerary[],date:string){
 const byCurrency=new Map<string,string[]>();
 for(const plan of tripsOnDay(plans,date)){
  const country=plan.destinationCity?.country||exactDestinationCity(plan.destination)?.country||destinationCountry(plan.destination)||regionCountries[plan.destination.split(',')[0].trim().toLowerCase()];
  const code=currencyForCountry(country);
  if(!code||!CURRENCIES.includes(code))continue;
  const names=byCurrency.get(code)||[];
  if(!names.includes(plan.destination))names.push(plan.destination);
  byCurrency.set(code,names);
 }
 return [...byCurrency].map(([code,names])=>({code,names}));
}

export function TripDayLinks({plans,selectedDate}:{plans:SavedItinerary[];selectedDate:string}){
 const covering=tripsOnDay(plans,selectedDate);
 if(!covering.length)return null;
 return <aside className="ww-trip-day-matches" aria-label="Trips on the selected date">
  <h3>Trips on {selectedDate}</h3><ul>{covering.map(plan=><li key={plan.id}><Link to={'/trip/pip/'+encodeURIComponent(plan.id)+'?date='+encodeURIComponent(selectedDate)}>{plan.name} · {plan.destination}</Link></li>)}</ul>
 </aside>;
}
