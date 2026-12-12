import React,{lazy,Suspense,useEffect,useRef,useState} from 'react';
import './trip-overview.css';
import {FiInfo,FiMapPin,FiTrash2,FiCalendar} from 'react-icons/fi';
import {Link,useLocation} from 'react-router-dom';
import {useTrip} from '../components/TripContext';
import {itineraryKey,itinerariesChanged,readItineraries} from '../../utils/pipItinerary.mjs';
import StarterTrip from '../components/StarterTrip';
import SpendingCalendar from '../components/SpendingCalendar';
import {CURRENCIES,CATEGORIES,localDay,validDay,removeSaved,minorUnits,money,totalSpent,amountText,budgetFor,changeTripCurrency,setCurrencyBudget,amountError} from '../../utils/tripPlan.mjs';
import {EXPENSE_TYPES,expenseTypeName} from '../../utils/tripCurrency.mjs';
import type {FormEvent} from 'react';
import type {ExpenseCategory, SavedPlace} from '../../utils/tripPlan.mjs';
const TripSync=lazy(()=>import('../components/TripSync'));
const tripSyncEnabled=process.env.REACT_APP_TRIP_SYNC_ENABLED==='true';
const favoriteDirections=(p: SavedPlace)=>'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)?p.latitude+','+p.longitude:[p.name,p.address].filter(Boolean).join(' '));
const labels={food:'Food',attraction:'Attraction',event:'Event'};
export default function TripPlanner(){
 const {trip,setTrip,storageError}=useTrip(),[day,setDay]=useState(localDay),[filter,setFilter]=useState('all'),[drafts,setDrafts]=useState<Record<string,string>>({}),[detail,setDetail]=useState(''),[amount,setAmount]=useState(''),[category,setCategory]=useState<ExpenseCategory>('Food'),[message,setMessage]=useState(''),[currencyReady,setCurrencyReady]=useState(Boolean(trip.currencyManual)),[locationNote,setLocationNote]=useState(trip.currencyManual?'Currency selected manually.':'Finding your local currency…'),[refresh,setRefresh]=useState(0);
 const route=useLocation(),syncSection=useRef<HTMLDivElement>(null);
 const signInRequest=tripSyncEnabled&&route.hash==='#trip-sync'?route.key:'';
 useEffect(()=>{
  if(!signInRequest||!syncSection.current)return;
  const section=syncSection.current;
  section.scrollIntoView({block:'start'});
  section.focus({preventScroll:true});
 },[signInRequest]);
 const [itineraries,setItineraries]=useState(()=>readItineraries());
 useEffect(()=>{
  const refreshPlans=(e: Event)=>{if((e as StorageEvent).type!=='storage'||(e as StorageEvent).key===null||(e as StorageEvent).key===itineraryKey)setItineraries(readItineraries());};
  window.addEventListener(itinerariesChanged,refreshPlans);window.addEventListener('storage',refreshPlans);
  return()=>{window.removeEventListener(itinerariesChanged,refreshPlans);window.removeEventListener('storage',refreshPlans);};
 },[]);
 const manual=useRef(Boolean(trip.currencyManual));const [budgetInputError,setBudgetInputError]=useState(""),[expenseInputError,setExpenseInputError]=useState("");const [attemptBudget,setAttemptBudget]=useState(false),[attemptExpense,setAttemptExpense]=useState(false);
 const currency=trip.currency,limit=budgetFor(trip,currency),budget=drafts[currency]??(limit?amountText(limit,currency):''),spent=totalSpent(trip,currency),remaining=limit-spent,saved=trip.saved.filter(p=>filter==='all'||p.kind===filter);
 const budgetError=budgetInputError||((attemptBudget||budget!=='')?amountError(budget,currency,true):''),expenseError=expenseInputError||((attemptExpense||amount!=='')?amountError(amount,currency):''),dateError=!validDay(day)?'Choose a valid date.':'';
 useEffect(()=>{setAmount('');setAttemptExpense(false);setAttemptBudget(false);setBudgetInputError('');setExpenseInputError('');},[currency]);
 useEffect(()=>{
  void refresh;
  if(manual.current)return;
  let active=true,controller: AbortController | null=null,last: GeolocationCoordinates | null=null,watch: number | null=null;
  const noLocation=()=>{
   if(!active||manual.current)return;
   controller?.abort();setCurrencyReady(false);setLocationNote('Could not detect your local currency. Please choose it below.');
  };
  async function lookup(point: GeolocationCoordinates | null){
   if(manual.current)return;
   if(!point||!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude)){noLocation();return;}
   controller?.abort();controller=new AbortController();const signal=controller.signal;
   const timer=setTimeout(()=>controller?.signal===signal&&controller.abort('timeout'),8500);
   const params=new URLSearchParams({lat:point.latitude.toFixed(3),lng:point.longitude.toFixed(3)});
   try{
    const r=await fetch('/api/trip-location?'+params,{signal});if(!r.ok)throw Error('Unavailable');
    const d: unknown=await r.json();if(!active||signal.aborted)return;
    if(typeof d!=='object'||d===null||!('currency' in d)||typeof d.currency!=='string'||!CURRENCIES.includes(d.currency))throw Error('Unknown currency');
    const localCurrency=d.currency;
    if(!manual.current){setTrip(t=>changeTripCurrency(t,localCurrency));setCurrencyReady(true);setLocationNote('Local currency: '+localCurrency);}
   }catch{if(active&&(!signal.aborted||signal.reason==='timeout')&&!manual.current){setCurrencyReady(false);setLocationNote('Could not detect your local currency. Please choose it below.');}}
   finally{clearTimeout(timer);}
  }
  if(navigator.geolocation?.watchPosition){watch=navigator.geolocation.watchPosition(p=>{
   const point=p.coords;if(last&&Math.abs(last.latitude-point.latitude)<.04&&Math.abs(last.longitude-point.longitude)<.04)return;last=point;lookup(point);
  },noLocation,{enableHighAccuracy:false,maximumAge:60000,timeout:10000});}else noLocation();
  return()=>{active=false;controller?.abort();if(watch!==null)navigator.geolocation.clearWatch(watch);};
 },[refresh,setTrip]);
 function chooseCurrency(c: string){if(!CURRENCIES.includes(c))return;manual.current=true;setCurrencyReady(true);setTrip(t=>({...changeTripCurrency(t,c),currencyManual:true}));setLocationNote('Currency selected manually.');setMessage('');}
 function changeAmount(value: string,setValue: (v: string) => void,setError: (v: string) => void){setMessage("");if(!/^\d{0,10}(?:\.\d{0,4})?$/.test(value)){setError("Enter a valid number in "+currency+". Letters and symbols are not allowed.");return;}if(value.includes(".")&&currency==="JPY"){setError("JPY amounts must be whole numbers.");return;}setError("");setValue(value);}
 function saveBudget(e: FormEvent<HTMLFormElement>){e.preventDefault();if(!currencyReady)return;setAttemptBudget(true);const n=minorUnits(budget,currency);if(budgetInputError||amountError(budget,currency,true)){setMessage('');return;}setTrip(t=>setCurrencyBudget(t,currency,n));setMessage('Budget saved in '+currency+'.');}
 function addExpense(e: FormEvent<HTMLFormElement>){e.preventDefault();if(!currencyReady)return;setAttemptExpense(true);const n=minorUnits(amount,currency);if(expenseInputError||amountError(amount,currency)||!validDay(day)){setMessage('');return;}if(trip.expenses.length>=500){setMessage('Your expense list is full.');return;}const id=window.crypto?.randomUUID?.()||Date.now()+':'+Math.random(),name=expenseTypeName(category,detail);setTrip(t=>({...t,expenses:[...t.expenses,{id,name,amount:n!,category,day,currency}]}));setDetail('');setAmount('');setAttemptExpense(false);setMessage(detail?'Expense added.':'Expense added as “'+name+'” (default name).');}

 return <main className="ww-page ww-trip-overview"><div className="ww-shell"><header className="ww-heading"><div><span className="ww-kicker">YOUR LITTLE TRAVEL NOTEBOOK</span><h1>Make it a trip.</h1><p>{tripSyncEnabled?'Plan without an account, or sign in only to sync your trips.':'Save your favorite places and track spending in the local currency. No account needed.'}</p></div></header>
 <section className="ww-trip-choices ww-trip-start" aria-label="Ways to plan your trip">
  <div className="ww-trip-start-copy"><h2>Plan your next trip</h2><p>Build your own itinerary or ask Pip for a draft.</p></div>
  <div><Link to={{hash:'#trip-starter'}} className="ww-link-button">Create a trip</Link><button type="button" className="ww-secondary" onClick={()=>window.dispatchEvent(new CustomEvent('pip-open'))}>Ask Pip to plan</button></div>
 </section>
 {tripSyncEnabled&&<div ref={syncSection} id="trip-sync" className="ww-trip-sync-anchor" tabIndex={-1} aria-label="Email sign-in and trip sync"><Suspense fallback={<p className="ww-small" role="status">Opening trip sync…</p>}><TripSync itineraries={itineraries} signInRequest={signInRequest}/></Suspense></div>}
 <nav className="ww-trip-section-nav" aria-label="My Trip sections">
  <a href="#trip-plans"><strong>Plans</strong><small>{itineraries.length} {itineraries.length===1?'saved plan':'saved plans'}</small></a>
  <a href="#trip-favorites"><strong>Saved places</strong><small>{trip.saved.length} saved</small></a>
  <a href="#trip-spending"><strong>Budget &amp; spending</strong><small>{currencyReady?money(spent,currency)+' spent · '+currency:'Track expenses'}</small></a>
 </nav>
 <section id="trip-plans" aria-labelledby="trip-plans-title" tabIndex={-1}>
  <h2 id="trip-plans-title">Plans</h2>
  <StarterTrip currency={currencyReady?currency:''}/>{itineraries.length>0&&<section className="ww-panel" style={{marginBottom:16}}><h2>{itineraries.some(p=>p.source==='manual')?'Saved itineraries':'Trips with Pip'}</h2><p className="ww-small">{tripSyncEnabled?'Saved on this device. Use Trip sync to copy a plan to another device.':'Saved in this browser only. These plans won’t appear on another device.'}</p>{itineraries.map(p=><p key={p.id}><Link to={"/trip/pip/"+p.id}>{p.destination} · {p.days.length} days</Link></p>)}</section>}{storageError&&<p role="alert">Your browser could not save changes. Keep this page open or allow browser storage.</p>}</section>
 <div className="ww-trip-grid ww-trip-three-grid">
 <section className="ww-panel ww-trip-panel" id="trip-favorites" aria-label="Saved places" tabIndex={-1}><h2>My favorites</h2><label>Show <select aria-label="Favorite type" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Everything</option><option value="food">Food</option><option value="attraction">Attractions</option><option value="event">Events</option></select></label>{!saved.length&&<div className="ww-trip-empty"><p>Something catch your eye? Tap Save while exploring.</p><Link to="/attractions">Explore attractions</Link> · <Link to="/attractions?view=food">Find food</Link> · <Link to="/events">See events</Link></div>}{saved.map(p=><article className="ww-favorite-card" key={p.id}><div className="ww-favorite-top"><small>{labels[p.kind]}{p.admission==='free'?' · Free admission':p.admission==='paid'?' · Paid admission':''}</small><button type="button" className="ww-secondary ww-favorite-remove" aria-label={'Remove saved '+p.name} title="Remove favorite" onClick={()=>{if(window.confirm('Remove this favorite?'))setTrip(t=>removeSaved(t,p.id));}}><FiTrash2 aria-hidden="true"/></button></div><h3>{p.name}</h3><p className="ww-event-location"><FiMapPin aria-hidden="true"/><span>{p.address||'Street address unavailable'}</span></p>{p.start&&<small className="ww-favorite-date"><FiCalendar aria-hidden="true"/>{p.start}{p.end&&p.end!==p.start?' – '+p.end:''}</small>}<div className="ww-favorite-actions"><a href={p.url||'https://www.google.com/search?q='+encodeURIComponent([p.name,p.address].filter(Boolean).join(' '))} target="_blank" rel="noreferrer"><FiInfo aria-hidden="true"/>{p.url?'Details':'Search details'}</a>{(p.address||(Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)))&&<a href={favoriteDirections(p)} target="_blank" rel="noreferrer"><FiMapPin aria-hidden="true"/>Directions</a>}</div></article>)}</section>
 <section id="trip-spending" aria-labelledby="trip-spending-title" tabIndex={-1}>
  <h2 id="trip-spending-title">Budget &amp; spending</h2>
 <SpendingCalendar trip={trip} onSelectDay={setDay} onUpdateExpense={next=>setTrip(t=>({...t,expenses:t.expenses.map(e=>e.id===next.id?next:e)}))} onDeleteExpense={id=>setTrip(t=>({...t,expenses:t.expenses.filter(e=>e.id!==id)}))}/>
 <section className="ww-panel ww-trip-panel" aria-label="Spending tracker"><h2>Spending tracker</h2><p className="ww-small">Set a spending limit and compare it with expenses you log here. It’s separate from your itinerary’s planned budget.</p><p className="ww-small" role="status">{locationNote}</p><button type="button" className="ww-secondary" onClick={()=>{manual.current=false;setCurrencyReady(false);setTrip(t=>({...t,currencyManual:false}));setLocationNote('Finding your local currency…');setRefresh(v=>v+1);}}>◎ Use local currency</button><form noValidate onSubmit={saveBudget} className="ww-trip-form"><label>Currency <select aria-label="Budget currency" value={currencyReady?currency:''} onChange={e=>chooseCurrency((e.target.value as ExpenseCategory))}><option value="" disabled>Choose currency</option>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></label><label>Spending limit{currencyReady?` (${currency})`:null} <input aria-label="Spending limit" disabled={!currencyReady} aria-invalid={!!budgetError} aria-describedby={budgetError?"budget-error":undefined} inputMode="decimal" value={budget} onChange={e=>changeAmount((e.target.value as ExpenseCategory),v=>setDrafts(d=>({...d,[currency]:v})),setBudgetInputError)} placeholder={currency==='JPY'?'e.g. 50000':'e.g. 500'} required/>{budgetError&&<small id="budget-error" role="alert" style={{color:"#a32b24"}}>{budgetError}</small>}</label><button disabled={!currencyReady}>Save spending limit</button></form><div className="ww-budget-total"><p>Spent <b>{currencyReady?money(spent,currency):'—'}</b></p><p>{currencyReady&&limit?(remaining<0?'Over budget':'Remaining'):'Budget not set'} <b>{currencyReady&&limit?money(Math.abs(remaining),currency):'—'}</b></p>{currencyReady&&limit>0&&<progress value={Math.min(spent,limit)} max={limit} aria-label="Budget used"/>}</div><h3>Add an expense</h3><form noValidate onSubmit={addExpense} className="ww-trip-form"><label>Category <select aria-label="Expense category" value={category} onChange={e=>{setCategory((e.target.value as ExpenseCategory));setDetail('');}}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label><label>Expense type (optional) <select aria-label="Expense type" value={detail} onChange={e=>setDetail((e.target.value as ExpenseCategory))}><option value="">Default · {expenseTypeName(category,'')}</option>{EXPENSE_TYPES[category].map(t=><option key={t}>{t}</option>)}</select><small>Leave on default to use “{expenseTypeName(category,'')}”.</small></label><label>Amount{currencyReady?` (${currency})`:null} <input aria-label="Expense amount" disabled={!currencyReady} aria-invalid={!!expenseError} aria-describedby={expenseError?"expense-error":undefined} inputMode="decimal" value={amount} onChange={e=>changeAmount((e.target.value as ExpenseCategory),setAmount,setExpenseInputError)} placeholder={currency==='JPY'?'e.g. 1500':'e.g. 15'} required/>{expenseError&&<small id="expense-error" role="alert" style={{color:"#a32b24"}}>{expenseError}</small>}</label><label>Expense date <input aria-label="Expense date" aria-invalid={!!dateError} type="date" value={day} onChange={e=>setDay((e.target.value as ExpenseCategory))} required/>{dateError&&<small role="alert" style={{color:"#a32b24"}}>{dateError}</small>}</label><button disabled={!currencyReady}>Add expense</button></form>{message&&<p role="status">{message}</p>}<p className="ww-small">Each expense keeps its original currency. Budgets and totals are separate by currency; no automatic conversion. <Link to="/currency">Check exchange rates</Link></p></section><p className="ww-small ww-trip-spending-note">Planned budget is what you expect to spend on an itinerary. Actual spending is what you’ve already paid and recorded here. The two are tracked separately.</p></section></div></div></main>;
}
