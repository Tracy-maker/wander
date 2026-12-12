import {countUsage} from '../../utils/localUsage';
import React,{useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {buildStarterItinerary,localDate,MAX_TRIP_DAYS,saveItinerary,tripDate,validateEditableItinerary,MAX_DAY_STOPS} from '../../utils/pipItinerary.mjs';
import {destinationCountry,destinationSavedPlaces,exactDestinationCity} from '../../utils/itineraryDestination';
import {currencyDecimals,currencyForCountry} from '../../utils/tripCurrency.mjs';

import {CURRENCIES,amountError} from '../../utils/tripPlan.mjs';
import {coordinate} from '../../utils/mapData.mjs';
import {useTrip} from './TripContext';
import type {EditableItinerary} from '../../utils/pipItinerary.mjs';

type BudgetChoice='later'|'free'|'amount';
type Review={plan:EditableItinerary;budgetChoice:BudgetChoice};

export default function StarterTrip({currency}: {currency: string}){
 const navigate=useNavigate(),location=useLocation(),starter=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  if(location.hash!=='#trip-starter'||!starter.current)return;
  starter.current.open=true;
  starter.current.scrollIntoView({block:'start'});
 },[location.hash,location.key]);
 const origin=typeof location.state?.fromPlan==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(location.state.fromPlan)?'/trip/pip/'+encodeURIComponent(location.state.fromPlan):'/trip#trip-plans';
 const {trip}=useTrip();
 const [destination,setDestination]=useState(''),[error,setError]=useState(''),[days,setDays]=useState('2');
 const [budgetChoice,setBudgetChoice]=useState<BudgetChoice>('later'),[chosenCode,setChosenCode]=useState('');
 const [chosenDays,setChosenDays]=useState<Record<string,string>>({});
 const [review,setReview]=useState<Review|null>(null);
 const reviewTitle=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(review)reviewTitle.current?.focus();},[review]);
 const city=exactDestinationCity(destination);
 const code=chosenCode||currencyForCountry(city?.country||destinationCountry(destination))||currency||'USD';
 const places=destinationSavedPlaces(city,trip.saved).flatMap(place=>{
  const point=coordinate(place.latitude,place.longitude);
  return point?[{...place,...point}]:[];
 }).slice(0,48);
 const dayOptions=Array.from({length:Math.max(1,Math.min(MAX_TRIP_DAYS,Math.floor(Number(days))||1))},(_,i)=>i+1);
 function create(event: FormEvent<HTMLFormElement>){
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  const submitter=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
  try{
   let budget=0;
   if(budgetChoice==='amount'){
    const amount=String(fields.get('planned-budget')??'').trim();
    if(amountError(amount,code)||!Number.isFinite(Number(amount))||Number(amount)<=0)throw Error('Enter a positive budget, or choose Free or Decide later.');
    budget=Number(amount);
   }
   const blank=buildStarterItinerary({
    destination:fields.get('destination'),startDate:fields.get('start-date'),
    days:Number(fields.get('duration')),currency:code,budget
   });
   const plan=validateEditableItinerary({...blank,days:blank.days.map(day=>({...day,items:places
    .filter(place=>Number(chosenDays[place.id])===day.day).slice(0,MAX_DAY_STOPS).map(place=>({
     title:place.name,time:'',category:place.kind==='food'?'Food':place.kind==='event'?'Event':'Sightseeing',estimate:null,
     place:{id:place.id,name:place.name,latitude:place.lat,longitude:place.lng}
    }))}))});
   setError('');
   // Existing manual shortcut is explicitly labeled as a save; preview mode never writes storage.
   if(submitter?.value==='save')savePlan(plan);
   else setReview({plan,budgetChoice});
  }catch(e){setError((e as {message?: string}).message||'This plan could not be prepared. Try again.');}
 }
 function savePlan(plan:EditableItinerary){
  try{
   const saved=saveItinerary(window.localStorage,plan,{allowConfirmedPlaces:true});
   countUsage('manual_plan_created');
   setReview(null);setDestination('');setChosenDays({});setChosenCode('');setBudgetChoice('later');setDays('2');
   navigate('/trip/pip/'+encodeURIComponent(saved.id));
  }catch(e){setError((e as {message?: string}).message||'This plan could not be saved. Try again.');}
 }
 return <details ref={starter} id="trip-starter" className="ww-panel ww-trip-panel" style={{marginBottom:16}}>
  <summary><strong>Make a trip</strong></summary>
  <p>Pick a destination and dates, then review a plan in My Trip. No chat needed.</p>
  <form className="ww-trip-form" aria-label="Create a starter itinerary" onSubmit={create} onChange={()=>{if(error)setError('');if(review)setReview(null);}}>
   <label>Destination <input name="destination" value={destination} onChange={event=>{setDestination(event.target.value);setChosenDays({});setChosenCode('');}} required maxLength={100} placeholder="e.g. Tokyo"/></label>
   <label>Start date <input name="start-date" type="date" required defaultValue={localDate()}/></label>
   <label>Days <input name="duration" type="number" min={1} max={MAX_TRIP_DAYS} step={1} value={days} onChange={event=>{const value=event.target.value;setDays(value);setChosenDays(old=>Object.fromEntries(Object.entries(old).filter(([,d])=>Number(d)<=Number(value))));}} required/></label>
   <div className="ww-trip-actions" aria-label="Quick duration choices">{[1,2,3,5,7].map(n=><button key={n} type="button" className="ww-secondary" aria-pressed={days===String(n)} onClick={()=>{setDays(String(n));setChosenDays(old=>Object.fromEntries(Object.entries(old).filter(([,d])=>Number(d)<=n)));setReview(null);setError('');}}>{n===1?'1 day':n+' days'}</button>)}</div>
   <label>Budget <select aria-label="Budget choice" value={budgetChoice} onChange={event=>setBudgetChoice(event.target.value as BudgetChoice)}>
    <option value="later">Decide later</option><option value="free">Free / no spending planned</option><option value="amount">Set an amount</option>
   </select></label>
   {budgetChoice==='amount'&&<>
    <label>Budget currency <select value={code} onChange={event=>setChosenCode(event.target.value)}>{Array.from(new Set([code,...CURRENCIES])).map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Planned amount <input name="planned-budget" type="number" min={10**(-currencyDecimals(code))} step={10**(-currencyDecimals(code))} inputMode="decimal" required/></label>
   </>}
   {places.length>0?<fieldset><legend>Add places from Favorites (optional)</legend>
    {places.map(place=><label key={place.id}>{place.name}<select aria-label={'Day for '+place.name} value={chosenDays[place.id]||''} onChange={event=>setChosenDays(old=>({...old,[place.id]:event.target.value}))}>
     <option value="">Don't add</option>{dayOptions.map(day=><option key={day} value={day}>Day {day}</option>)}
    </select></label>)}
    {budgetChoice==='free'&&<p className="ww-small">Places you choose may charge admission. Check before you go.</p>}
   </fieldset>:<small className="ww-small">No nearby Favorites with a map pin yet. You can start with open days and add stops later.</small>}
   {error&&<p id="starter-error" role="alert">{error}</p>}
   <div className="ww-trip-actions"><button type="submit" value="preview">Review trip</button><button type="submit" value="save" className="ww-secondary">Create and save plan</button><Link className="ww-secondary" to={origin} onClick={()=>{if(starter.current)starter.current.open=false;}}>Cancel</Link></div>
  </form>
  {review&&<section className="ww-panel ww-trip-panel" aria-labelledby="starter-review">
   <h3 id="starter-review" tabIndex={-1} ref={reviewTitle}>Review your trip</h3>
   <p>{review.plan.destination} · {review.plan.days.length} {review.plan.days.length===1?'day':'days'}</p>
   <p>Budget: {review.budgetChoice==='free'?'Free / no spending planned':review.budgetChoice==='later'?'Decide later':review.plan.currency+' '+review.plan.budget}</p>
   <ol>{review.plan.days.map((day,i)=><li key={day.id}>Day {day.day} · {tripDate(review.plan.startDate,i)}: {day.items.length?day.items.map(stop=>stop.title).join(', '):'Open day'}</li>)}</ol>
   <button type="button" onClick={()=>savePlan(review.plan)}>Save to My Trip</button>
  </section>}
 </details>;
}
