import {countUsage} from '../../utils/localUsage';
import React,{lazy,Suspense,useEffect,useRef,useState} from 'react';
import './trip-overview.css';
import {FiBookmark,FiCompass,FiCreditCard,FiCalendar} from 'react-icons/fi';
import {Link,useLocation} from 'react-router-dom';
import {useTrip} from '../components/TripContext';
import {itineraryKey,itinerariesChanged,inspectSavedItineraries,tripDate} from '../../utils/pipItinerary.mjs';
import StarterTrip from '../components/StarterTrip';
import SpendingCalendar from '../components/SpendingCalendar';
import TripFavorites from '../components/TripFavorites';
import {TripPlanList} from '../components/TripLifecycle';
import {SpendingInsights,TripHistoryInsights} from '../components/TripInsights';
import TripBudget,{expenseDayCurrencies,TripDayLinks,SpendingDayNote} from '../components/TripBudget';
import {CURRENCIES,CATEGORIES,localDay,shiftDay,validDay,removeSaved,minorUnits,money,totalSpent,amountText,budgetFor,changeTripCurrency,setCurrencyBudget,amountError,actualExpenseDateError} from '../../utils/tripPlan.mjs';
import {currencyDecimals,EXPENSE_TYPES,expenseTypeName} from '../../utils/tripCurrency.mjs';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import type {FormEvent} from 'react';
import type {ExpenseCategory} from '../../utils/tripPlan.mjs';
const TripSync=lazy(()=>import('../components/TripSync'));
const tripSyncEnabled=process.env.REACT_APP_TRIP_SYNC_ENABLED==='true';
const sections=[
 {id:'plans',label:'Trips',to:'/trip',Icon:FiCompass},
 {id:'favorites',label:'Favorites',to:'/trip#trip-favorites',Icon:FiBookmark},
 {id:'spending',label:'Spending',to:'/trip#trip-spending',Icon:FiCreditCard},
] as const;
export default function TripPlanner(){
 const route=useLocation(),params=new URLSearchParams(route.search),requested=params.get('spendingDate'),requestedPlan=params.get('plan')||'';
 const discoveryStart=route.hash==='#trip-starter'&&Boolean(route.state?.discoveryStarter);
 const linkedDay=validDay(requested)?requested:null;
 const active=route.hash==='#trip-favorites'?'favorites':
  route.hash==='#trip-spending'||route.hash==='#trip-budget'||route.hash==='#trip-log'||(!route.hash&&linkedDay)?'spending':'plans';
 const {trip,setTrip,persistTrip,storageError,storageReadError}=useTrip(),[day,setDay]=useState(()=>linkedDay||localDay()),[purchaseName,setPurchaseName]=useState(''),[drafts,setDrafts]=useState<Record<string,string>>({}),[detail,setDetail]=useState(''),[amount,setAmount]=useState(''),[category,setCategory]=useState<ExpenseCategory>('Food'),[message,setMessage]=useState(''),[currencyReady,setCurrencyReady]=useState(Boolean(trip.currencyManual)),[locationNote,setLocationNote]=useState(trip.currencyManual?'Selected currency: '+trip.currency+'.':'Choose a currency, or use your location.');
 const currencyLookup=useRef<AbortController|null>(null);
 const syncSection=useRef<HTMLDivElement>(null),logHeading=useRef<HTMLHeadingElement>(null),lastExpenseSave=useRef<{key:string,time:number}|null>(null);
 useEffect(()=>{if(linkedDay)setDay(linkedDay);},[linkedDay]);
 useEffect(()=>{
  if(route.hash!=='#trip-log'&&!(linkedDay&&route.hash==='#trip-spending'))return;
  const frame=window.requestAnimationFrame(()=>{logHeading.current?.scrollIntoView({block:'start'});logHeading.current?.focus({preventScroll:true});});
  return()=>window.cancelAnimationFrame(frame);
 },[linkedDay,route.hash,route.key]);
 const signInRequest=tripSyncEnabled&&route.hash==='#trip-sync'?route.key:'';
 useEffect(()=>{
  if(!signInRequest||!syncSection.current)return;
  const section=syncSection.current;
  section.scrollIntoView({block:'start'});
  section.focus({preventScroll:true});
 },[signInRequest]);
 const [storedPlans,setStoredPlans]=useState(()=>inspectSavedItineraries()),[expensePlanId,setExpensePlanId]=useState('');
 const itineraries=storedPlans.plans;
 useEffect(()=>{
  const refreshPlans=(e: Event)=>{if((e as StorageEvent).type!=='storage'||(e as StorageEvent).key===null||(e as StorageEvent).key===itineraryKey)setStoredPlans(inspectSavedItineraries());};
  window.addEventListener(itinerariesChanged,refreshPlans);window.addEventListener('storage',refreshPlans);
  return()=>{window.removeEventListener(itinerariesChanged,refreshPlans);window.removeEventListener('storage',refreshPlans);};
 },[]);
 const [currencyChoice,setCurrencyChoice]=useState<{date:string;code:string}|null>(null),[dismissedDays,setDismissedDays]=useState<string[]>(()=>{
  try{const days=JSON.parse(sessionStorage.getItem('wander.fx-reminder.days')||'[]');return Array.isArray(days)?days.filter(x=>typeof x==='string'):[];}catch{return [];}
 });
 const currencyDialog=useRef<HTMLDialogElement>(null);
 const suggestions=expenseDayCurrencies(itineraries,day),multipleCurrencies=suggestions.length>1;
 const [budgetInputError,setBudgetInputError]=useState(""),[expenseInputError,setExpenseInputError]=useState("");const [attemptBudget,setAttemptBudget]=useState(false),[attemptExpense,setAttemptExpense]=useState(false);
 const [trackerChoices,setTrackerChoices]=useState<Record<string,string>>(()=>{
  try{const raw=JSON.parse(localStorage.getItem('wander.tracker-currency-by-day.v1')||'{}');
   return Object.fromEntries(Object.entries(raw||{}).filter(([date,code])=>validDay(date)&&typeof code==='string'&&CURRENCIES.includes(code))) as Record<string,string>;
  }catch{return {};}
 });
 const currency=trip.currency,priorDate=validDay(day)?shiftDay(day,-1):'',priorChoice=trackerChoices[priorDate],priorSuggestions=expenseDayCurrencies(itineraries,priorDate);
 const priorLocalCode=priorSuggestions.length===1?priorSuggestions[0].code:'';
 const sameTripCurrency=suggestions.length===1&&[priorLocalCode,priorChoice].includes(suggestions[0].code);
 const noPlannedCurrency=suggestions.length===0&&priorSuggestions.length===0;
 const carryCurrency=priorChoice&&(sameTripCurrency||noPlannedCurrency)?priorChoice:'';
 const trackerCurrency=trackerChoices[day]||carryCurrency||(currencyReady?currency:'');
 const trackerReady=Boolean(trackerCurrency),limit=trackerReady?budgetFor(trip,trackerCurrency):0;
 const budget=trackerReady?(drafts[trackerCurrency]??(limit?amountText(limit,trackerCurrency):'')):'';
 const spent=trackerReady?totalSpent(trip,trackerCurrency):0,remaining=limit-spent;
 const paidCurrency=(currencyChoice?.date===day?currencyChoice.code:'')||(suggestions.length===1?(trackerChoices[day]||carryCurrency||suggestions[0].code):multipleCurrencies?'':trackerCurrency);
 function rememberTracker(code:string){
  const next={...trackerChoices};
  if(code)next[day]=code;else delete next[day];
  const limited=Object.fromEntries(Object.entries(next).sort((a,b)=>a[0].localeCompare(b[0])).slice(-180));
  try{localStorage.setItem('wander.tracker-currency-by-day.v1',JSON.stringify(limited));}catch{/* current view remains usable */}
  setTrackerChoices(limited);
 }
 function selectTracker(code:string){
  if(!CURRENCIES.includes(code))return;
  stopCurrencyLookup();
  setLocationNote('Selected currency: '+code+'.');
  if(!suggestions.length)chooseCurrency(code);
  rememberTracker(code);setCurrencyChoice({date:day,code});setMessage('');
 }
 const paidReady=Boolean(paidCurrency),canChooseExpenseCurrency=active==='spending'&&!actualExpenseDateError(day)&&multipleCurrencies;
 const logNavigation=route.hash==='#trip-log'?route.key:'';
 const logSearch=new URLSearchParams(route.search);
 if(linkedDay&&validDay(day))logSearch.set('spendingDate',day);
 const promptedNavigation=useRef('');
 useEffect(()=>{
  // Reading the calendar or its notes does not imply that the traveler is logging an expense.
  if(!logNavigation||promptedNavigation.current===logNavigation||(linkedDay&&day!==linkedDay))return;
  promptedNavigation.current=logNavigation;
  if(canChooseExpenseCurrency&&!paidReady&&!dismissedDays.includes(day))currencyDialog.current?.showModal();
 },[logNavigation,linkedDay,canChooseExpenseCurrency,paidReady,dismissedDays,day]);
 function dismissCurrencyReminder(){
  const next=[...new Set([...dismissedDays,day])].slice(-60);
  try{sessionStorage.setItem('wander.fx-reminder.days',JSON.stringify(next));}catch{/* reminder still closes */}
  setDismissedDays(next);
 }
 const budgetError=budgetInputError||((attemptBudget||budget!=='')?amountError(budget,trackerCurrency,true):''),expenseError=expenseInputError||(paidReady&&(attemptExpense||amount!=='')?amountError(amount,paidCurrency):''),dateError=!validDay(day)?'Choose a valid date.':'',futureLogDay=validDay(day)&&day>localDay();
 useEffect(()=>{setAmount('');setAttemptExpense(false);setAttemptBudget(false);setBudgetInputError('');setExpenseInputError('');},[trackerCurrency]);
 useEffect(()=>{setAmount('');setAttemptExpense(false);setExpenseInputError('');},[day,paidCurrency]);
 useEffect(()=>{setExpensePlanId('');},[day]);
 useEffect(()=>{
  setLocationNote(previous=>previous==='Finding your local currency…'?'Choose a currency, or use your location.':previous);
  return()=>{currencyLookup.current?.abort();currencyLookup.current=null;};
 },[active,day]);
 function stopCurrencyLookup(){
  currencyLookup.current?.abort();currencyLookup.current=null;
 }
 function useLocalCurrency(){
  if(active!=='spending')return;
  stopCurrencyLookup();
  const controller=new AbortController(),signal=controller.signal;
  currencyLookup.current=controller;
  const isCurrent=()=>currencyLookup.current===controller&&!signal.aborted;
  const finish=(note:string)=>{
   if(!isCurrent())return;
   currencyLookup.current=null;setLocationNote(note);
  };
  const noLocation=()=>finish('Could not detect your local currency. You can choose it below.');
  const timer=setTimeout(()=>{noLocation();controller.abort();},14000);
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  setLocationNote('Finding your local currency…');
  requestDeviceLocation(navigator.geolocation,{enableHighAccuracy:false,maximumAge:60000,timeout:8500},async p=>{
   clearTimeout(timer);
   const point=p.coords;
   if(!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude)){noLocation();return;}
   const networkTimer=setTimeout(()=>{noLocation();controller.abort();},8500);
   const params=new URLSearchParams({lat:point.latitude.toFixed(3),lng:point.longitude.toFixed(3)});
   try{
    const r=await fetch('/api/trip-location?'+params,{signal});if(!r.ok)throw Error('Unavailable');
    const d: unknown=await r.json();if(!isCurrent())return;
    if(typeof d!=='object'||d===null||!('currency' in d)||typeof d.currency!=='string'||!CURRENCIES.includes(d.currency))throw Error('Unknown currency');
    const code=d.currency;
    if(!setTrip(t=>({...changeTripCurrency(t,code),currencyManual:true}))){
     finish('This browser could not save the currency. Your previous choice was kept.');return;
    }
    rememberTracker(code);setCurrencyChoice({date:day,code});setCurrencyReady(true);finish('Local currency: '+code+'.');
   }catch{noLocation();}finally{clearTimeout(networkTimer);}
  },()=>{clearTimeout(timer);noLocation();},isCurrent);
 }
 function chooseCurrency(c: string){if(!CURRENCIES.includes(c))return;stopCurrencyLookup();setCurrencyReady(true);setTrip(t=>({...changeTripCurrency(t,c),currencyManual:true}));setLocationNote('Selected currency: '+c+'.');setMessage('');}
 function changeAmount(value: string,setValue: (v: string) => void,setError: (v: string) => void,code=currency){setMessage("");if(!/^\d{0,10}(?:\.\d{0,4})?$/.test(value)){setError("Enter a valid number in "+code+". Letters and symbols are not allowed.");return;}if(value.includes(".")&&currencyDecimals(code)===0){setError(code+" amounts must be whole numbers.");return;}setError("");setValue(value);}
 function saveBudget(e: FormEvent<HTMLFormElement>){e.preventDefault();if(!trackerReady||storageReadError)return;setAttemptBudget(true);const n=minorUnits(budget,trackerCurrency);if(budgetInputError||amountError(budget,trackerCurrency,true)){setMessage('');return;}if(!persistTrip(travel=>setCurrencyBudget(travel,trackerCurrency,n))){setMessage('Spending limit could not be saved. Your input is still here.');return;}setMessage('Budget saved in '+trackerCurrency+'.');}
 function addExpense(e: FormEvent<HTMLFormElement>){e.preventDefault();if(!paidReady||storageReadError)return;const dayProblem=actualExpenseDateError(day);if(dayProblem){setMessage(dayProblem);return;}setAttemptExpense(true);const n=minorUnits(amount,paidCurrency);if(expenseInputError||amountError(amount,paidCurrency)||!validDay(day)){setMessage('');return;}if(trip.expenses.length>=500){setMessage('Your expense list is full.');return;}const id=window.crypto?.randomUUID?.()||Date.now()+':'+Math.random(),name=purchaseName.trim()||expenseTypeName(category,detail);const saveKey=JSON.stringify([name,category,paidCurrency,day,n,expensePlanId]);const saveTime=Date.now();if(lastExpenseSave.current?.key===saveKey&&saveTime-lastExpenseSave.current.time<550)return;if(!persistTrip(travel=>({...travel,expenses:[...travel.expenses,{id,name,amount:n!,category,day,currency:paidCurrency,...(itineraries.some(p=>p.id===expensePlanId)?{itineraryId:expensePlanId}:{})}]}))){setMessage('Expense could not be saved. Your input is still here.');return;}lastExpenseSave.current={key:saveKey,time:saveTime};setPurchaseName('');setDetail('');setAmount('');setAttemptExpense(false);if(multipleCurrencies)setCurrencyChoice(null);countUsage('expense_logged');setMessage(purchaseName.trim()||detail?'Expense added.':'Expense added as “'+name+'” (default name).');}

 return <main className="ww-page ww-trip-overview"><div className="ww-shell"><header className="ww-heading"><div><span className="ww-kicker">YOUR LITTLE TRAVEL NOTEBOOK</span><h1>My Trip</h1><p>{tripSyncEnabled?'Plan without an account. To move saved trips to another device, sign in and choose what to copy.':'Save your favorite places and track spending in the local currency. No account needed.'}</p>{tripSyncEnabled&&<Link to="/trip#trip-sync" className="ww-trip-sync-link">Email sign-in &amp; sync</Link>}</div></header>
 <nav className="ww-trip-section-nav" aria-label="My Trip sections">
  {sections.map(({id,label,to,Icon})=><Link key={id} to={to} aria-current={active===id?'page':undefined}><Icon aria-hidden="true"/><strong>{label}</strong></Link>)}
 </nav>

 <section id="trip-plans" aria-labelledby="trip-plans-title" tabIndex={-1} hidden={active!=='plans'}>
  <section className="ww-trip-start" aria-label="Ways to plan your trip">
   <div className="ww-trip-start-copy"><h2 id="trip-plans-title">{storedPlans.unreadable?'Saved trips':itineraries.length?'Where are you headed?':'Plan your first trip'}</h2><p>{storedPlans.unreadable?'Some plans could not be loaded.':itineraries.length?'Pick a saved plan below, or start something new.':'Pick your dates and places, or ask Pip for ideas.'}</p></div>
   <div className="ww-trip-start-actions"><Link to="/trip#trip-starter" className="ww-link-button" aria-controls="trip-starter" aria-expanded={route.hash==='#trip-starter'}>Make a trip</Link><button type="button" className="ww-secondary" onClick={event=>window.dispatchEvent(new CustomEvent('pip-open',{detail:{intent:'plan-new-trip',trigger:event.currentTarget}}))}>Ask Pip to plan</button></div>
  </section>
  {storedPlans.unreadable&&<p role="alert">This browser couldn’t read all saved trips. Nothing was deleted. Check the original browser and website address before clearing or restoring any data.</p>}
  <StarterTrip key={discoveryStart?route.key:'manual'} currency={currencyReady?currency:''}/>
  {itineraries.length>0&&<TripPlanList plans={itineraries} dateAt={tripDate}/>}
  <TripHistoryInsights plans={itineraries}/>
 {tripSyncEnabled&&<div ref={syncSection} id="trip-sync" className="ww-trip-sync-anchor" tabIndex={-1} aria-label="Email sign-in and trip sync"><Suspense fallback={<p className="ww-small" role="status">Opening trip sync…</p>}><TripSync itineraries={itineraries} signInRequest={signInRequest}/></Suspense></div>}
 </section>
 <div className="ww-trip-favorites-view" hidden={active!=='favorites'}>
  <TripFavorites places={trip.saved} onRemove={id=>setTrip(t=>removeSaved(t,id))}/>
 </div>
 <section id="trip-spending" aria-labelledby="trip-spending-title" tabIndex={-1} hidden={active!=='spending'}>
  <div className="ww-trip-spending-heading"><div><h2 id="trip-spending-title">Budget &amp; spending</h2><p className="ww-small">Keep trip estimates separate from actual spending.</p></div><div className="ww-trip-actions"><Link to={{hash:'#trip-log',search:logSearch.toString()}} className="ww-link-button">Log an expense</Link>{validDay(day)&&<button className="ww-secondary" type="button" onClick={()=>{const target=document.getElementById('trip-day-note');target?.focus({preventScroll:true});target?.scrollIntoView({block:'start'});}}>Day notes</button>}</div></div>
 <SpendingInsights plans={itineraries} expenses={trip.expenses} preferredCurrency={trackerCurrency}/>
 <TripBudget plans={itineraries} requestedPlan={requestedPlan} expenses={trip.expenses} comparisonCurrency={trackerCurrency}/>
 <div className="ww-trip-calendar-column"><SpendingCalendar trip={trip} itineraries={itineraries} selectedDay={day} notePanel={validDay(day)?<div id="trip-day-note" tabIndex={-1} role="group" aria-label="Notes for the selected day"><SpendingDayNote plans={itineraries} selectedDate={day} requestedPlan={requestedPlan}/></div>:null} onSelectDay={setDay} onUpdateExpense={next=>setTrip(t=>({...t,expenses:t.expenses.map(e=>e.id===next.id?next:e)}))} onDeleteExpense={id=>setTrip(t=>({...t,expenses:t.expenses.filter(e=>e.id!==id)}))}/><TripDayLinks plans={itineraries} selectedDate={day}/>
 </div>
 <section className="ww-panel ww-trip-panel ww-daily-log" aria-label="Daily log">
 {canChooseExpenseCurrency&&<dialog className="ww-panel ww-spending-currency-reminder" ref={currencyDialog} aria-label="Travel-day currency reminder" onClose={dismissCurrencyReminder}>
  <h3>More than one currency on {day}</h3>
  <p>Your plans include {suggestions.map(item=>item.names.join(', ')+' ('+item.code+')').join(' and ')}. If you’ll need cash, check what to exchange before you travel.</p>
  <p>Which currency did you pay in for this expense?</p>
  <div className="ww-trip-actions">{suggestions.map(row=><button key={row.code} type="button" onClick={()=>{
   selectTracker(row.code);currencyDialog.current?.close();
  }}>{row.code} · {row.names.join(', ')}</button>)}
  <button type="button" className="ww-secondary" onClick={()=>currencyDialog.current?.close()}>Choose later</button></div>
 </dialog>}
  <header className="ww-daily-log-header"><h2 id="trip-log" tabIndex={-1} ref={logHeading}>Daily log</h2><p className="ww-small">Log an expense here. Use the spending calendar above to add or read a day note.</p></header>
  <label className="ww-daily-log-date"><FiCalendar aria-hidden="true"/> Date <input aria-label="Log date" aria-invalid={!!dateError} type="date" value={day} onChange={e=>{setDay(e.target.value);setMessage('');}} required/></label>
  {dateError&&<small role="alert" className="ww-daily-log-date-error">{dateError}</small>}
  {futureLogDay&&<p className="ww-small ww-daily-log-future" role="status">This date hasn’t happened yet. You can still edit future plans and budgets in My Trip. Add actual spending and notes on the day or later.</p>}

  <div className="ww-daily-log-expenses" aria-labelledby="ww-daily-log-expenses-title">
  <h3 id="ww-daily-log-expenses-title">Log spending</h3><p className="ww-small">Record what you paid, even without an itinerary.</p><p className="ww-small" role="status">{locationNote}</p><button type="button" className="ww-secondary" onClick={useLocalCurrency}>◎ Use local currency</button><div className="ww-trip-form ww-spending-currency"><label>Show tracker in <select aria-label="Budget currency" value={trackerCurrency} onChange={e=>selectTracker(e.target.value)}><option value="" disabled>Choose currency</option>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></label></div><form noValidate hidden={futureLogDay} onSubmit={addExpense} className="ww-trip-form" aria-label="Log an expense"><label>Paid in <select aria-label="Expense currency" value={paidCurrency} onChange={event=>{
  stopCurrencyLookup();setLocationNote('Selected currency: '+event.target.value+'.');setCurrencyChoice({date:day,code:event.target.value});rememberTracker(event.target.value);setMessage('');
 }}><option value="" disabled>Choose the currency you paid in</option>
 {suggestions.length>0&&<optgroup label="Suggested for this date">{suggestions.map(row=><option key={row.code} value={row.code}>{row.code} · {row.names.join(', ')}</option>)}</optgroup>}
 <optgroup label={suggestions.length?'Other currencies':'Currencies'}>{CURRENCIES.filter(code=>!suggestions.some(row=>row.code===code)).map(code=><option key={code}>{code}</option>)}</optgroup>
 </select><small>Use the currency on your receipt. This changes the currency shown in the tracker, not the earlier entries or limits.</small></label>
 {canChooseExpenseCurrency&&!paidReady&&<p className="ww-paid-currency-help"><button type="button" className="ww-secondary" aria-haspopup="dialog" onClick={()=>currencyDialog.current?.showModal()}>See the currencies for this day</button></p>}
 {itineraries.length>0&&<label>Link to an itinerary (optional) <select aria-label="Expense itinerary" value={expensePlanId} onChange={event=>setExpensePlanId(event.target.value)}>
  <option value="">Not linked to a trip</option>{itineraries.map(plan=><option key={plan.id} value={plan.id}>{plan.name} · {plan.destination}</option>)}
 </select><small>We only compare expenses you link yourself. Matching dates do not automatically link anything.</small></label>}<label>What did you buy? (optional) <input aria-label="Purchase name" value={purchaseName} maxLength={100} placeholder="e.g. Walking shoes" onChange={e=>setPurchaseName(e.target.value)}/></label><label>Category <select aria-label="Expense category" value={category} onChange={e=>{setCategory((e.target.value as ExpenseCategory));setDetail('');}}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label><label>Expense type (optional) <select aria-label="Expense type" value={detail} onChange={e=>setDetail((e.target.value as ExpenseCategory))}><option value="">Default · {expenseTypeName(category,'')}</option>{EXPENSE_TYPES[category].map(t=><option key={t}>{t}</option>)}</select><small>If you don’t name the purchase, this type is used as its name.</small></label><label>Amount{paidReady?` (${paidCurrency})`:null} <input aria-label="Expense amount" disabled={!paidReady} aria-invalid={!!expenseError} aria-describedby={expenseError?"expense-error":undefined} inputMode="decimal" value={amount} onChange={e=>changeAmount((e.target.value as ExpenseCategory),setAmount,setExpenseInputError,paidCurrency)} placeholder={paidCurrency==='JPY'?'e.g. 1500':'e.g. 15'} required/>{expenseError&&<small id="expense-error" role="alert" style={{color:"#a32b24"}}>{expenseError}</small>}</label><button disabled={!paidReady||storageReadError}>Add expense</button></form><h3 className="ww-spending-limit-title">Spending limit</h3><p className="ww-small">This limit compares against all recorded expenses in the selected currency.</p><form noValidate onSubmit={saveBudget} className="ww-trip-form"><label>Spending limit{trackerReady?` (${trackerCurrency})`:null} <input aria-label="Spending limit" disabled={!trackerReady} aria-invalid={!!budgetError} aria-describedby={budgetError?"budget-error":undefined} inputMode="decimal" value={budget} onChange={e=>changeAmount((e.target.value as ExpenseCategory),v=>setDrafts(d=>({...d,[trackerCurrency]:v})),setBudgetInputError,trackerCurrency)} placeholder={trackerCurrency==='JPY'?'e.g. 50000':'e.g. 500'} required/>{budgetError&&<small id="budget-error" role="alert" style={{color:"#a32b24"}}>{budgetError}</small>}</label><button disabled={!trackerReady||storageReadError}>Save spending limit</button></form><div className="ww-budget-total"><p>Recorded against this limit <b>{trackerReady?money(spent,trackerCurrency):'—'}</b></p><p>{trackerReady&&limit?(remaining<0?'Over spending limit':'Spending limit remaining'):'No spending limit set'} <b>{trackerReady&&limit?money(Math.abs(remaining),trackerCurrency):'—'}</b></p>{trackerReady&&limit>0&&<progress value={Math.min(spent,limit)} max={limit} aria-label="Spending limit used"/>}</div>{message&&<p role="status">{message}</p>}<p className="ww-small">The tracker view and spending limit use the selected currency. Your trip budget and saved receipts keep their original currencies. <Link to="/currency">Check exchange rates</Link></p></div></section>
 </section>
 {storageError&&<p role="alert">{storageReadError?'This browser could not read the saved favorites and spending data. The original copy has been kept; saving these changes is paused.':'Your browser could not save changes. Keep this page open or allow browser storage.'}</p>}</div></main>;
}
