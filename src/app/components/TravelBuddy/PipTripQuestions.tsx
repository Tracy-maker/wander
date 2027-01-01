import {workspaceLocalStorage} from '../../../utils/deviceWorkspaceScope';
import type {EventCity} from '../../../utils/eventCities.mjs';
import {CitySearchInput,citySuggestionLabel} from '../CitySearchInput';
import OptionalTripArrival from '../OptionalTripArrival';
import type {OptionalArrivalChoice} from '../OptionalTripArrival';
import TripTransferDates from '../TripTransferDates';
import {useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {buildStarterItinerary,formatTripCity,localDate,MAX_TRIP_DAYS,tripDate,validDate,validateEditableItinerary} from '../../../utils/pipItinerary.mjs';
import type {TripArrival,TripBudgetIntent} from '../../../utils/pipItinerary.mjs';
import {destinationCountry,destinationSavedPlaces,exactDestinationCity,tripCityFormatHint,tripCityLabel} from '../../../utils/itineraryDestination';
import {validateBudgetScope,type BudgetScope} from '../../../utils/budgetScope';
import {budgetModeLabels,type BudgetAllocation,type BudgetMode} from '../../../utils/budgetAllocation';
import {currencyDecimals,currencyForCountry} from '../../../utils/tripCurrency.mjs';
import {minorUnits} from '../../../utils/tripPlan.mjs';
import {coordinate} from '../../../utils/mapData.mjs';
import {useTrip} from '../TripContext';
import TripPartyPicker from '../TripPartyPicker';
import BudgetCurrencyChoice from '../BudgetCurrencyChoice';
import BudgetCurrencyProjection from '../BudgetCurrencyProjection';
import {selectedBudgetCurrency,supportedBudgetCurrency} from '../../../utils/budgetCurrencyChoice';
import {foodPreferences,sightPreferences} from '../../../utils/pipFillTrip';
import type {TripPreferences} from '../../../utils/pipFillTrip';
import {mayTransferFromSavedTrip,sharedTripStart,validArrivalTime} from '../../../utils/tripArrival';
import {keepPipDraft,pipDraftUrl,readPipDraft} from '../../../utils/pipDraftReview';
import {carryPipDraftDates} from '../../../utils/pipDraftEdits';
import './pip-trip-questions.css';

type Step='departure'|'destination'|'start'|'overlap'|'transfer-dates'|'arrival'|'arrival-day'|'days'|'end'|'budget'|'currency'|'amount'|'favorite'|'confirmed';
type Budget='later'|'free'|'amount';
export default function PipTripQuestions({initialCity='',initialDestinationCity,initialDays,initialNights,initialStart,confirmedChat=false,fromCityChat=false,replaceDraftId,initialDepartureCity='',initialDepartureLocation,initialTravelerCount=1,initialPreferences,initialBudget,initialBudgetMode,initialBudgetScope,initialBudgetAllocation,initialBudgetIntent,initialCurrency,initialArrival,initialTravelNotes,onClose,onSave}:{
 initialCity?:string;initialDestinationCity?:EventCity;initialDays?:number;initialNights?:number;confirmedChat?:boolean;initialStart?:string;fromCityChat?:boolean;replaceDraftId?:string;initialDepartureCity?:string;initialDepartureLocation?:EventCity;initialTravelerCount?:number;initialPreferences?:TripPreferences;initialBudget?:{amount:number;currency:string};initialBudgetIntent?:TripBudgetIntent;initialCurrency?:string;initialArrival?:TripArrival;initialBudgetMode?:BudgetMode;initialBudgetScope?:BudgetScope;initialBudgetAllocation?:BudgetAllocation;initialTravelNotes?:{accommodation:string;transport:string};onClose:()=>void;onSave:(draftId:string)=>void;
}){
 const localStorage=workspaceLocalStorage();
 const {trip}=useTrip(), navigate=useNavigate();
 const preselectedDestination=fromCityChat?tripCityLabel(initialCity,initialDestinationCity?.country):'';
 const [step,setStep]=useState<Step>(()=>(replaceDraftId||confirmedChat)&&tripCityLabel(initialDepartureCity)?preselectedDestination?'start':'destination':'departure');
 const [optionalArrival,setOptionalArrival]=useState<OptionalArrivalChoice>(initialArrival?{mode:initialArrival.planThatDay?'after':'open',time:initialArrival.time??''}:{mode:'',time:''});
 const [departureCity,setDepartureCity]=useState(initialDepartureCity);
 const [departureLocation,setDepartureLocation]=useState<EventCity|null>(initialDepartureLocation??null);
 const [city,setCity]=useState(()=>formatTripCity(initialCity)),[start,setStart]=useState(()=>validDate(initialStart)?initialStart:localDate()),[end,setEnd]=useState('');
 const originalDraft=useRef(replaceDraftId?readPipDraft(replaceDraftId,localStorage):null);
 const confirmedCity=useRef(preselectedDestination||formatTripCity(initialCity));
 const [days,setDays]=useState(initialDays||0),[mode,setMode]=useState<Budget>(initialBudget?'amount':initialBudgetIntent==='free'?'free':'later');
 const [customDates,setCustomDates]=useState(false);
 const [editConfirmed,setEditConfirmed]=useState(false);
 const [code,setCode]=useState(initialBudget?.currency??''),[amount,setAmount]=useState(initialBudget?String(initialBudget.amount):''),[favorite,setFavorite]=useState('');
 const [allocation,setAllocation]=useState<BudgetAllocation|undefined>(initialBudgetAllocation??(initialBudgetMode?{mode:initialBudgetMode}:undefined));
 const [error,setError]=useState(''),[currencyNotice,setCurrencyNotice]=useState('');
 const questionHeading=useRef<HTMLHeadingElement>(null);
 const handingOff=useRef(false);
 const [arrival,setArrival]=useState<TripArrival|undefined>();
 const [arrivalTime,setArrivalTime]=useState('');
 const [shared,setShared]=useState<ReturnType<typeof sharedTripStart>>({cities:[],currencies:[],lastDeparture:''});
 const [transferFloor,setTransferFloor]=useState('');
 const [departureDate,setDepartureDate]=useState('');
 const [dateCorrected,setDateCorrected]=useState(false);
 const overlaps=shared.cities;
 const [preferences,setPreferences]=useState<TripPreferences>(initialPreferences??{food:'',sight:''});
 const [travelerCount,setTravelerCount]=useState(initialTravelerCount);
 useEffect(()=>{questionHeading.current?.focus({preventScroll:true});questionHeading.current?.scrollIntoView({block:'nearest'});},[step]);
 const [pickedCity,setPickedCity]=useState<EventCity|null>(initialDestinationCity??null);
 const cityMatch=pickedCity||exactDestinationCity(city);
 const defaultCurrency=currencyForCountry(cityMatch?.country||destinationCountry(city))||trip.currency||'USD';
 const currency=selectedBudgetCurrency(code,departureCity);
 function favorites(choice:Budget){
  return destinationSavedPlaces(cityMatch,trip.saved).filter(p=>p.kind==='food'?preferences.food!=='skip':p.kind==='attraction'&&preferences.sight!=='skip').flatMap(p=>{
   const pin=coordinate(p.latitude,p.longitude);
   return pin&&(choice!=='free'||p.kind==='food'||p.admission==='free')?[{...p,...pin}]:[];
  }).slice(0,20);
 }
 function nextAfterDate():Step{return confirmedChat&&!editConfirmed&&initialDays&&validDate(tripDate(start,initialDays-1))?(initialBudget?'confirmed':'budget'):'days';}
 function go(next:Step){setError('');setStep(next);}
 function prepare(choice:Budget,budget:number,placeId=''){
  const planningCurrency=choice==='amount'?currency:replaceDraftId&&initialCurrency?initialCurrency:defaultCurrency;
  if(choice==='amount'&&!supportedBudgetCurrency(planningCurrency)){go('currency');setError('Choose the currency of your planned budget.');return;}
  if(handingOff.current)return;
  handingOff.current=true;
  try{
   const origin=tripCityLabel(departureCity);
   if(!origin)throw Error('Departure city: '+tripCityFormatHint);
   const plan=buildStarterItinerary({destination:city,destinationCity:cityMatch??undefined,departureCity:origin,departureLocation:departureLocation??exactDestinationCity(origin)??undefined,startDate:start,days,currency:planningCurrency,budget,travelerCount,budgetIntent:choice==='amount'?(budget===0?'zero':undefined):choice,...(choice==='amount'&&allocation?{budgetAllocation:allocation}:{})});
   const usableArrival=arrival?.date===start?arrival:undefined;
   const budgetScope=planningCurrency===(initialBudget?.currency??initialCurrency)?validateBudgetScope(initialBudgetScope,planningCurrency,travelerCount):undefined;
   const withArrival={...plan,...(budgetScope?{budgetScope}:{}),...(initialTravelNotes??{}),...(usableArrival?{arrival:usableArrival}:{})};
   const place=usableArrival?undefined:favorites(choice).find(p=>p.id===placeId);
   const review=place?validateEditableItinerary({...withArrival,days:plan.days.map((day,i)=>i?day:{...day,items:[{
    title:place.name,time:'',category:place.kind==='food'?'Food':place.kind==='event'?'Event':'Sightseeing',
    estimate:null,place:{id:place.id,name:place.name,latitude:place.lat,longitude:place.lng}
   }]})}):withArrival;
   const existing=replaceDraftId?readPipDraft(replaceDraftId,localStorage):null;
   if(replaceDraftId&&(!existing||JSON.stringify(existing.plan)!==JSON.stringify(originalDraft.current?.plan)))throw Error('That draft changed. Close this form and review the latest draft before changing its dates.');
   const previous=existing?.plan;
   const updated=previous?carryPipDraftDates(previous,review):{plan:review,omitted:0,clearedEstimates:0};
   // Keep the old reviewed activities available if new dates or arrival
   // constraints exclude any of them. Never silently delete a reviewed plan.
   if((updated.omitted||updated.clearedEstimates)&&existing){
    const backup=keepPipDraft(existing.plan,existing.kind,existing.preferences,undefined,true,localStorage,existing.confirmedOrigin,existing.timingReview);
    if(existing.persistent&&!backup.persistent)throw Error('Could not retain the previous draft on this device. Dates and budget have not changed; free storage and try again.');
   }
   const kept=keepPipDraft(updated.plan,'guided',preferences,replaceDraftId,true,localStorage);
   onSave(kept.id);
   if(!replaceDraftId)navigate(pipDraftUrl(kept.id),{state:{autoGenerateGuided:true}});
  }catch(e){handingOff.current=false;setError(e instanceof Error?e.message:'That draft could not be prepared.');}
 }
 function advance(choice:Budget,budget=0){
  if(!arrival&&favorites(choice).length){setFavorite('');go('favorite');}
  else prepare(choice,budget);
 }
 const questions:Record<Step,string>={
  departure:'Where are you leaving from?',destination:'Where would you like to go?',start:'When do you want to start?',days:'How long is your trip?',
  overlap:mayTransferFromSavedTrip(localStorage,city,start)?'Are you travelling between these cities that day?':'These trip dates overlap','transfer-dates':'Confirm your travel dates',arrival:'About what time will you arrive?', 'arrival-day':'Would you like plans on arrival day?',
  end:'When does your trip end?',confirmed:'Review your confirmed details',budget:'What’s your budget?',currency:'Which currency should we use?',
  amount:'How much would you like to budget?',favorite:'Add a place from Favorites?'
 };
 return <section className="ww-panel pip-trip-questions" aria-label="Plan a trip with Pip">
  <h3 ref={questionHeading} tabIndex={-1}>{questions[step]}</h3>
  {step==='departure'&&<>
   {preselectedDestination&&<p>Destination: {confirmedCity.current}</p>}
   <form onSubmit={e=>{e.preventDefault();if(!departureCity.trim())return;const full=tripCityLabel(departureCity);if(!full){setError(tripCityFormatHint);return;}setDepartureCity(full);if(preselectedDestination)setCity(confirmedCity.current);go(preselectedDestination?'start':'destination');}}>
    <CitySearchInput onCityPick={item=>{setDepartureLocation(item);setDepartureCity(citySuggestionLabel(item));}} aria-label="Departure city" maxLength={100} value={departureCity} placeholder="e.g. Melbourne, Australia" onChange={e=>{setDepartureLocation(null);setDepartureCity(e.target.value);}}/><button disabled={!departureCity.trim()}>Next</button>
   </form>
  </>}
  {step==='destination'&&<form onSubmit={e=>{e.preventDefault();if(!city.trim()){setError('Enter a town or city.');return;}
   const destination=tripCityLabel(city);
   if(!destination){setError(tripCityFormatHint);return;}
   if(confirmedCity.current!==destination)setFavorite('');
   confirmedCity.current=destination;setCity(destination);go('start');}}>
   <CitySearchInput onCityPick={item=>{setPickedCity(item);setCity(citySuggestionLabel(item));}} aria-label="Destination" maxLength={100} value={city} placeholder="e.g. Melbourne, Australia" onChange={e=>{setPickedCity(null);setCity(e.target.value);}}/><button>Next</button>
  </form>}
  {step==='start'&&<>
   {confirmedChat&&preselectedDestination&&<p>Destination: {confirmedCity.current}{departureCity?' · From: '+departureCity:''}</p>}
   {replaceDraftId&&<p className="ww-small">Your current draft stays as it is until you finish reviewing the new dates.</p>}
   <fieldset className="pip-city-preferences"><legend>{cityMatch?'Plan with Pip in '+cityMatch.name.split(',')[0]:'Plan with Pip'}</legend>
    <div className="pip-city-preference-grid">
     <label>What would you like to eat?<select value={preferences.food} onChange={event=>setPreferences(p=>({...p,food:event.target.value as TripPreferences['food']}))}>
      {Object.entries(foodPreferences).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label>What would you like to see?<select value={preferences.sight} onChange={event=>setPreferences(p=>({...p,sight:event.target.value as TripPreferences['sight'],sightInterests:undefined}))}>
      {Object.entries(sightPreferences).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    </div>
   <label>Visit experience <select value={preferences.visitExperience??''} onChange={event=>setPreferences(p=>({...p,visitExperience:event.target.value==='first'?'first':event.target.value==='returning'?'returning':undefined}))}><option value="">No preference</option><option value="first">First visit · highlights</option><option value="returning">Returning · explore more</option></select></label>
    <TripPartyPicker count={travelerCount} onChange={setTravelerCount} label="How many travelers?"/>
    {preferences.sightInterests&&<p className="ww-small">Interests: {preferences.sightInterests.map(i=>sightPreferences[i]).join(' · ')}</p>}
    {preferences.accessibility&&<p className="ww-small">Step-free access requested. Verify accessibility with the venue and transport operator before travel.</p>}
    <small className="ww-small">Pick what sounds good, or leave the suggestions open.</small>
   </fieldset>
   <form onSubmit={e=>{e.preventDefault();if(!validDate(start)){setError('Choose a start date.');return;}
    if(preferences.food==='skip'&&preferences.sight==='skip'){setError('Pick food or sights, or leave a choice as Anything.');return;}
    const match=sharedTripStart(localStorage,city,start);
    if(!match.cities.length&&optionalArrival.mode==='after'&&!validArrivalTime(optionalArrival.time)){setError('Enter your local arrival time or leave the first day open.');return;}
    setShared(match);setTransferFloor(match.lastDeparture);
    setArrival(!match.cities.length&&optionalArrival.mode?{date:start,planThatDay:optionalArrival.mode==='after',...(optionalArrival.mode==='after'?{time:optionalArrival.time}:{}),...(initialArrival?.date===start&&initialArrival.departureDate?{departureDate:initialArrival.departureDate}:{})}:undefined);
    setArrivalTime('');setDepartureDate('');setDateCorrected(false);
    go(match.cities.length?(mayTransferFromSavedTrip(localStorage,city,start)?'overlap':'transfer-dates'):nextAfterDate());}}>
   <label>Start date <input type="date" aria-label="Start date" value={start} onChange={e=>setStart(e.target.value)} required/></label><button>Next</button>
   {!sharedTripStart(localStorage,city,start).cities.length&&<OptionalTripArrival choice={optionalArrival} onChange={setOptionalArrival}/>}

  </form></>}
  {step==='overlap'&&<>
   <p>{start} is already part of a saved trip in {overlaps.join(', ')}. That trip won’t change.</p>
   {shared.currencies.length>1&&<p className="ww-small">Currencies for this date: {shared.currencies.join(', ')}. Record each expense in the currency you paid.</p>}
   <div className="pip-quick pip-trip-choice-grid">
    <button type="button" onClick={()=>{setDepartureDate(start);go('arrival');}}>Yes, it’s a travel day</button>
    <button type="button" onClick={()=>go('transfer-dates')}>Arrive another day</button>
    <button type="button" onClick={()=>{setArrival(undefined);go(nextAfterDate());}}>No, plan separately</button>
   </div>
  </>}
  {step==='transfer-dates'&&<TripTransferDates key={city+':'+transferFloor} lastDate={transferFloor} initialDeparture={departureDate} initialArrival={dateCorrected?start:undefined}
   onChoose={dates=>{setDepartureDate(dates.departure);setStart(dates.arrival);setEnd('');setDateCorrected(true);setArrivalTime('');setShared(sharedTripStart(localStorage,city,dates.arrival));go('arrival');}}/>}
  {step==='arrival'&&<>
   <p>Arriving {start}. Use local time in {city.split(',')[0]}.</p>
   <form onSubmit={e=>{e.preventDefault();if(!validArrivalTime(arrivalTime)){setError('Enter a local arrival time.');return;}go('arrival-day');}}>
    <input type="time" aria-label="Arrival time" value={arrivalTime} onChange={e=>setArrivalTime(e.target.value)} required/><button>Next</button>
   </form>
   <button type="button" onClick={()=>{setArrival({date:start,...(departureDate?{departureDate}:{}),planThatDay:false});go(nextAfterDate());}}>Not sure · leave that day open</button>
  </>}
  {step==='arrival-day'&&<div className="pip-quick pip-trip-choice-grid">
   <button type="button" onClick={()=>{setArrival({date:start,...(departureDate?{departureDate}:{}),time:arrivalTime,planThatDay:true});go(nextAfterDate());}}>Plan after I arrive</button>
   <button type="button" onClick={()=>{setArrival({date:start,...(departureDate?{departureDate}:{}),time:arrivalTime,planThatDay:false});go(nextAfterDate());}}>Leave arrival day open</button>
  </div>}
  {step==='confirmed'&&initialBudget&&<>
   <p>{city} · {start} to {tripDate(start,days-1)} · {days} days{initialNights?' ('+initialNights+' nights requested)':''} · {travelerCount} {travelerCount===1?'traveler':'travelers'}</p>
   <p>{initialBudget.currency} {initialBudget.amount}{allocation?' · '+budgetModeLabels[allocation.mode]:''}</p>
   <button type="button" onClick={()=>{setMode('amount');advance('amount',Number(amount));}}>Continue with these details</button>
   <button type="button" onClick={()=>{setEditConfirmed(true);go('days');}}>Change trip length or budget</button>
  </>}
  {step==='days'&&<>{initialDays&&<p className="ww-small">You asked for {initialDays} {initialDays===1?'day':'days'}. Keep it or choose a different length.</p>}
   <div className="pip-quick pip-trip-choice-grid" role="group" aria-label="Trip length choices">{[1,2,3,4,5,6,7,...(initialDays&&initialDays>7?[initialDays]:[])].map(n=><button type="button" key={n} onClick={()=>{if(!validDate(tripDate(start,n-1))){setError('Choose an earlier start date.');return;}setDays(n);setCustomDates(false);go('budget');}}>{n===1?'1 day':n+' days'}</button>)}
   <button type="button" onClick={()=>go('end')}>Custom dates</button>
  </div></>}
  {step==='end'&&<form onSubmit={e=>{e.preventDefault();const n=validDate(end)?(Date.parse(end)-Date.parse(start))/86400000+1:0;
   if(!Number.isInteger(n)||n<1||n>MAX_TRIP_DAYS){setError('Choose an end date within '+MAX_TRIP_DAYS+' days of your start date.');return;}setDays(n);setCustomDates(true);go('budget');}}>
   <input type="date" aria-label="End date" min={start} value={end} onChange={e=>setEnd(e.target.value)} required/><button>Next</button>
  </form>}
  {step==='budget'&&<div className="pip-quick pip-trip-choice-grid" role="group" aria-label="Budget choices">
   {replaceDraftId&&<button type="button" onClick={()=>{const choice:Budget=initialBudget?'amount':initialBudgetIntent==='free'?'free':'later';setMode(choice);advance(choice,initialBudget?.amount??0);}}>Keep current budget</button>}
   {initialBudget&&<p className="ww-small">You asked for {initialBudget.currency} {initialBudget.amount}. Keep that amount or choose another option.</p>}
   <button type="button" onClick={()=>{setMode('free');advance('free');}}>Free activities only</button>
   <button type="button" onClick={()=>{setMode('later');advance('later');}}>Decide later</button>
   <button type="button" onClick={()=>{setMode('amount');go('currency');}}>I have a budget</button>
  </div>}
  {step==='currency'&&<form onSubmit={e=>{e.preventDefault();if(!currency){setError('Choose the currency of your planned budget.');return;}setCode(currency);go('amount');}}>
   <BudgetCurrencyChoice value={currency} departure={departureCity} onChoose={value=>{if(value!==currency&&amount){setAmount('');setCurrencyNotice('Currency changed. Enter the planned amount in '+value+'.');}else setCurrencyNotice('');setCode(value);setError('');}}/>{currencyNotice&&<p role="status" className="ww-small">{currencyNotice}</p>}<button disabled={!currency}>Next</button>
  </form>}
  {step==='amount'&&<form onSubmit={e=>{e.preventDefault();const decimals=currencyDecimals(currency),n=minorUnits(amount,currency);if(n==null||n<0){setError(decimals===0?'Enter a whole number at least zero in '+currency+'.':'Enter an amount at least zero in '+currency+' with up to '+decimals+' decimal places.');return;}advance('amount',n/10**decimals);}}>
   <label>Planned amount ({currency})<input aria-label={'Planned amount ('+currency+')'} value={amount} onChange={e=>{setAmount(e.target.value);setCurrencyNotice('');}} inputMode="decimal"/></label>
   <label>Budget style (optional)<select value={allocation?.mode??''} onChange={event=>{const next=event.target.value as BudgetMode|'';setAllocation(next?next===allocation?.mode?allocation:{mode:next}:undefined);}}>
    <option value="">No preference</option>{(['money-saver','balanced','comfort',...(initialBudgetAllocation?.mode==='custom'?['custom']:[])] as BudgetMode[]).map(value=><option key={value} value={value}>{budgetModeLabels[value]}</option>)}
   </select></label>
   {currencyNotice&&<p role="status" className="ww-small">{currencyNotice}</p>}{currency&&<BudgetCurrencyProjection amount={Number(amount)} currency={currency} destination={city} country={cityMatch?.country}/>}<button>Next</button>
  </form>}
  {step==='favorite'&&<form onSubmit={e=>{e.preventDefault();prepare(mode,mode==='amount'?Number(amount):0,favorite);}}>
   <select aria-label="Place from Favorites" value={favorite} onChange={e=>setFavorite(e.target.value)}><option value="">Skip for now</option>{favorites(mode).map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select><button>Review trip</button>
  </form>}
  {error&&<p role="alert">{error}</p>}
  <div className="pip-quick pip-trip-choice-grid" role="group" aria-label="Trip planning actions">
   {step!=='departure'&&
    <button type="button" onClick={()=>go(({destination:'departure',start:preselectedDestination?'departure':'destination',confirmed:'start',overlap:'start',arrival:dateCorrected?'transfer-dates':'overlap','transfer-dates':'start','arrival-day':'arrival',days:!overlaps.length&&!dateCorrected?'start':arrival?.time?'arrival-day':arrival?'arrival':'overlap',end:'days',budget:customDates?'end':'days',currency:'budget',amount:'currency',favorite:mode==='amount'?'amount':'budget'} as Record<string,Step>)[step])}>Back</button>}
   <button type="button" onClick={onClose}>Cancel trip planning</button>
  </div>
 </section>;
}
