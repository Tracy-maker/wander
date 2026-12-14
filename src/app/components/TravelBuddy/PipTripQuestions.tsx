import React,{useEffect,useRef,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {buildStarterItinerary,DeviceTripLimitError,formatTripCity,localDate,MAX_TRIP_DAYS,pipTripLimitMessage,saveItinerary,tripDate,validDate,validateEditableItinerary} from '../../../utils/pipItinerary.mjs';
import type {EditableItinerary,TripArrival} from '../../../utils/pipItinerary.mjs';
import {destinationCountry,destinationSavedPlaces,exactDestinationCity,tripCityFormatHint,tripCityLabel} from '../../../utils/itineraryDestination';
import {currencyDecimals,currencyForCountry} from '../../../utils/tripCurrency.mjs';
import {CURRENCIES,minorUnits} from '../../../utils/tripPlan.mjs';
import {coordinate} from '../../../utils/mapData.mjs';
import {countUsage} from '../../../utils/localUsage';
import {useTrip} from '../TripContext';
import PipFillTrip from '../PipFillTrip';
import TripPartyPicker from '../TripPartyPicker';
import {perPersonBudget} from '../../../utils/tripParty';
import {applyTripFill,foodPreferences,sightPreferences} from '../../../utils/pipFillTrip';
import type {TripPreferences} from '../../../utils/pipFillTrip';
import {sharedTripStart,validArrivalTime} from '../../../utils/tripArrival';
import './pip-trip-questions.css';

type Step='departure'|'destination'|'start'|'overlap'|'arrival'|'arrival-day'|'days'|'end'|'budget'|'currency'|'amount'|'favorite'|'review';
type Budget='later'|'free'|'amount';
export default function PipTripQuestions({initialCity='',initialDays,initialStart,fromCityChat=false,onClose,onSave}:{
 initialCity?:string;initialDays?:number;initialStart?:string;fromCityChat?:boolean;onClose:()=>void;onSave:()=>void;
}){
 const {trip}=useTrip(), navigate=useNavigate();
 const [step,setStep]=useState<Step>(()=>fromCityChat&&initialCity?'start':'departure');
 const [departureCity,setDepartureCity]=useState('');
 const [city,setCity]=useState(()=>formatTripCity(initialCity)),[start,setStart]=useState(()=>validDate(initialStart)?initialStart:localDate()),[end,setEnd]=useState('');
 const confirmedCity=useRef(formatTripCity(initialCity));
 const [days,setDays]=useState(initialDays||0),[mode,setMode]=useState<Budget>('later');
 const [customDates,setCustomDates]=useState(false);
 const [code,setCode]=useState(''),[amount,setAmount]=useState(''),[favorite,setFavorite]=useState('');
 const [error,setError]=useState<string | DeviceTripLimitError>(''),[review,setReview]=useState<EditableItinerary|null>(null);
 const questionHeading=useRef<HTMLHeadingElement>(null);
 const draftHeading=useRef<HTMLHeadingElement>(null),saving=useRef(false),preparedInputs=useRef('');
 const [arrival,setArrival]=useState<TripArrival|undefined>();
 const [arrivalTime,setArrivalTime]=useState('');
 const [shared,setShared]=useState<{cities:string[];currencies:string[]}>({cities:[],currencies:[]});
 const overlaps=shared.cities;
 const [preferences,setPreferences]=useState<TripPreferences>({food:'',sight:''});
 const [travelerCount,setTravelerCount]=useState(1);
 const perPerson=review?perPersonBudget({...review,travelerCount}):null;
 const [draftStatus,setDraftStatus]=useState('');
 const [reviewNotice,setReviewNotice]=useState('');
 useEffect(()=>{questionHeading.current?.focus({preventScroll:true});questionHeading.current?.scrollIntoView({block:'nearest'});},[step]);
 useEffect(()=>{
  if(!draftStatus||step!=='review')return;
  const frame=requestAnimationFrame(()=>{draftHeading.current?.focus({preventScroll:true});draftHeading.current?.scrollIntoView({block:'nearest'});});
  return()=>cancelAnimationFrame(frame);
 },[draftStatus,review?.days,step]);
 const cityMatch=exactDestinationCity(city);
 const defaultCurrency=currencyForCountry(cityMatch?.country||destinationCountry(city))||trip.currency||'USD';
 const currency=code||defaultCurrency;
 function favorites(choice:Budget){
  return destinationSavedPlaces(cityMatch,trip.saved).filter(p=>p.kind==='food'?preferences.food!=='skip':p.kind==='attraction'&&preferences.sight!=='skip').flatMap(p=>{
   const pin=coordinate(p.latitude,p.longitude);
   return pin&&(choice!=='free'||p.admission==='free')?[{...p,...pin}]:[];
  }).slice(0,20);
 }
 function go(next:Step){setError('');setStep(next);}
 function prepare(choice:Budget,budget:number,placeId=''){
  const planningCurrency=choice==='amount'?currency:defaultCurrency;
  const signature=JSON.stringify([city,departureCity,start,days,choice,budget,placeId,planningCurrency,preferences.food,preferences.sight,arrival]);
  if(review&&preparedInputs.current===signature){go('review');return;}
  const replacesSuggestions=Boolean(draftStatus);
  setDraftStatus('');
  try{
   const plan=buildStarterItinerary({destination:city,departureCity,startDate:start,days,currency:planningCurrency,budget,budgetIntent:choice==='amount'?undefined:choice});
   const usableArrival=arrival?.date===start?arrival:undefined;
   const withArrival={...plan,...(usableArrival?{arrival:usableArrival}:{})};
   const place=usableArrival?undefined:favorites(choice).find(p=>p.id===placeId);
   setReview(place?validateEditableItinerary({...withArrival,days:plan.days.map((day,i)=>i?day:{...day,items:[{
    title:place.name,time:'',category:place.kind==='food'?'Food':place.kind==='event'?'Event':'Sightseeing',
    estimate:null,place:{id:place.id,name:place.name,latitude:place.lat,longitude:place.lng}
   }]})}):withArrival);
   preparedInputs.current=signature;
   setReviewNotice(replacesSuggestions?'Your trip details changed. Earlier draft suggestions were not carried over. You can draft them again.':'');
   go('review');
  }catch(e){setError(e instanceof Error?e.message:'That draft could not be prepared.');}
 }
 function advance(choice:Budget,budget=0){
  if(!arrival&&favorites(choice).length){setFavorite('');go('favorite');}
  else prepare(choice,budget);
 }
 function save(){
  if(!review||saving.current)return;
  saving.current=true;
  let saved;
  try{saved=saveItinerary(window.localStorage,{...review,travelerCount},{allowConfirmedPlaces:true});}
  catch(e){saving.current=false;setError(e instanceof DeviceTripLimitError?e:e instanceof Error?e.message:'That draft could not be saved.');return;}
  countUsage('pip_plan_saved');
  onSave();navigate('/trip/pip/'+encodeURIComponent(saved.id),{state:{justSavedTrip:saved.id}});
 }
 const questions:Record<Step,string>={
  departure:'Where are you leaving from?',destination:'Where would you like to go?',start:'When do you want to start?',days:'How long is your trip?',
  overlap:'Are you travelling between these cities that day?',arrival:'About what time will you arrive?', 'arrival-day':'Would you like plans on arrival day?',
  end:'When does your trip end?',budget:'What’s your budget?',currency:'Which currency should we use?',
  amount:'How much would you like to budget?',favorite:'Add a place from Favorites?',review:'Review your trip'
 };
 return <section className="ww-panel pip-trip-questions" aria-label="Plan a trip with Pip">
  <h3 ref={questionHeading} tabIndex={-1}>{questions[step]}</h3>
  {step==='departure'&&<>
   <form onSubmit={e=>{e.preventDefault();if(!departureCity.trim())return;const full=tripCityLabel(departureCity);if(!full){setError(tripCityFormatHint);return;}setDepartureCity(full);go('destination');}}>
    <input aria-label="Departure city" maxLength={100} value={departureCity} placeholder="e.g. Melbourne, Australia" onChange={e=>setDepartureCity(e.target.value)}/><button disabled={!departureCity.trim()}>Next</button>
   </form>
  </>}
  {step==='destination'&&<form onSubmit={e=>{e.preventDefault();if(!city.trim()){setError('Enter a town or city.');return;}
   const destination=tripCityLabel(city);
   if(!destination){setError(tripCityFormatHint);return;}
   if(confirmedCity.current!==destination){setCode('');setFavorite('');}
   confirmedCity.current=destination;setCity(destination);go('start');}}>
   <input aria-label="Destination" maxLength={100} value={city} placeholder="e.g. Melbourne, Australia" onChange={e=>setCity(e.target.value)}/><button>Next</button>
  </form>}
  {step==='start'&&<>
   {initialStart&&<p className="ww-small">These dates overlap a saved trip. Confirm when you arrive before preparing new stops. Your original chat draft is kept until you save or discard it.</p>}
   <fieldset className="pip-city-preferences"><legend>{cityMatch?'Plan with Pip in '+cityMatch.name.split(',')[0]:'Plan with Pip'}</legend>
    <div className="pip-city-preference-grid">
     <label>What would you like to eat?<select value={preferences.food} onChange={event=>setPreferences(p=>({...p,food:event.target.value as TripPreferences['food']}))}>
      {Object.entries(foodPreferences).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label>What would you like to see?<select value={preferences.sight} onChange={event=>setPreferences(p=>({...p,sight:event.target.value as TripPreferences['sight']}))}>
      {Object.entries(sightPreferences).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    </div>
    <TripPartyPicker count={travelerCount} onChange={setTravelerCount} label="How many travelers?"/>
    <small className="ww-small">Pick what sounds good, or leave the suggestions open.</small>
   </fieldset>
   <form onSubmit={e=>{e.preventDefault();if(!validDate(start)){setError('Choose a start date.');return;}
    if(preferences.food==='skip'&&preferences.sight==='skip'){setError('Pick food or sights, or leave a choice as Anything.');return;}
    const match=sharedTripStart(window.localStorage,city,start);
    setShared(match);setArrival(undefined);setArrivalTime('');
    go(match.cities.length?'overlap':'days');}}>
   <input type="date" aria-label="Start date" value={start} onChange={e=>setStart(e.target.value)} required/><button>Next</button>
  </form></>}
  {step==='overlap'&&<>
   <p>{start} is already part of a saved trip in {overlaps.join(', ')}. That trip won’t change.</p>
   {shared.currencies.length>1&&<p className="ww-small">Currencies for this date: {shared.currencies.join(', ')}. Record each expense in the currency you paid.</p>}
   <div className="pip-quick pip-trip-choice-grid">
    <button type="button" onClick={()=>go('arrival')}>Yes, it’s a travel day</button>
    <button type="button" onClick={()=>{setArrival(undefined);go('days');}}>No, plan separately</button>
   </div>
  </>}
  {step==='arrival'&&<>
   <p>Use local time in {city.split(',')[0]}.</p>
   <form onSubmit={e=>{e.preventDefault();if(!validArrivalTime(arrivalTime)){setError('Enter a local arrival time.');return;}go('arrival-day');}}>
    <input type="time" aria-label="Arrival time" value={arrivalTime} onChange={e=>setArrivalTime(e.target.value)} required/><button>Next</button>
   </form>
   <button type="button" onClick={()=>{setArrival({date:start,planThatDay:false});go('days');}}>Not sure · leave that day open</button>
  </>}
  {step==='arrival-day'&&<div className="pip-quick pip-trip-choice-grid">
   <button type="button" onClick={()=>{setArrival({date:start,time:arrivalTime,planThatDay:true});go('days');}}>Plan after I arrive</button>
   <button type="button" onClick={()=>{setArrival({date:start,time:arrivalTime,planThatDay:false});go('days');}}>Leave arrival day open</button>
  </div>}
  {step==='days'&&<>{initialDays&&<p className="ww-small">You asked for {initialDays} {initialDays===1?'day':'days'}. Keep it or choose a different length.</p>}
   <div className="pip-quick pip-trip-choice-grid" role="group" aria-label="Trip length choices">{[1,2,3,4,5,6,7,...(initialDays&&initialDays>7?[initialDays]:[])].map(n=><button type="button" key={n} onClick={()=>{if(!validDate(tripDate(start,n-1))){setError('Choose an earlier start date.');return;}setDays(n);setCustomDates(false);go('budget');}}>{n===1?'1 day':n+' days'}</button>)}
   <button type="button" onClick={()=>go('end')}>Custom dates</button>
  </div></>}
  {step==='end'&&<form onSubmit={e=>{e.preventDefault();const n=validDate(end)?(Date.parse(end)-Date.parse(start))/86400000+1:0;
   if(!Number.isInteger(n)||n<1||n>MAX_TRIP_DAYS){setError('Choose an end date within '+MAX_TRIP_DAYS+' days of your start date.');return;}setDays(n);setCustomDates(true);go('budget');}}>
   <input type="date" aria-label="End date" min={start} value={end} onChange={e=>setEnd(e.target.value)} required/><button>Next</button>
  </form>}
  {step==='budget'&&<div className="pip-quick pip-trip-choice-grid" role="group" aria-label="Budget choices">
   <button type="button" onClick={()=>{setMode('free');advance('free');}}>Free / no spending planned</button>
   <button type="button" onClick={()=>{setMode('later');advance('later');}}>Decide later</button>
   <button type="button" onClick={()=>{setMode('amount');go('currency');}}>Set an amount</button>
  </div>}
  {step==='currency'&&<form onSubmit={e=>{e.preventDefault();go('amount');}}>
   <select aria-label="Budget currency" value={currency} onChange={e=>setCode(e.target.value)}>{Array.from(new Set([currency,...CURRENCIES])).map(c=><option key={c}>{c}</option>)}</select><button>Next</button>
  </form>}
  {step==='amount'&&<form onSubmit={e=>{e.preventDefault();const decimals=currencyDecimals(currency),n=minorUnits(amount,currency);if(n==null||n<=0){setError(decimals===0?'Enter a whole number above zero in '+currency+'.':'Enter an amount above zero in '+currency+' with up to '+decimals+' decimal places.');return;}advance('amount',n/10**decimals);}}>
   <input aria-label={'Planned amount ('+currency+')'} value={amount} onChange={e=>setAmount(e.target.value)} inputMode="decimal"/><button>Next</button>
  </form>}
  {step==='favorite'&&<form onSubmit={e=>{e.preventDefault();prepare(mode,mode==='amount'?Number(amount):0,favorite);}}>
   <select aria-label="Place from Favorites" value={favorite} onChange={e=>setFavorite(e.target.value)}><option value="">Skip for now</option>{favorites(mode).map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select><button>Review trip</button>
  </form>}
  {step==='review'&&review&&<>
   {reviewNotice&&<p role="status" className="pip-trip-review-note">{reviewNotice}</p>}
   <div className="pip-trip-review-info"><p>{review.destination} · {review.days.length} {review.days.length===1?'day':'days'}</p>
   <p>{review.startDate}{review.days.length>1?' to '+tripDate(review.startDate,review.days.length-1):''}</p>
   {review.departureCity&&<p>From: {review.departureCity}</p>}
   {review.arrival&&<p>{review.arrival.planThatDay?'Arrival at '+review.arrival.time+' local time. Pip will suggest one meal and one sight, starting at least one hour later.':'Day 1 is left open for travel.'}</p>}
   {review.arrival&&overlaps.length>0&&<p>Keep spending in its original currency. Choose the currency when logging an expense on the shared date.</p>}
   <TripPartyPicker count={travelerCount} onChange={value=>{setTravelerCount(value);setError('');}}/>
   <p>{perPerson?'Group budget':'Budget'}: {mode==='free'?'Free / no spending planned':mode==='later'?'Decide later':currency+' '+review.budget}</p>
   {perPerson&&<p className="ww-small">Estimated per person: {perPerson}</p>}</div>
   {draftStatus?null:review.days.some(day=>day.items.length>0)?<details><summary>Review proposed stops</summary><ol>{review.days.map(day=><li key={day.id}>Day {day.day}: {day.items.map(stop=>stop.title).join(', ')||'Open'}</li>)}</ol></details>:
    <p className="pip-trip-review-note">These days are open. Draft suggestions now, or save and add stops yourself.</p>}
   {cityMatch?<PipFillTrip plan={{...review,id:'new-pip-draft'}} city={cityMatch} places={destinationSavedPlaces(cityMatch,trip.saved)}
     notBefore={localDate()} explore={null} dayIndex={0} draftOnly preferences={preferences}
     onApply={(snapshot,slots)=>{
      try{setReview({...review,days:applyTripFill({...review,id:'new-pip-draft'},snapshot,slots)});setDraftStatus('Stops added to the draft. Nothing is saved until you choose Save to My Trip.');return true;}
      catch(e){setError(e instanceof Error?e.message:'The draft changed. Try again.');return false;}
     }}/>:
    <p className="ww-small pip-trip-review-note">Pip needs a recognized destination city to suggest nearby stops. You can save open days and confirm a city in My Trip.</p>}
   {draftStatus&&<section className="pip-trip-draft-preview" aria-label="Draft itinerary">
    <h4 ref={draftHeading} tabIndex={-1}>Draft itinerary</h4>
    <p role="status" className="pip-trip-review-note">{draftStatus}</p>
    <ol>{review.days.map(day=><li key={day.id}><strong>Day {day.day}</strong>
     {day.items.length>0?<ul>{day.items.map(stop=><li key={stop.id}>{stop.title}</li>)}</ul>:<p>No stops yet.</p>}
    </li>)}</ol>
   </section>}
  </>}
  {error&&<p role="alert">{typeof error==='string'?error:<>{pipTripLimitMessage(error,{draft:true})} <Link to="/trip#trip-plans" target="_blank" rel="noopener">Manage trips in My Trip (new tab)</Link></>}</p>}
  <div className={'pip-quick pip-trip-choice-grid'+(step==='review'&&review?' pip-trip-review-actions':'')} role="group" aria-label="Trip planning actions">
   {step==='departure'?<button type="button" onClick={()=>{setDepartureCity('');go('destination');}}>Skip departure</button>:
    <button type="button" onClick={()=>go(({destination:'departure',start:'destination',overlap:'start',arrival:'overlap','arrival-day':'arrival',days:arrival?.time?'arrival-day':arrival?'arrival':overlaps.length?'overlap':'start',end:'days',budget:customDates?'end':'days',currency:'budget',amount:'currency',favorite:mode==='amount'?'amount':'budget',review:!arrival&&favorites(mode).length?'favorite':mode==='amount'?'amount':'budget'} as Record<string,Step>)[step])}>Back</button>}
   <button type="button" onClick={onClose}>Cancel trip planning</button>
   {step==='review'&&review&&<button className="pip-trip-save" type="button" onClick={save}>Save to My Trip</button>}
  </div>
 </section>;
}
