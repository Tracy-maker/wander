import {countUsage} from '../../utils/localUsage';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {buildStarterItinerary,formatTripCity,localDate,MAX_TRIP_DAYS,saveItinerary,tripDate,validDate,validateEditableItinerary,MAX_DAY_STOPS} from '../../utils/pipItinerary.mjs';
import {destinationCountry,destinationSavedPlaces,exactDestinationCity} from '../../utils/itineraryDestination';
import {currencyDecimals,currencyForCountry} from '../../utils/tripCurrency.mjs';

import {CURRENCIES,amountError} from '../../utils/tripPlan.mjs';
import {coordinate} from '../../utils/mapData.mjs';
import {distanceKm} from '../../utils/discovery.mjs';
import {groupFavoriteCities} from '../../utils/favoriteCities.mjs';
import {favoriteTripEntry} from '../../utils/favoriteTripEntry';
import {useTrip} from './TripContext';
import type {EditableItinerary} from '../../utils/pipItinerary.mjs';

type BudgetChoice='later'|'free'|'amount';
type Review={plan:EditableItinerary;budgetChoice:BudgetChoice};

export default function StarterTrip({currency}: {currency: string}){
 const navigate=useNavigate(),location=useLocation(),starter=useRef<HTMLElement>(null),title=useRef<HTMLHeadingElement>(null);
 const isOpen=location.hash==='#trip-starter';
 useEffect(()=>{
  if(location.hash!=='#trip-starter'||!starter.current)return;
  title.current?.focus({preventScroll:true});
  starter.current.scrollIntoView({block:'start'});
 },[location.hash,location.key]);
 const favoriteGroup=typeof location.state?.favoriteCityGroup==='string'?location.state.favoriteCityGroup:'';
 const origin=favoriteGroup?'/trip#trip-favorites':typeof location.state?.fromPlan==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(location.state.fromPlan)?'/trip/pip/'+encodeURIComponent(location.state.fromPlan):'/trip#trip-plans';
 const {trip}=useTrip();
 const [departureCity,setDepartureCity]=useState('');
 const [destination,setDestination]=useState(''),[error,setError]=useState(''),[days,setDays]=useState('2');
 const [startDate,setStartDate]=useState(localDate),[endDate,setEndDate]=useState(''),[custom,setCustom]=useState(false);
 const [budgetChoice,setBudgetChoice]=useState<BudgetChoice>('later'),[chosenCode,setChosenCode]=useState('');
 const [chosenDays,setChosenDays]=useState<Record<string,string>>({});
 const [review,setReview]=useState<Review|null>(null);
 const reviewTitle=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(review)reviewTitle.current?.focus();},[review]);
 const favoritesEntry=useMemo(()=>favoriteGroup?favoriteTripEntry(groupFavoriteCities(trip.saved).find(group=>group.key===favoriteGroup)):null,[favoriteGroup,trip.saved]);
 const opened=useRef<{key:string;favorites:boolean}|null>(null);
 useLayoutEffect(()=>{
  if(!isOpen||opened.current?.key===location.key)return;
  const wasFavorites=opened.current?.favorites;
  opened.current={key:location.key,favorites:Boolean(favoriteGroup)};
  if(!favoriteGroup&&!wasFavorites)return;
  setDestination(favoritesEntry?.destination||'');setReview(null);setChosenDays({});setChosenCode('');setError('');
 },[isOpen,location.key,favoriteGroup,favoritesEntry]);
 const scopedFavorites=favoritesEntry&&formatTripCity(destination).toLowerCase()===favoritesEntry.destination.toLowerCase();
 const city=exactDestinationCity(destination);
 const code=chosenCode||currencyForCountry(city?.country||destinationCountry(destination))||currency||'USD';
 const places=(scopedFavorites?favoritesEntry.places:destinationSavedPlaces(city,trip.saved).flatMap(place=>{
  const point=coordinate(place.latitude,place.longitude);
  return point?[{...place,...point}]:[];
 })).slice(0,48);
 const pickedDays=custom?(validDate(startDate)&&validDate(endDate)&&endDate>=startDate?(Date.parse(endDate)-Date.parse(startDate))/86400000+1:0):Number(days);
 const dayOptions=Array.from({length:Math.max(0,Math.min(MAX_TRIP_DAYS,Math.floor(pickedDays)||0))},(_,i)=>i+1);
 function chooseDays(n:number){
  setCustom(false);setDays(String(n));setChosenDays(old=>Object.fromEntries(Object.entries(old).filter(([,d])=>Number(d)<=n)));setReview(null);setError('');
 }
 function chooseCustom(){
  if(!custom){
   setEndDate(validDate(startDate)?tripDate(startDate,Math.max(0,Math.min(MAX_TRIP_DAYS,Math.floor(Number(days))||1)-1)):'');
   setCustom(true);setReview(null);setError('');
  }
 }
 function create(event: FormEvent<HTMLFormElement>){
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  try{
   let budget=0;
   if(budgetChoice==='amount'){
    const amount=String(fields.get('planned-budget')??'').trim();
    if(amountError(amount,code)||!Number.isFinite(Number(amount))||Number(amount)<=0)throw Error('Enter a positive budget, or choose Free or Decide later.');
    budget=Number(amount);
   }
   if(custom&&!pickedDays)throw Error('Choose an end date on or after the start date.');
   const blank=buildStarterItinerary({
    destination:fields.get('destination'),departureCity:fields.get('departure-city'),startDate:fields.get('start-date'),
    days:pickedDays,currency:code,budget
   });
   const selected=places.filter(place=>chosenDays[place.id]);
   if(Object.keys(chosenDays).some(id=>chosenDays[id]&&!selected.some(place=>place.id===id)))throw Error('A selected favorite changed. Choose your stops again.');
   if(selected.some(place=>!dayOptions.includes(Number(chosenDays[place.id]))))throw Error('A selected place has a day outside these dates. Choose a new day for it.');
   if(blank.days.some(day=>selected.filter(place=>Number(chosenDays[place.id])===day.day).length>MAX_DAY_STOPS))throw Error('Choose no more than '+MAX_DAY_STOPS+' places for each day.');
   const plan=validateEditableItinerary({...blank,days:blank.days.map(day=>({...day,items:places
    .filter(place=>Number(chosenDays[place.id])===day.day).map(place=>({
     title:place.name,time:'',category:place.kind==='food'?'Food':place.kind==='event'?'Event':'Sightseeing',estimate:null,
     place:{id:place.id,name:place.name,latitude:place.lat,longitude:place.lng}
    }))}))});
   setError('');
   setReview({plan,budgetChoice});
  }catch(e){setError((e as {message?: string}).message||'This plan could not be prepared. Try again.');}
 }
 function suggestCloserOrder(){
  if(!review)return;
  const days=review.plan.days.map(day=>{
   if(day.items.length<3||day.items.some(stop=>!stop.place))return day;
   const pending=[...day.items],items=[pending.shift()!];
   while(pending.length){
    const last=items[items.length-1].place!;
    const start={lat:last.latitude,lng:last.longitude};
    const km=(stop:typeof last)=>distanceKm(start,{lat:stop.latitude,lng:stop.longitude});
    let nearest=0;
    for(let i=1;i<pending.length;i++)if(km(pending[i].place!)<km(pending[nearest].place!))nearest=i;
    items.push(pending.splice(nearest,1)[0]);
   }
   return {...day,items};
  });
  setReview({...review,plan:{...review.plan,days}});
 }
 function savePlan(plan:EditableItinerary){
  try{
   const saved=saveItinerary(window.localStorage,plan,{allowConfirmedPlaces:true});
   countUsage('manual_plan_created');
   setReview(null);setDepartureCity('');setDestination('');setChosenDays({});setChosenCode('');setBudgetChoice('later');setDays('2');setCustom(false);setStartDate(localDate());setEndDate('');
   navigate('/trip/pip/'+encodeURIComponent(saved.id),{state:{justSavedTrip:saved.id}});
  }catch(e){setError((e as {message?: string}).message||'This plan could not be saved. Try again.');}
 }
 return <section ref={starter} id="trip-starter" aria-labelledby="trip-starter-title" hidden={!isOpen} className="ww-panel ww-trip-panel">
  <h3 id="trip-starter-title" ref={title} tabIndex={-1}>Trip details</h3>
  <p>{scopedFavorites?'Choose which saved places to include and pick a day for each. Nothing is added until you review and save.':'Pick a destination and dates, then review a plan in My Trip. No chat needed.'}</p>
  {scopedFavorites&&<p className="ww-small">For saved events, open the itinerary after saving and add the event to a date it’s listed for.</p>}
  <form className="ww-trip-form" aria-label="Create a starter itinerary" onSubmit={create} onChange={()=>{if(error)setError('');if(review)setReview(null);}}>
   <label>Departure city (optional) <input name="departure-city" value={departureCity} onChange={event=>setDepartureCity(event.target.value)} onBlur={()=>setDepartureCity(formatTripCity(departureCity))} maxLength={100} placeholder="e.g. Melbourne"/></label>
   <label>Destination <input name="destination" value={destination} onBlur={()=>setDestination(formatTripCity(destination))} onChange={event=>{setDestination(event.target.value);setChosenDays({});setChosenCode('');}} required maxLength={100} placeholder="e.g. Tokyo"/></label>
   <label>Start date <input name="start-date" type="date" required value={startDate} onChange={event=>{const value=event.target.value;setStartDate(value);if(custom&&endDate<value)setEndDate('');}}/></label>
   <div className="ww-trip-actions" aria-label="Quick duration choices">
    {[1,2,3,4,5,6,7].map(n=><button key={n} type="button" className="ww-secondary" aria-pressed={!custom&&days===String(n)} onClick={()=>chooseDays(n)}>{n===1?'1 day':n+' days'}</button>)}
    <button type="button" className="ww-secondary" aria-pressed={custom} onClick={chooseCustom}>Custom dates</button>
   </div>
   {custom?<><label>End date <input name="end-date" type="date" required value={endDate} min={validDate(startDate)?startDate:undefined}
    max={validDate(startDate)&&validDate(tripDate(startDate,MAX_TRIP_DAYS-1))?tripDate(startDate,MAX_TRIP_DAYS-1):undefined}
    onChange={event=>setEndDate(event.target.value)}/></label>
    <p className="ww-small">{pickedDays>0&&pickedDays<=MAX_TRIP_DAYS?pickedDays+(pickedDays===1?' day':' days')+' · ':''}Up to {MAX_TRIP_DAYS} days, including the start and end dates.</p></>:
   <label>Days <input name="duration" type="number" min={1} max={MAX_TRIP_DAYS} step={1} value={days} onChange={event=>{const value=event.target.value;setDays(value);setChosenDays(old=>Object.fromEntries(Object.entries(old).filter(([,d])=>Number(d)<=Number(value))));}} required/></label>}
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
   <div className="ww-trip-actions"><button type="submit">Review trip</button><Link className="ww-secondary" to={origin}>Cancel</Link></div>
  </form>
  {review&&<section className="ww-panel ww-trip-panel" aria-labelledby="starter-review">
   <h3 id="starter-review" tabIndex={-1} ref={reviewTitle}>Review your trip</h3>
   <p>{review.plan.destination} · {review.plan.days.length} {review.plan.days.length===1?'day':'days'}</p>
   {review.plan.departureCity&&<p>From: {review.plan.departureCity}</p>}
   <p>Budget: {review.budgetChoice==='free'?'Free / no spending planned':review.budgetChoice==='later'?'Decide later':review.plan.currency+' '+review.plan.budget}</p>
   <p>{review.plan.startDate}{review.plan.days.length>1?' to '+tripDate(review.plan.startDate,review.plan.days.length-1):''}</p>
   <ol>{review.plan.days.filter((day,i)=>i<7||day.items.length>0).map(day=><li key={day.id}>Day {day.day} · {tripDate(review.plan.startDate,day.day-1)}: {day.items.length?day.items.map(stop=>stop.title).join(', '):'Open day'}</li>)}</ol>
   {review.plan.days.slice(7).some(day=>!day.items.length)&&<p className="ww-small">Other dates are kept as open days. See all dates in the trip calendar after saving.</p>}
   {scopedFavorites&&review.plan.days.some(day=>day.items.length>=3)&&<div>
    <button type="button" className="ww-secondary" onClick={suggestCloserOrder}>Suggest a closer stop order</button>
    <p className="ww-small">Uses only the favorites you chose and keeps their days. Order is based on straight-line distance, not travel time or opening hours.</p>
   </div>}
   <button type="button" onClick={()=>savePlan(review.plan)}>Save to My Trip</button>
  </section>}
 </section>;
}
