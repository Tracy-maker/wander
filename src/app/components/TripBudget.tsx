import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {BudgetForm} from './ItineraryControls';
import {itineraryTotals,tripDate,updateItinerary} from '../../utils/pipItinerary.mjs';
import type {SavedItinerary,EditableActivity} from '../../utils/pipItinerary.mjs';
import {amountError,CURRENCIES,minorUnits,localDay} from '../../utils/tripPlan.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import TripSpendComparison from './TripSpendComparison';
import {SpendingTripNote,useTripLifecycle} from './TripLifecycle';
import {destinationCountry,exactDestinationCity} from '../../utils/itineraryDestination';
import {currencyDecimals,currencyForCountry} from '../../utils/tripCurrency.mjs';
import {readTripLifecycle,unlinkedNotesId} from '../../utils/tripLifecycle.mjs';
import {editTripStop} from '../../utils/itineraryEditor.mjs';

function StopEstimate({plan,dayId,stop}: {plan:SavedItinerary;dayId:string;stop:EditableActivity}){
 const [feedback,setFeedback]=useState(''),[error,setError]=useState('');
 return <form className="ww-trip-estimate-row" aria-label={'Estimate for '+stop.title} onSubmit={event=>{
  event.preventDefault();
  const amount=String(new FormData(event.currentTarget).get('estimate')??'').trim();
  const invalid=amount?amountError(amount,plan.currency,true):'';
  setFeedback('');setError(invalid);
  if(invalid)return;
  try{
   const estimate=amount?minorUnits(amount,plan.currency)!/10**currencyDecimals(plan.currency):null;
   updateItinerary(localStorage,plan.id,current=>{
    if(current.currency!==plan.currency)throw Error('The budget currency changed. Reopen the estimate.');
    return {days:editTripStop(current.days,dayId,stop.id,{estimate},stop)};
   });
   setFeedback('Estimate saved.');
  }catch{setError('Could not save this estimate. Your previous value is unchanged.');}
 }}>
  <label>{stop.title} <input name="estimate" aria-label={'Estimated cost for '+stop.title+' ('+plan.currency+')'} inputMode="decimal" maxLength={15}
   defaultValue={stop.estimate??''} placeholder="Not estimated" onChange={()=>{setFeedback('');setError('');}}/></label>
  <button type="submit" className="ww-secondary">Save estimate</button>
  {error&&<p role="alert" className="ww-save-form-error">{error}</p>}
  {feedback&&<p role="status" className="ww-save-form-status">{feedback}</p>}
 </form>;
}

export default function TripBudget({plans,requestedPlan,expenses,comparisonCurrency}: {plans:SavedItinerary[];requestedPlan:string;expenses:Expense[];comparisonCurrency:string}){
 const [id,setId]=useState(requestedPlan),[currencyStatus,setCurrencyStatus]=useState('');
 useEffect(()=>{setId(requestedPlan);setCurrencyStatus('');},[requestedPlan]);
 const selected=plans.find(plan=>plan.id===id),totals=selected?itineraryTotals(selected):null;
 const archived=selected?readTripLifecycle(selected.id).stage==='finished':false;
 const hasEstimates=Boolean(selected?.days.some(day=>day.items.some(stop=>stop.estimate!==null)));
 const display=(n:number)=>selected?.currency+' '+n.toLocaleString(undefined,{maximumFractionDigits:4});
 if(!plans.length)return null;
 return <section className="ww-panel ww-trip-panel ww-trip-budget" id="trip-budget" aria-label="Trip budgets">
  <div className="ww-trip-budget-top"><div><h2>Trip budgets</h2><p className="ww-small">Plan ahead in the trip’s saved currency. This is separate from what you actually paid.</p></div>
   <label className="ww-trip-budget-picker">Trip <select aria-label="Trip for budget" value={selected?.id||''} onChange={event=>{setId(event.target.value);setCurrencyStatus('');}}>
    <option value="">Choose a trip</option>{plans.map(plan=><option key={plan.id} value={plan.id}>{plan.name} · {plan.currency}</option>)}
   </select></label>
  </div>
  {selected&&totals&&<div className="ww-trip-budget-body" key={selected.id}>
   <p><strong>{selected.name}</strong> · {selected.destination} · {selected.currency} <Link to={'/trip/pip/'+encodeURIComponent(selected.id)}>Open plan</Link></p>
   {!archived&&!hasEstimates&&selected.budget===0&&<label>Plan currency <select aria-label="Plan currency" value={selected.currency} onChange={event=>{
    const currency=event.target.value;
    if(!CURRENCIES.includes(currency))return;
    try{updateItinerary(localStorage,selected.id,latest=>{
     if(latest.budget!==0||latest.days.some(d=>d.items.some(stop=>stop.estimate!==null)))throw Error('Budget or estimates have changed.');
     return {currency};
    });setCurrencyStatus('Plan currency saved.');}catch{setCurrencyStatus('Could not change the plan currency. Saved values are unchanged.');}
   }}>{Array.from(new Set([selected.currency,...CURRENCIES])).map(code=><option key={code}>{code}</option>)}</select><small>Available before you add a budget or estimates.</small></label>}
   {currencyStatus&&<p role="status" className="ww-small">{currencyStatus}</p>}
   {archived?<p className="ww-small">Archived planned budget: {selected.budget?display(selected.budget):'not set'}. Reopen this itinerary to edit planning estimates.</p>:<BudgetForm key={selected.id+':'+selected.currency} budget={selected.budget} currency={selected.currency}
    onSave={budget=>{updateItinerary(localStorage,selected.id,latest=>{if(latest.currency!==selected.currency)throw Error('Trip currency changed.');return {budget};});}}/>}
   {hasEstimates?<p>Estimated costs: <strong>{display(totals.estimated)}</strong>. {selected.budget>0&&<>{totals.remaining<0?'Over plan budget by':totals.unknown?'Budget after known estimates':'Estimated budget remaining'}: <strong>{display(Math.abs(totals.remaining))}</strong>. </>}
    {totals.unknown>0&&<small>{totals.unknown} {totals.unknown===1?'stop has':'stops have'} no estimate yet.</small>}</p>:<p className="ww-small">No stop costs estimated yet.</p>}
   <Link to="/currency" state={{budgetReference:{from:selected.currency,to:comparisonCurrency&&comparisonCurrency!==selected.currency?comparisonCurrency:selected.currency==='USD'?'AUD':'USD',amount:selected.budget||100}}}>Check a reference exchange rate</Link>
   <TripSpendComparison plan={selected} expenses={expenses}/>
   {!archived&&selected.days.some(day=>day.items.length>0)&&<details>
    <summary>Stop cost estimates (optional)</summary>
    {selected.days.filter(day=>day.items.length>0).map(day=><section key={day.id}><h3>Day {day.day}</h3>
     {day.items.map(stop=><StopEstimate key={stop.id+':'+selected.currency} plan={selected} dayId={day.id} stop={stop}/>)}
    </section>)}
   </details>}
  </div>}
 </section>;
}

const tripsOnDay=(plans:SavedItinerary[],date:string)=>plans.filter(plan=>date>=plan.startDate&&date<=tripDate(plan.startDate,plan.days.length-1));
const regionCountries:Record<string,string>={bali:'ID',denpasar:'ID','seminyak':'ID',ubud:'ID','巴厘岛':'ID','峇里島':'ID'};
export function expenseDayCurrencies(plans:SavedItinerary[],date:string){
 const byCurrency=new Map<string,string[]>();
 for(const plan of tripsOnDay(plans,date)){
  const country=exactDestinationCity(plan.destination)?.country||destinationCountry(plan.destination)||regionCountries[plan.destination.split(',')[0].trim().toLowerCase()];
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


export function SpendingDayNote({plans,selectedDate,requestedPlan}:{plans:SavedItinerary[];selectedDate:string;requestedPlan:string}){
 const [chosen,setChosen]=useState('');
 const {life:unlinked}=useTripLifecycle(unlinkedNotesId,true);
 const covering=tripsOnDay(plans,selectedDate);
 const hasUnlinked=unlinked?.notes.some(note=>note.date===selectedDate)??false;
 const showUnlinked=hasUnlinked||!covering.length;
 const plan=showUnlinked&&chosen===unlinkedNotesId?undefined:
  covering.find(p=>p.id===chosen)||covering.find(p=>p.id===requestedPlan)||
  covering.find(p=>readTripLifecycle(p.id).notes.some(note=>note.date===selectedDate))||
  (hasUnlinked?undefined:covering[0]);
 const id=plan?.id||unlinkedNotesId;
 const hasMultipleContexts=covering.length+Number(showUnlinked)>1;
 const context=hasMultipleContexts?
  <label className="ww-spending-note-picker">Note for <select value={id} onChange={event=>setChosen(event.target.value)}>
   {covering.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}
   {showUnlinked&&<option value={unlinkedNotesId}>Just this date</option>}
  </select></label>:<span>{plan?.name||'Just this date · no trip needed'}</span>;
 return <div className="ww-spending-day-note">
  <SpendingTripNote key={id+':'+selectedDate} planId={id} date={selectedDate} editable={selectedDate<=localDay()} context={context} hasMultipleContexts={hasMultipleContexts}/>
 </div>;
}
