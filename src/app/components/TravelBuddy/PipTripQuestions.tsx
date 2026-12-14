import React,{useEffect,useRef,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {buildStarterItinerary,DeviceTripLimitError,formatTripCity,localDate,MAX_TRIP_DAYS,pipTripLimitMessage,saveItinerary,tripDate,validDate,validateEditableItinerary} from '../../../utils/pipItinerary.mjs';
import type {EditableItinerary} from '../../../utils/pipItinerary.mjs';
import {destinationCountry,destinationSavedPlaces,exactDestinationCity,tripCityFormatHint,tripCityLabel} from '../../../utils/itineraryDestination';
import {currencyDecimals,currencyForCountry} from '../../../utils/tripCurrency.mjs';
import {CURRENCIES,minorUnits} from '../../../utils/tripPlan.mjs';
import {coordinate} from '../../../utils/mapData.mjs';
import {countUsage} from '../../../utils/localUsage';
import {useTrip} from '../TripContext';
import PipFillTrip from '../PipFillTrip';
import TripPartyPicker from '../TripPartyPicker';
import {perPersonBudget} from '../../../utils/tripParty';
import {applyTripFill} from '../../../utils/pipFillTrip';
import './pip-trip-questions.css';

type Step='departure'|'destination'|'start'|'days'|'end'|'budget'|'currency'|'amount'|'favorite'|'review';
type Budget='later'|'free'|'amount';
export default function PipTripQuestions({initialCity='',initialDays,onClose,onSave}:{
 initialCity?:string;initialDays?:number;onClose:()=>void;onSave:()=>void;
}){
 const {trip}=useTrip(), navigate=useNavigate();
 const [step,setStep]=useState<Step>('departure');
 const [departureCity,setDepartureCity]=useState('');
 const [city,setCity]=useState(()=>formatTripCity(initialCity)),[start,setStart]=useState(localDate),[end,setEnd]=useState('');
 const confirmedCity=useRef(formatTripCity(initialCity));
 const [days,setDays]=useState(initialDays||0),[mode,setMode]=useState<Budget>('later');
 const [code,setCode]=useState(''),[amount,setAmount]=useState(''),[favorite,setFavorite]=useState('');
 const [error,setError]=useState<string | DeviceTripLimitError>(''),[review,setReview]=useState<EditableItinerary|null>(null);
 const questionHeading=useRef<HTMLHeadingElement>(null);
 const [travelerCount,setTravelerCount]=useState(1);
 const perPerson=review?perPersonBudget({...review,travelerCount}):null;
 const [draftStatus,setDraftStatus]=useState('');
 useEffect(()=>{questionHeading.current?.focus({preventScroll:true});questionHeading.current?.scrollIntoView({block:'nearest'});},[step]);
 const cityMatch=exactDestinationCity(city);
 const currency=code||currencyForCountry(cityMatch?.country||destinationCountry(city))||trip.currency||'USD';
 function favorites(choice:Budget){
  return destinationSavedPlaces(cityMatch,trip.saved).flatMap(p=>{
   const pin=coordinate(p.latitude,p.longitude);
   return pin&&(choice!=='free'||p.admission==='free')?[{...p,...pin}]:[];
  }).slice(0,20);
 }
 function go(next:Step){setError('');setStep(next);}
 function prepare(choice:Budget,budget:number,placeId=''){
  setDraftStatus('');
  try{
   const plan=buildStarterItinerary({destination:city,departureCity,startDate:start,days,currency,budget,budgetIntent:choice==='amount'?undefined:choice});
   const place=favorites(choice).find(p=>p.id===placeId);
   setReview(place?validateEditableItinerary({...plan,days:plan.days.map((day,i)=>i?day:{...day,items:[{
    title:place.name,time:'',category:place.kind==='food'?'Food':place.kind==='event'?'Event':'Sightseeing',
    estimate:null,place:{id:place.id,name:place.name,latitude:place.lat,longitude:place.lng}
   }]})}):plan);
   go('review');
  }catch(e){setError(e instanceof Error?e.message:'That draft could not be prepared.');}
 }
 function advance(choice:Budget,budget=0){
  if(favorites(choice).length){setFavorite('');go('favorite');}
  else prepare(choice,budget);
 }
 function save(){
  if(!review)return;
  let saved;
  try{saved=saveItinerary(window.localStorage,{...review,travelerCount},{allowConfirmedPlaces:true});}
  catch(e){setError(e instanceof DeviceTripLimitError?e:e instanceof Error?e.message:'That draft could not be saved.');return;}
  countUsage('pip_plan_saved');
  onSave();navigate('/trip/pip/'+encodeURIComponent(saved.id));
 }
 const questions:Record<Step,string>={
  departure:'Where are you leaving from?',destination:'Where would you like to go?',start:'When do you want to start?',days:'How long is your trip?',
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
  {step==='start'&&<form onSubmit={e=>{e.preventDefault();if(!validDate(start)){setError('Choose a start date.');return;}go('days');}}>
   <input type="date" aria-label="Start date" value={start} onChange={e=>setStart(e.target.value)} required/><button>Next</button>
  </form>}
  {step==='days'&&<>{initialDays&&<p className="ww-small">You asked for {initialDays} {initialDays===1?'day':'days'}. Keep it or choose a different length.</p>}
   <div className="pip-quick pip-trip-choice-grid" role="group" aria-label="Trip length choices">{[1,2,3,4,5,6,7,...(initialDays&&initialDays>7?[initialDays]:[])].map(n=><button type="button" key={n} onClick={()=>{if(!validDate(tripDate(start,n-1))){setError('Choose an earlier start date.');return;}setDays(n);go('budget');}}>{n===1?'1 day':n+' days'}</button>)}
   <button type="button" onClick={()=>go('end')}>Custom dates</button>
  </div></>}
  {step==='end'&&<form onSubmit={e=>{e.preventDefault();const n=validDate(end)?(Date.parse(end)-Date.parse(start))/86400000+1:0;
   if(!Number.isInteger(n)||n<1||n>MAX_TRIP_DAYS){setError('Choose an end date within '+MAX_TRIP_DAYS+' days of your start date.');return;}setDays(n);go('budget');}}>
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
  {step==='amount'&&<form onSubmit={e=>{e.preventDefault();const n=minorUnits(amount,currency);if(n==null||n<=0){setError('Enter an amount above zero in '+currency+'.');return;}advance('amount',n/10**currencyDecimals(currency));}}>
   <input aria-label={'Planned amount ('+currency+')'} value={amount} onChange={e=>setAmount(e.target.value)} inputMode="decimal"/><button>Next</button>
  </form>}
  {step==='favorite'&&<form onSubmit={e=>{e.preventDefault();prepare(mode,mode==='amount'?Number(amount):0,favorite);}}>
   <select aria-label="Place from Favorites" value={favorite} onChange={e=>setFavorite(e.target.value)}><option value="">Skip for now</option>{favorites(mode).map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select><button>Review trip</button>
  </form>}
  {step==='review'&&review&&<>
   <div className="pip-trip-review-info"><p>{review.destination} · {review.days.length} {review.days.length===1?'day':'days'}</p>
   <p>{review.startDate}{review.days.length>1?' to '+tripDate(review.startDate,review.days.length-1):''}</p>
   {review.departureCity&&<p>From: {review.departureCity}</p>}
   <TripPartyPicker count={travelerCount} onChange={value=>{setTravelerCount(value);setError('');}}/>
   <p>{perPerson?'Group budget':'Budget'}: {mode==='free'?'Free / no spending planned':mode==='later'?'Decide later':currency+' '+review.budget}</p>
   {perPerson&&<p className="ww-small">Estimated per person: {perPerson}</p>}</div>
   {review.days.some(day=>day.items.length>0)?<details><summary>Review proposed stops</summary><ol>{review.days.map(day=><li key={day.id}>Day {day.day}: {day.items.map(stop=>stop.title).join(', ')||'Open'}</li>)}</ol></details>:
    <p className="pip-trip-review-note">These days are open. Draft suggestions now, or save and add stops yourself.</p>}
   {cityMatch?<PipFillTrip plan={{...review,id:'new-pip-draft'}} city={cityMatch} places={destinationSavedPlaces(cityMatch,trip.saved)}
     notBefore={localDate()} explore={null} dayIndex={0}
     onApply={(snapshot,slots)=>{
      try{setReview({...review,days:applyTripFill({...review,id:'new-pip-draft'},snapshot,slots)});setDraftStatus('Stops added to the draft. Nothing is saved until you choose Save to My Trip.');return true;}
      catch(e){setError(e instanceof Error?e.message:'The draft changed. Try again.');return false;}
     }}/>:
    <p className="ww-small pip-trip-review-note">Pip needs a recognized destination city to suggest nearby stops. You can save open days and confirm a city in My Trip.</p>}
   {draftStatus&&<p role="status" className="pip-trip-review-note">{draftStatus}</p>}
  </>}
  {error&&<p role="alert">{typeof error==='string'?error:<>{pipTripLimitMessage(error,{draft:true})} <Link to="/trip#trip-plans" target="_blank" rel="noopener">Manage trips in My Trip (new tab)</Link></>}</p>}
  <div className={'pip-quick pip-trip-choice-grid'+(step==='review'&&review?' pip-trip-review-actions':'')} role="group" aria-label="Trip planning actions">
   {step==='departure'?<button type="button" onClick={()=>{setDepartureCity('');go('destination');}}>Skip departure</button>:
    <button type="button" onClick={()=>go(({destination:'departure',start:'destination',days:'start',end:'days',budget:'days',currency:'budget',amount:'currency',favorite:mode==='amount'?'amount':'budget',review:favorites(mode).length?'favorite':mode==='amount'?'amount':'budget'} as Record<string,Step>)[step])}>Back</button>}
   <button type="button" onClick={onClose}>Cancel trip planning</button>
   {step==='review'&&review&&<button className="pip-trip-save" type="button" onClick={save}>Save to My Trip</button>}
  </div>
 </section>;
}
