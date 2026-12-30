import {workspaceStorageEventKey} from '../../utils/deviceWorkspaceScope';
import {workspaceSessionStorage,workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import PublicArtwork from "../components/PublicArtwork";
import {activeJourneyCount,ACTIVE_JOURNEY_LIMIT} from '../../utils/journeyCapacity';
import {countUsage} from '../../utils/localUsage';
import {lazy,Suspense,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import './trip-overview.css';
import './my-trip-clarity.css';
import './my-trip-fieldnotes.css';
import {FiAlertCircle,FiBookmark,FiCompass,FiCreditCard,FiCalendar,FiUser} from 'react-icons/fi';
import {Link,useLocation} from 'react-router-dom';
import {useTrip} from '../components/TripContext';
import {itineraryKey,itinerariesChanged,inspectSavedItineraries,tripDate} from '../../utils/pipItinerary.mjs';
import StarterTrip from '../components/StarterTrip';
import PipDraftList from '../components/PipDraftList';
import SpendingCalendar,{SpendingSummary} from '../components/SpendingCalendar';
import SpendingReports from '../components/SpendingReports';
import {expenseAttribution} from '../../utils/spendingReports';
import {resolveSpendingCurrencies} from '../../utils/spendingCurrencies';
import TripFavorites from '../components/TripFavorites';
import {TripPlanList} from '../components/TripLifecycle';
import {useTripDateNow} from '../components/useTripDateNow';
import {SpendingInsights,TripBudgetComparison,TripHistoryInsights} from '../components/TripInsights';
import TripBudget,{expenseDayCurrencies,TripDayLinks} from '../components/TripBudget';
import {CURRENCIES,CATEGORIES,localDay,shiftDay,validDay,removeSaved,minorUnits,money,spendingByDay,totalSpent,amountText,budgetFor,changeTripCurrency,setCurrencyBudget,amountError} from '../../utils/tripPlan.mjs';
import {currencyDecimals,EXPENSE_TYPES,expenseTypeName} from '../../utils/tripCurrency.mjs';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import type {FormEvent} from 'react';
import {reviseExpense} from '../../utils/expenseMutation';
import {lifecycleEvent,lifecycleKeyPrefix} from '../../utils/tripLifecycle';
import type {Expense,ExpenseCategory} from '../../utils/tripPlan.mjs';
const TripSync=lazy(()=>import('../components/TripSync'));
const tripSyncEnabled=process.env.REACT_APP_TRIP_SYNC_ENABLED==='true';
const sections=[
 {id:'plans',label:'My Journeys',to:'/trip',Icon:FiCompass},
 {id:'favorites',label:'My Favorites',to:'/trip#trip-favorites',Icon:FiBookmark},
 {id:'spending',label:'Daily Spending',to:'/trip#trip-spending',Icon:FiCreditCard},
 {id:'account',label:'My Account / Sync',to:'/trip#trip-sync',Icon:FiUser},
] as const;
const spendingTabs=[
 ['record','Record Spending'],['insights','Insights'],['reports','Reports'],['budgets','Trip Budgets'],
] as const;
type SpendingView=typeof spendingTabs[number][0];
export default function TripPlanner(){
 const sessionStorage=workspaceSessionStorage(),localStorage=workspaceLocalStorage();
 const route=useLocation(),params=new URLSearchParams(route.search),requested=params.get('spendingDate'),requestedPlan=params.get('plan')||'';
 const explicitExpenseTrip=route.hash==='#trip-log'?params.get('expenseTrip')||'':'';
 const discoveryStart=route.hash==='#trip-starter'&&Boolean(route.state?.discoveryStarter);
 const [starterVersion,setStarterVersion]=useState(0);
 const linkedDay=validDay(requested)?requested:null;
 const view=params.get('view');
 const active=route.hash==='#trip-sync'?'account':route.hash==='#trip-favorites'?'favorites':
  route.hash==='#trip-spending'||route.hash==='#trip-budget'||route.hash==='#trip-log'||(!route.hash&&linkedDay)?'spending':!route.hash&&(view==='account'||view==='favorites'||view==='spending')?view:'plans';
 const requestedSpendingView=spendingTabs.find(([key])=>key===params.get('spendingView'))?.[0];
 const spendingView:SpendingView=route.hash==='#trip-log'?'record':route.hash==='#trip-budget'?'budgets':requestedSpendingView??'record';
 const spendingTo=(next:SpendingView)=>{

  const query=new URLSearchParams(route.search);
  query.delete('expenseTrip');
  if(next!=='record')query.set('spendingView',next);else query.delete('spendingView');
  return {pathname:'/trip',search:query.toString(),hash:'#trip-spending'};
 };
 const {trip,setTrip,persistTrip,storageError,storageReadError}=useTrip(),[day,setDay]=useState(()=>linkedDay||localDay()),[purchaseName,setPurchaseName]=useState(''),[drafts,setDrafts]=useState<Record<string,string>>({}),[detail,setDetail]=useState(''),[amount,setAmount]=useState(''),[category,setCategory]=useState<ExpenseCategory>('Food'),[message,setMessage]=useState(''),[currencyReady,setCurrencyReady]=useState(Boolean(trip.currencyManual)),[locationNote,setLocationNote]=useState('');
 const [spendingToday,setSpendingToday]=useState(localDay),[spendingMonth,setSpendingMonth]=useState(()=>day.slice(0,7));
 useEffect(()=>{
  if(active!=='spending')return;
  setSpendingToday(localDay());
  const timer=setInterval(()=>setSpendingToday(localDay()),1000);
  return()=>clearInterval(timer);
 },[active]);
 const dailyTotals=useMemo(()=>spendingByDay(trip,spendingToday),[trip,spendingToday]);
 const [limitOpen,setLimitOpen]=useState(false),[limitMessage,setLimitMessage]=useState('');
 const limitReview=useRef<Record<string,number>>({});
 const logDateInput=useRef<HTMLInputElement>(null),paidInput=useRef<HTMLSelectElement>(null),expenseTripInput=useRef<HTMLSelectElement>(null),expenseAmountInput=useRef<HTMLInputElement>(null);
 const currencyLookup=useRef<AbortController|null>(null),limitInput=useRef<HTMLInputElement>(null),limitToggle=useRef<HTMLButtonElement>(null);
 const syncSection=useRef<HTMLElement>(null),logHeading=useRef<HTMLHeadingElement>(null),lastExpenseSave=useRef<{key:string,time:number}|null>(null);
 useEffect(()=>{if(linkedDay)setDay(linkedDay);},[linkedDay]);
 useEffect(()=>{
  if(route.hash!=='#trip-log'&&!(linkedDay&&route.hash==='#trip-spending'&&!params.has('spendingView')&&!route.state?.spendingViewSwitch))return;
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
 const [storedPlans,setStoredPlans]=useState(()=>inspectSavedItineraries());
 const [expenseLink,setExpenseLink]=useState<{date:string;id:string}|null>(()=>explicitExpenseTrip?{date:linkedDay||localDay(),id:explicitExpenseTrip}:null);
 const [attemptLink,setAttemptLink]=useState(false),[receiptDetailsOpen,setReceiptDetailsOpen]=useState(Boolean(explicitExpenseTrip));
 useEffect(()=>{if(explicitExpenseTrip)setReceiptDetailsOpen(true);},[explicitExpenseTrip]);
 const itineraries=storedPlans.plans;
 const journeyNow=useTripDateNow();
 const activeCount=activeJourneyCount(itineraries,undefined,journeyNow);
 const {candidates:tripCandidates,selection:expensePlanId,needsChoice:needsTripChoice,automatic:autoTrip}=expenseAttribution(itineraries,day,expenseLink?.date===day?expenseLink.id:null,!storedPlans.unreadable);
 const otherTrips=itineraries.filter(plan=>!tripCandidates.some(match=>match.id===plan.id));
 function selectDay(next:string){if(next!==day){setExpenseLink(null);setAttemptLink(false);setAttemptExpense(false);setMessage('');}setDay(next);}
 useEffect(()=>{
  const refreshPlans=(e: Event)=>{const key=e.type==='storage'?workspaceStorageEventKey(e as StorageEvent):null;if(key===null||key===itineraryKey||key?.startsWith(lifecycleKeyPrefix))setStoredPlans(inspectSavedItineraries());};
  window.addEventListener(itinerariesChanged,refreshPlans);window.addEventListener('storage',refreshPlans);
  window.addEventListener(lifecycleEvent,refreshPlans);
  return()=>{window.removeEventListener(itinerariesChanged,refreshPlans);window.removeEventListener('storage',refreshPlans);window.removeEventListener(lifecycleEvent,refreshPlans);};
 },[]);
 const [currencyChoice,setCurrencyChoice]=useState<{date:string;code:string}|null>(null),[dismissedDays,setDismissedDays]=useState<string[]>(()=>{
  try{const days=JSON.parse(sessionStorage.getItem('wander.fx-reminder.days')||'[]');return Array.isArray(days)?days.filter(x=>typeof x==='string'):[];}catch{return [];}
 });
 const currencyDialog=useRef<HTMLDialogElement>(null);
 const suggestions=expenseDayCurrencies(itineraries,day);
 const [budgetInputError,setBudgetInputError]=useState(""),[expenseInputError,setExpenseInputError]=useState("");const [attemptBudget,setAttemptBudget]=useState(false),[attemptExpense,setAttemptExpense]=useState(false);
 const [trackerChoices,setTrackerChoices]=useState<Record<string,string>>(()=>{
  try{const raw=JSON.parse(localStorage.getItem('wander.tracker-currency-by-day.v1')||'{}');
   return Object.fromEntries(Object.entries(raw||{}).filter(([date,code])=>validDay(date)&&typeof code==='string'&&CURRENCIES.includes(code))) as Record<string,string>;
  }catch{return {};}
 });
 const currency=trip.currency,priorDate=validDay(day)?shiftDay(day,-1):'';
 const {trackerCurrency,paidCurrency,multipleCurrencies}=resolveSpendingCurrencies({
  day,priorDate,suggestions,priorSuggestions:expenseDayCurrencies(itineraries,priorDate),
  trackerChoices,paymentChoice:currencyChoice,expenses:trip.expenses,defaultCurrency:currencyReady?currency:'',
 });
 const trackerReady=Boolean(trackerCurrency),limit=trackerReady?budgetFor(trip,trackerCurrency):0;
 const budget=trackerReady?(drafts[trackerCurrency]??(limit?amountText(limit,trackerCurrency):'')):'';
 const spent=trackerReady?totalSpent(trip,trackerCurrency):0,remaining=limit-spent;
 const overLimit=trackerReady&&limit>0&&remaining<0;
 function rememberTracker(code:string){
  const next={...trackerChoices};
  if(code)next[day]=code;else delete next[day];
  const limited=Object.fromEntries(Object.entries(next).sort((a,b)=>a[0].localeCompare(b[0])).slice(-180));
  try{localStorage.setItem('wander.tracker-currency-by-day.v1',JSON.stringify(limited));}catch{/* current view remains usable */}
  setTrackerChoices(limited);
 }
 function selectTracker(code:string){if(CURRENCIES.includes(code))rememberTracker(code);}
 function choosePayment(code:string){
  if(!CURRENCIES.includes(code))return;
  stopCurrencyLookup();setLocationNote('');setMessage('');setExpenseInputError('');
  setCurrencyChoice({date:day,code});rememberTracker(code);
 }
 const paidReady=Boolean(paidCurrency),canChooseExpenseCurrency=active==='spending'&&validDay(day)&&multipleCurrencies;
 const logNavigation=route.hash==='#trip-log'?route.key:'';
 const logSearch=new URLSearchParams(route.search);
 logSearch.delete('expenseTrip');
 logSearch.delete('spendingView');
 if(linkedDay&&validDay(day))logSearch.set('spendingDate',day);
 const promptedNavigation=useRef('');
 useEffect(()=>{
  // Reading the calendar does not imply that the traveler is logging an expense.
  if(!logNavigation||promptedNavigation.current===logNavigation||(linkedDay&&day!==linkedDay))return;
  promptedNavigation.current=logNavigation;
  if(canChooseExpenseCurrency&&!paidReady&&!dismissedDays.includes(day))currencyDialog.current?.showModal();
 },[logNavigation,linkedDay,canChooseExpenseCurrency,paidReady,dismissedDays,day]);
 function dismissCurrencyReminder(){
  const next=[...new Set([...dismissedDays,day])].slice(-60);
  try{sessionStorage.setItem('wander.fx-reminder.days',JSON.stringify(next));}catch{/* reminder still closes */}
  setDismissedDays(next);
 }
 const budgetError=budgetInputError||((attemptBudget||budget!=='')?amountError(budget,trackerCurrency,true):'');
 const expenseError=expenseInputError||(!amount&&attemptExpense?(day>localDay()?'Enter the amount you plan to spend.':'Enter the amount you paid.'):paidReady&&(attemptExpense||amount!=='')?amountError(amount,paidCurrency):'');
 const paidError=attemptExpense&&!paidReady?(day>localDay()?'Choose the planned expense currency.':'Choose the currency on your receipt.'):'';
 const expenseTripError=attemptLink&&needsTripChoice?'Choose a trip or everyday spending.':'';
 const dateError=!validDay(day)?'Choose a valid date.':'',futureLogDay=validDay(day)&&day>localDay();
 useEffect(()=>{setAttemptBudget(false);setBudgetInputError('');},[trackerCurrency]);
 useEffect(()=>{if(limitOpen&&trackerReady&&limitReview.current[trackerCurrency]===undefined)limitReview.current[trackerCurrency]=limit;},[limitOpen,trackerReady,trackerCurrency,limit]);
 // Route intent must replace the previous trip before the spending form paints.
 useLayoutEffect(()=>{if(route.state?.spendingViewSwitch)return;setExpenseLink(explicitExpenseTrip?{date:linkedDay||localDay(),id:explicitExpenseTrip}:null);setAttemptLink(false);},[explicitExpenseTrip,linkedDay,route.key,route.state]);
 useEffect(()=>{
  setLocationNote(previous=>previous==='Finding your local currency…'?'':previous);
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
 function changeAmount(value: string,setValue: (v: string) => void,setError: (v: string) => void,code=currency){setMessage("");if(!/^\d{0,10}(?:\.\d{0,4})?$/.test(value)){setError("Enter a valid number"+(code?" in "+code:"")+". Letters and symbols are not allowed.");return;}if(CURRENCIES.includes(code)&&value.includes(".")&&currencyDecimals(code)===0){setError(code+" amounts must be whole numbers.");return;}setError("");setValue(value);}
 function editLimit(){limitReview.current={[trackerCurrency]:limit};setDrafts({});setLimitMessage('');setLimitOpen(true);requestAnimationFrame(()=>limitInput.current?.focus());}
 function closeLimit(){limitReview.current={};setDrafts({});setLimitOpen(false);setAttemptBudget(false);setBudgetInputError('');requestAnimationFrame(()=>limitToggle.current?.focus());}
 function saveBudget(e: FormEvent<HTMLFormElement>){e.preventDefault();if(!trackerReady||storageReadError)return;setAttemptBudget(true);const n=minorUnits(budget,trackerCurrency);if(budgetInputError||amountError(budget,trackerCurrency,true)){setLimitMessage('');return;}const reviewed=limitReview.current[trackerCurrency]??limit;
  let changed=false;
  const saved=persistTrip(travel=>{
   if(budgetFor(travel,trackerCurrency)!==reviewed)return travel;
   changed=true;return setCurrencyBudget(travel,trackerCurrency,n);
  });
  if(!saved||!changed){setLimitMessage(changed?'Limit could not be saved.':'The limit changed on another tab or device. Cancel and reopen the latest limit before saving.');return;}
  setLimitMessage('Limit saved.');closeLimit();}
 function changeExpense(reviewed:Expense,next:Expense|null){
  let applied=false;
  const saved=persistTrip(current=>{
   const changed=reviseExpense(current,reviewed,next);
   if(!changed)return current;
   applied=true;return changed;
  });
  return saved&&applied;
 }
 function addExpense(e: FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(storageReadError)return;
  const recentSave=lastExpenseSave.current,now=Date.now();
  if(recentSave&&now-recentSave.time<550&&(!amount.trim()||
   (paidReady&&recentSave.key===JSON.stringify([
    purchaseName.trim()||expenseTypeName(category,detail),category,paidCurrency,day,minorUnits(amount,paidCurrency),expensePlanId,
   ]))))return;
  setAttemptExpense(true);setAttemptLink(needsTripChoice);setMessage('');
  const dayProblem=!validDay(day);
  if(dayProblem){logDateInput.current?.focus();return;}
  if(!paidReady){paidInput.current?.focus();return;}
  const fresh=inspectSavedItineraries();
  const current=expenseAttribution(fresh.plans,day,expenseLink?.date===day?expenseLink.id:null,!fresh.unreadable);
  if(current.needsChoice||current.selection!==expensePlanId){
   setStoredPlans(fresh);setAttemptLink(true);if(current.needsChoice){setReceiptDetailsOpen(true);requestAnimationFrame(()=>expenseTripInput.current?.focus());}else setMessage('Saved trips changed. Check the trip selection and try again.');return;
  }
  const n=minorUnits(amount,paidCurrency);
  if(expenseInputError||amountError(amount,paidCurrency)){expenseAmountInput.current?.focus();return;}
  const id=window.crypto?.randomUUID?.()||Date.now()+':'+Math.random();
  const name=purchaseName.trim()||expenseTypeName(category,detail);
  const saveKey=JSON.stringify([name,category,paidCurrency,day,n,expensePlanId]),saveTime=Date.now();
  if(lastExpenseSave.current?.key===saveKey&&saveTime-lastExpenseSave.current.time<550)return;
  let applied=false;
  const saved=persistTrip(travel=>{
   // The rendered ledger can trail a write from another tab or a restore.
   if(travel.expenses.length>=500)return travel;
   applied=true;
   return {...travel,expenses:[...travel.expenses,{id,name,amount:day>localDay()?0:n!,...(day>localDay()?{status:'planned' as const,plannedAmount:n!}:{}),category,day,currency:paidCurrency,...(expensePlanId?{itineraryId:expensePlanId}:{})}]};
  });
  if(!saved){
   setMessage('Expense could not be saved. Your input is still here.');return;
  }
  if(!applied){setMessage('Your expense list is full.');return;}
  lastExpenseSave.current={key:saveKey,time:saveTime};
  setPurchaseName('');setDetail('');setAmount('');setAttemptExpense(false);setAttemptLink(false);setExpenseLink(null);
  if(multipleCurrencies)setCurrencyChoice(null);
  countUsage('expense_logged');setMessage(futureLogDay?'Planned expense added.':'Expense added.');
 }

 const receiptTripPicker=itineraries.length>0?(<label className="ww-daily-field-wide">Spending for <select ref={expenseTripInput} aria-label="Expense itinerary" value={needsTripChoice?'@choose':expensePlanId} aria-invalid={attemptLink&&needsTripChoice} aria-describedby="expense-trip-help" onChange={event=>{
     setExpenseLink({date:day,id:event.target.value});setAttemptLink(false);setMessage('');if(needsTripChoice){setReceiptDetailsOpen(true);requestAnimationFrame(()=>expenseTripInput.current?.focus());}
    }}>
     {needsTripChoice&&<option value="@choose" disabled>Choose a trip or everyday spending</option>}
     <option value="">Everyday spending</option>
     {tripCandidates.length>0&&<optgroup label="Trips on this date">{tripCandidates.map(plan=><option key={plan.id} value={plan.id}>{plan.name} · {plan.destination}</option>)}</optgroup>}
     {otherTrips.length>0&&<optgroup label="Other trips · e.g. advance payments">{otherTrips.map(plan=><option key={plan.id} value={plan.id}>{plan.name} · {plan.destination}</option>)}</optgroup>}
    </select><small id="expense-trip-help" role={expenseTripError?"alert":undefined}>{expenseTripError||(autoTrip?'The trip on this date is selected by default.':needsTripChoice?(storedPlans.unreadable?'Not all saved trips could be checked. Choose where this payment belongs.':'More than one trip falls on this date. Choose where this payment belongs.'):tripCandidates.length?'Choose Everyday spending for purchases outside your trips.':'No trip is planned for this date.')}</small></label>):null;
 return <main className="ww-page ww-trip-overview" data-fieldnotes={active}><div className="ww-shell"><header className="ww-heading ww-my-trip-intro"><div><h1>My Trip</h1><p>Open a trip, find a saved place, or record what you paid.</p></div></header>
 <nav className="ww-trip-section-nav" aria-label="My Trip sections">
  {sections.map(({id,label,to,Icon})=><Link key={id} to={to} aria-current={active===id?'page':undefined}><Icon aria-hidden="true"/><strong>{label}</strong></Link>)}
 </nav>

 <section id="trip-plans" aria-labelledby="trip-plans-title" tabIndex={-1} hidden={active!=='plans'}>
  <section className="ww-trip-start" aria-label="Ways to plan your trip">
   <div className="ww-trip-start-copy"><h2 id="trip-plans-title" className="ww-section-title">{storedPlans.unreadable?'Saved trips':itineraries.length?'Your trips':'Plan your first trip'}</h2><p>{storedPlans.unreadable?'Some plans could not be loaded.':itineraries.length?'Pick up where you left off.':'Pick your dates and places, or ask Pip for ideas.'}</p></div>
   {!storedPlans.unreadable&&activeCount<ACTIVE_JOURNEY_LIMIT&&<div className="ww-trip-start-actions"><Link to="/trip#trip-starter" className="ww-link-button" aria-controls="trip-starter" aria-expanded={route.hash==='#trip-starter'}>Make a trip</Link><button type="button" className="ww-secondary" onClick={event=>window.dispatchEvent(new CustomEvent('pip-open',{detail:{intent:'plan-new-trip',trigger:event.currentTarget}}))}>Ask Pip to plan</button></div>}
  </section>
  {storedPlans.unreadable&&<p role="alert">This browser couldn’t read all saved trips. Nothing was deleted. Check the original browser and website address before clearing or restoring any data.</p>}
  {active==='plans'&&activeCount===0&&<figure className="ww-trip-companions" aria-label="Two travel stories, one companion">
   <div className="ww-companion-art"><PublicArtwork src="/guide/my-trip-companions.webp" alt="Two separate travel scenes: a woman raises her camera at an old-city viewpoint on the left and a man looks over the coast on the right" width={1600} height={600} loading="lazy" decoding="async"/>
</div><figcaption>Different journeys. One little travel companion.</figcaption>
  </figure>}
  <StarterTrip key={(discoveryStart?route.key:'manual')+':'+starterVersion} currency={currencyReady?currency:''} savedPlans={itineraries} activeLimitReached={activeCount>=ACTIVE_JOURNEY_LIMIT} onCancel={()=>setStarterVersion(value=>value+1)}/>
  {itineraries.length>0&&<TripPlanList plans={itineraries} dateAt={tripDate} now={journeyNow}/>}
  <PipDraftList/>
  <TripHistoryInsights plans={itineraries}/>

 </section>
 {active==='account'&&<section ref={syncSection} id="trip-sync" tabIndex={-1} className="ww-panel ww-trip-panel ww-account-view" aria-labelledby="trip-account-title">
  <h2 id="trip-account-title" className="ww-section-title">My Account / Sync</h2>
  <div className="ww-trip-sync-anchor">
   {tripSyncEnabled?<Suspense fallback={<p className="ww-balance ww-small" role="status">Opening trip sync…</p>}><TripSync itineraries={itineraries} signInRequest={signInRequest}/></Suspense>:
    <div className="ww-sync-unavailable" aria-label="Cloud status">
     <dl className="ww-sync-summary"><div><dt>Account</dt><dd>Not connected in this build</dd></div><div><dt>Data location</dt><dd>This device</dd></div><div><dt>Cloud connection</dt><dd>Unavailable</dd></div></dl>
     <p className="ww-balance ww-small">Email sign-in and cloud sync are unavailable in this build. You can still use your local trips and download an offline plan from My Itinerary.</p>
    </div>}
  </div>
  <p className="ww-small">Trips and spending stay on this device unless you explicitly copy or back them up.</p>
  <p><Link to="/privacy">Download a local device copy</Link></p>
 </section>}
 <div className="ww-trip-favorites-view" hidden={active!=='favorites'}>
  <TripFavorites active={active==='favorites'} places={trip.saved} onRemove={id=>setTrip(t=>removeSaved(t,id))}/>
 </div>
 <section id="trip-spending" aria-labelledby="trip-spending-title" tabIndex={-1} hidden={active!=='spending'}>
  <div className="ww-trip-spending-heading"><div><h2 id="trip-spending-title" className="ww-section-title">Budget &amp; spending</h2><p className="ww-small">All your recorded payments, whether linked to a trip or not.</p></div><div className="ww-trip-actions"><Link to={{hash:'#trip-log',search:logSearch.toString()}} className="ww-link-button" aria-label="Log an expense">Log a payment ↓</Link></div></div>
 <nav className="ww-view-tabs ww-spending-view-nav" aria-label="Daily Spending views">
  {spendingTabs.map(([key,label])=><Link key={key} to={spendingTo(key)} state={{spendingViewSwitch:true}} aria-current={spendingView===key?'page':undefined}>{label}</Link>)}
 </nav>
 <SpendingSummary trip={trip} daily={dailyTotals} month={spendingToday.slice(0,7)} today={spendingToday} limitStatus={trackerReady?{currency:trackerCurrency,remaining,planned:limit,spent}:undefined}/>
 <div className="ww-spending-record-view" hidden={spendingView!=='record'}>
 <div className="ww-trip-calendar-column"><SpendingCalendar trip={trip} daily={dailyTotals} month={spendingMonth} today={spendingToday} onMonthChange={setSpendingMonth} itineraries={itineraries} selectedDay={day} onSelectDay={selectDay} onUpdateExpense={(next,reviewed)=>changeExpense(reviewed,next)} onDeleteExpense={reviewed=>changeExpense(reviewed,null)}/><TripDayLinks plans={itineraries} selectedDate={day}/>
 </div>
 <section className="ww-panel ww-trip-panel ww-daily-log" aria-label="Daily log">
 {canChooseExpenseCurrency&&<dialog className="ww-panel ww-spending-currency-reminder" ref={currencyDialog} aria-label="Travel-day currency reminder" onClose={dismissCurrencyReminder}>
  <h3>More than one currency on {day}</h3>
  <p>Your plans include {suggestions.map(item=>item.names.join(', ')+' ('+item.code+')').join(' and ')}. If you’ll need cash, check what to exchange before you travel.</p>
  <p>Which currency did you pay in for this expense?</p>
  <div className="ww-trip-actions">{suggestions.map(row=><button key={row.code} type="button" onClick={()=>{
   choosePayment(row.code);currencyDialog.current?.close();
  }}>{row.code} · {row.names.join(', ')}</button>)}
  <button type="button" className="ww-secondary" onClick={()=>currencyDialog.current?.close()}>Choose later</button></div>
 </dialog>}
  <header className="ww-daily-log-header"><h2 id="trip-log" tabIndex={-1} ref={logHeading}>Daily log</h2><p className="ww-small">{futureLogDay?'What are you planning to spend?':'What did you pay on this day?'}</p></header>
  <label className="ww-daily-log-date"><FiCalendar aria-hidden="true"/> Date <input ref={logDateInput} aria-label="Log date" aria-invalid={!!dateError} aria-describedby={dateError?"log-date-error":futureLogDay?"log-future-date":undefined} type="date" value={day} onChange={e=>selectDay(e.target.value)} required/></label>
  {dateError&&<small id="log-date-error" role="alert" className="ww-daily-log-date-error">{dateError}</small>}
  {futureLogDay&&<p id="log-future-date" className="ww-small ww-daily-log-future" role="status">Future expenses are saved as planned, not paid. You can edit them and mark them paid later.</p>}

  <div className="ww-daily-log-expenses" aria-labelledby="ww-daily-log-expenses-title">
   <div className="ww-daily-log-expense-heading">
    <h3 id="ww-daily-log-expenses-title" className="ww-card-title">Log spending</h3>
    <button type="button" className="ww-secondary" onClick={useLocalCurrency}>Use local currency</button>
   </div>
   {locationNote&&<p className="ww-small" role="status">{locationNote}</p>}
   <form noValidate onSubmit={addExpense} className="ww-trip-form ww-daily-expense-form" aria-label="Log an expense">
    <label>Amount{paidReady?` (${paidCurrency})`:null} <input ref={expenseAmountInput} aria-label="Expense amount" aria-invalid={!!expenseError} aria-describedby={expenseError?"expense-error":undefined} inputMode="decimal" value={amount} onChange={e=>changeAmount((e.target.value as ExpenseCategory),setAmount,setExpenseInputError,paidCurrency)} placeholder={paidCurrency==='JPY'?'e.g. 1500':'e.g. 15'} required/>{expenseError&&<small id="expense-error" role="alert" style={{color:"#a32b24"}}>{expenseError}</small>}</label>
    <label>Payment currency <select ref={paidInput} aria-label="Expense currency" required aria-invalid={!!paidError} aria-describedby="expense-payment-hint" value={paidCurrency} onChange={event=>choosePayment(event.target.value)}>
     <option value="" disabled>Choose currency</option>
     {suggestions.length>0&&<optgroup label="Suggested for this date">{suggestions.map(row=><option key={row.code} value={row.code}>{row.code} · {row.names.join(', ')}</option>)}</optgroup>}
     <optgroup label={suggestions.length?'Other currencies':'Currencies'}>{CURRENCIES.filter(code=>!suggestions.some(row=>row.code===code)).map(code=><option key={code}>{code}</option>)}</optgroup>
    </select><small id="expense-payment-hint" role={paidError?"alert":undefined}>{paidError||(futureLogDay?"Choose the currency you expect to pay in.":"Use the currency on your receipt.")}</small></label>
    {canChooseExpenseCurrency&&!paidReady&&<p className="ww-paid-currency-help"><button type="button" className="ww-secondary" aria-haspopup="dialog" onClick={()=>currencyDialog.current?.showModal()}>See the currencies for this day</button></p>}
    <label>Category <select aria-label="Expense category" value={category} onChange={e=>{setCategory((e.target.value as ExpenseCategory));setDetail('');setMessage('');}}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label>
    {needsTripChoice&&receiptTripPicker}
    <details className="ww-receipt-details" open={receiptDetailsOpen} onToggle={e=>setReceiptDetailsOpen(e.currentTarget.open)}>
     <summary>Receipt details <span className="ww-receipt-attribution">{needsTripChoice?'Optional notes':expensePlanId?(itineraries.find(plan=>plan.id===expensePlanId)?.name||'Linked trip'):itineraries.length?'Everyday spending':'Recorded as everyday spending.'}</span></summary>
     <div className="ww-receipt-detail-fields">
    {!needsTripChoice&&receiptTripPicker}
    <label className="ww-daily-field-wide">What did you buy? (optional) <input aria-label="Purchase name" value={purchaseName} maxLength={100} placeholder="e.g. Walking shoes" onChange={e=>{setPurchaseName(e.target.value);setMessage('');}}/></label>
    <label>Expense type (optional) <select aria-label="Expense type" value={detail} onChange={e=>{setDetail((e.target.value as ExpenseCategory));setMessage('');}}><option value="">Default · {expenseTypeName(category,'')}</option>{EXPENSE_TYPES[category].map(t=><option key={t}>{t}</option>)}</select><small>Used as the name if you leave it blank.</small></label>
     </div>
    </details>
    <div className="ww-expense-submit"><button disabled={storageReadError}>{futureLogDay?'Add planned expense':'Add expense'}</button><p role="status" className="ww-small">{message}</p></div>
   </form>
  </div>
  <section className="ww-spending-limit-panel" aria-labelledby="spending-limit-title">
   <div className="ww-spending-limit-head"><h3 id="spending-limit-title" className="ww-card-title">Spending limit</h3>
    {!limitOpen&&<button ref={limitToggle} type="button" className="ww-secondary" disabled={!trackerReady||storageReadError} onClick={editLimit}>{limit?'Edit':'Set limit'}</button>}
   </div>
   <div className="ww-trip-form ww-spending-currency"><label>Limit currency <select aria-label="Budget currency" value={trackerCurrency} onChange={e=>{selectTracker(e.target.value);setLimitMessage('');}}><option value="" disabled>Choose currency</option>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></label></div>
   {limitOpen&&<form noValidate onSubmit={saveBudget} className="ww-trip-form" aria-label="Edit spending limit">
    <label>Spending limit{trackerReady?` (${trackerCurrency})`:null} <input ref={limitInput} aria-label="Spending limit" disabled={!trackerReady} aria-invalid={!!budgetError} aria-describedby={budgetError?"budget-error":undefined} inputMode="decimal" value={budget} onChange={e=>{setLimitMessage('');if(limitReview.current[trackerCurrency]===undefined)limitReview.current[trackerCurrency]=limit;changeAmount((e.target.value as ExpenseCategory),v=>setDrafts(d=>({...d,[trackerCurrency]:v})),setBudgetInputError,trackerCurrency);}} placeholder={trackerCurrency==='JPY'?'e.g. 50000':'e.g. 500'} required/>{budgetError&&<small id="budget-error" role="alert" style={{color:"#a32b24"}}>{budgetError}</small>}</label>
    <div className="ww-expense-submit"><button className="ww-secondary" disabled={!trackerReady||storageReadError}>Save</button><button type="button" className="ww-secondary" onClick={()=>{setDrafts(previous=>Object.fromEntries(Object.entries(previous).filter(([code])=>code!==trackerCurrency)));setLimitMessage('');closeLimit();}}>Cancel</button></div>
   </form>}
   <div className="ww-budget-total" data-over-limit={overLimit}>
    <p>Recorded spending <b>{trackerReady?money(spent,trackerCurrency):'—'}</b></p>
    <div role="status">
     {overLimit
      ? <p className="ww-limit-warning"><FiAlertCircle aria-hidden="true" focusable="false"/><span>Over limit by <b>{money(-remaining,trackerCurrency)}</b></span></p>
      : <p>{trackerReady&&limit?'Remaining':'No limit set'} {trackerReady&&limit>0&&<b>{money(remaining,trackerCurrency)}</b>}</p>}
    </div>
    {trackerReady&&limit>0&&<progress value={Math.min(spent,limit)} max={limit} aria-label="Spending limit used"/>}
   </div>
   {limitMessage&&<p role="status" className="ww-small">{limitMessage}</p>}
   <Link to="/currency" className="ww-small ww-spending-exchange">Check exchange rates</Link>
  </section>
 </section>

 </div>
 <div className="ww-spending-tab-panel" hidden={spendingView!=='insights'}>
  <SpendingInsights plans={itineraries} expenses={trip.expenses} preferredCurrency={trackerCurrency}/>
 </div>
 <div className="ww-spending-tab-panel" hidden={spendingView!=='reports'}>
  <SpendingReports plans={itineraries} expenses={trip.expenses} selectedDay={day}/>
 </div>
 <div className="ww-spending-tab-panel" hidden={spendingView!=='budgets'}>
  <TripBudget plans={itineraries} requestedPlan={requestedPlan} expenses={trip.expenses} comparisonCurrency={trackerCurrency}/>
  {itineraries.length>0&&<TripBudgetComparison plans={itineraries} expenses={trip.expenses} preferredCurrency={trackerCurrency}/>}
 </div>
 </section>
 {storageError&&<p role="alert">{storageReadError?'This browser could not read the saved favorites and spending data. The original copy has been kept; saving these changes is paused.':'Your browser could not save changes. Keep this page open or allow browser storage.'}</p>}</div></main>;
}
