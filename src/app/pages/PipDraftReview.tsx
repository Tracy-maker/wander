import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import BudgetScopeEditor from '../components/BudgetScopeEditor';
import StructuredTripBudget from '../components/StructuredTripBudget';
import TripPlanningEstimates from '../components/TripPlanningEstimates';
import BudgetCurrencyProjection,{useBudgetCurrencyQuote} from '../components/BudgetCurrencyProjection';
import {budgetModeLabels} from '../../utils/budgetAllocation';
import {assertActiveJourneySpace} from '../../utils/journeyCapacity';
import {CitySearchInput,citySuggestionLabel} from '../components/CitySearchInput';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Link,useLocation,useNavigate,useParams} from 'react-router-dom';
import ServiceNotice from '../components/ServiceNotice';
import PipFillTrip from '../components/PipFillTrip';
import {BudgetForm,TransportNoteField} from '../components/ItineraryControls';
import TripDateOverlapNotice from '../components/TripDateOverlapNotice';
import TripPartyPicker from '../components/TripPartyPicker';
import TripWeatherNotice,{useTripForecast} from '../components/TripWeatherNotice';
import {tripWeatherByDate} from '../../utils/tripWeather';
import PipTripQuestions from '../components/TravelBuddy/PipTripQuestions';
import PipDraftStops from '../components/TravelBuddy/PipDraftStops';
import {useTrip} from '../components/TripContext';
import {countUsage} from '../../utils/localUsage';
import {destinationSavedPlaces,exactDestinationCity,isSavedTripCity,resolveSavedTripCity,tripCityFormatHint,tripCityLabel} from '../../utils/itineraryDestination';
import type {EventCity} from '../../utils/eventCities.mjs';
import {matchDraftStopFavorites,saveConfirmedStopFavorites} from '../../utils/itineraryFavorites';
import {applyTripFill} from '../../utils/pipFillTrip';
import {DeviceTripLimitError,localDate,pipTripLimitMessage,saveItinerary,tripDate} from '../../utils/pipItinerary.mjs';
import type {EditableItinerary} from '../../utils/pipItinerary.mjs';
import {editPipDraftStop,type DraftStopAction} from '../../utils/pipDraftEdits';
import {keepPipDraft,pipDraftsChanged,readPipDraft,removePipDraft,type PipDraftTimingReview} from '../../utils/pipDraftReview';
import {initialDraftTiming,initialDraftTimingBasis,type InitialDraftTiming} from '../../utils/pipInitialDraftTiming';
import {destinationClock} from '../components/TripAdjustment';
import {itineraryDisplayTitle} from '../../utils/itineraryDisplayTitle';
import {reviewedTripOverlapKey,savedTripDateOverlaps} from '../../utils/tripArrival';
import {perPersonBudget,tripTravelerCount} from '../../utils/tripParty';
import './pip-draft-review.css';

import ItineraryDayMap from '../components/ItineraryDayMap';

export default function PipDraftReview(){
 const {id=''}=useParams();
 return <Review key={id} id={id}/>;
}

function Review({id}:{id:string}){
 const localStorage=workspaceLocalStorage();
 const {trip,setTrip}=useTrip(),navigate=useNavigate(),saving=useRef(false),heading=useRef<HTMLHeadingElement>(null);
 const reviewContext=useRef<{basis:string;signature:string}|null>(null);
 const [needsTravelReview,setNeedsTravelReview]=useState(false);
 const location=useLocation();
 const [startAutomatic,setStartAutomatic]=useState(Boolean(location.state?.autoGenerateGuided));
 useEffect(()=>{if(location.state?.autoGenerateGuided)navigate(location.pathname+location.search+location.hash,{replace:true,state:null,preventScrollReset:true});},[]);
 const [routeDay,setRouteDay]=useState<number|null>(null);
 const [reviewedTiming,setReviewedTiming]=useState<InitialDraftTiming|null>(null);
 const [draft,setDraft]=useState(()=>readPipDraft(id,localStorage)),[country,setCountry]=useState('');
 // Keep this field mounted after it saves on blur. Otherwise it shifts the Save
 // button between pointer-down and click, and the first click can be lost.
 const [unqualifiedDestination,setUnqualifiedDestination]=useState(()=>draft&&!tripCityLabel(draft.plan.destination)?draft.plan.destination:'');
 const [originInput,setOriginInput]=useState<string|null>(null);
 const [originCity,setOriginCity]=useState<EventCity|null>(null);
 const [error,setError]=useState(''),[status,setStatus]=useState(''),[adjustDates,setAdjustDates]=useState(false),[discard,setDiscard]=useState(false);
 const discardTrigger=useRef<HTMLButtonElement>(null),keepDraftButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(discard)keepDraftButton.current?.focus();},[discard]);
 function cancelDiscard(){setDiscard(false);requestAnimationFrame(()=>discardTrigger.current?.focus());}
 const destination=unqualifiedDestination?tripCityLabel(unqualifiedDestination+', '+country):tripCityLabel(draft?.plan.destination||'');
 const [lookup,setLookup]=useState<{label:string;city:Awaited<ReturnType<typeof resolveSavedTripCity>>}|null>(null);
 const [lookupAgain,retryLookup]=useState(0);
 const candidateCity=draft?.plan.destinationCity;
 const catalogCity=candidateCity&&isSavedTripCity(destination,candidateCity)?candidateCity:exactDestinationCity(destination);
 const weatherCity=catalogCity||(lookup?.label===destination?lookup.city:null);
 useEffect(()=>{
  if(!destination||catalogCity)return;
  const ctrl=new AbortController();
  void resolveSavedTripCity(destination,ctrl.signal).then(city=>{if(!ctrl.signal.aborted)setLookup({label:destination,city});})
   .catch(()=>{if(!ctrl.signal.aborted)setLookup({label:destination,city:null});});
  return()=>ctrl.abort();
 },[destination,catalogCity,lookupAgain]);
 const budgetQuote=useBudgetCurrencyQuote({amount:draft?.plan.budget??0,currency:draft?.plan.currency??'AUD',destination:destination||draft?.plan.destination||'',country:weatherCity?.country});
 const draftDates=draft?.plan.days.map((_,i)=>tripDate(draft.plan.startDate,i))||[];
 const forecast=useTripForecast(weatherCity,draftDates[0]||'',draftDates.at(-1)||'');
 const risks=weatherCity&&forecast?tripWeatherByDate(weatherCity,draftDates,forecast.forecast):null;
 useEffect(()=>{
  const refresh=()=>setDraft(readPipDraft(id,localStorage));
  window.addEventListener(pipDraftsChanged,refresh);window.addEventListener('storage',refresh);
  return()=>{window.removeEventListener(pipDraftsChanged,refresh);window.removeEventListener('storage',refresh);};
 },[id]);
 useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
 const timing=useMemo(()=>{
  if(draft?.kind!=='chat'||!weatherCity?.zone||draft.timingReview?.reviewed)return null;
  try{
   const {date:localToday,minute:localMinute}=destinationClock(weatherCity.zone);
   return initialDraftTiming(draft,{city:weatherCity,localToday,localMinute});
  }catch{return null;}
 },[draft,weatherCity]);
 if(!draft)return <main className="ww-page"><div className="ww-shell"><h1 ref={heading} tabIndex={-1}>Trip draft unavailable</h1><p>This draft may have been saved or discarded, or stored in another browser. Your saved trips are separate.</p><Link to="/trip#trip-plans">Back to My Trip</Link></div></main>;
 const plan=draft.plan,kind=draft.kind,preferences=draft.preferences;
 // Chat results can propose places, not the traveler's departure. Existing
 // guided drafts already record the answer to an explicit departure question.
 const originValue=originInput??(kind==='guided'?plan.departureCity||'':draft.confirmedOrigin||'');
 const departureCity=tripCityLabel(originValue);
 const city=weatherCity;
 const routeDayPlan=routeDay===null?null:plan.days[routeDay];
 const hasActivity=(day:typeof plan.days[number])=>day.items.some(item=>item.place||! /^(?:(?:breakfast|lunch|dinner|meal|morning|late morning|afternoon|late afternoon|evening)(?:\s+(?:break|free time)|\s*·\s*.*(?:place to choose|venue to confirm))?|free time|open time|arrival day)$/iu.test(item.title.trim()));
 const hasNamedActivity=plan.days.some(hasActivity);
 const openDays=plan.days.flatMap((day,index)=>!day.items.some(item=>item.place)?[index+1]:[]);
 const needsManualSave=!hasNamedActivity;
 const places=destinationSavedPlaces(city,trip.saved);
 const confirmedDeparture=originCity&&isSavedTripCity(departureCity,originCity)?originCity:plan.departureLocation&&isSavedTripCity(departureCity,plan.departureLocation)?plan.departureLocation:exactDestinationCity(departureCity)??undefined;
 const itinerary={...plan,departureCity,departureLocation:confirmedDeparture,destination:destination||plan.destination,destinationCity:city&&isSavedTripCity(destination||plan.destination,city)?city:plan.destinationCity};
 // Matching favorites retains the existing stable local identifiers.
 const matched=(kind==='chat'?matchDraftStopFavorites({...itinerary,conversation:[]},places):{...itinerary,conversation:[]}) as EditableItinerary;
 const overlaps=destination?savedTripDateOverlaps(localStorage,itinerary,true):[];
 const reviewBasis=JSON.stringify([destination,plan.startDate,plan.days.length,plan.arrival??null]);
 if(destination&&reviewContext.current?.basis!==reviewBasis){
  try{reviewContext.current={basis:reviewBasis,signature:reviewedTripOverlapKey(localStorage,itinerary)};}
  catch{/* Final save will explain unreadable trip data, without losing this draft. */}
 }
 // Chat drafts did not ask about arrivals; require review even for a shared boundary.
 const dateConflict=overlaps.some(item=>!item.sameCity&&(kind==='chat'||!item.canShareBoundary));
 const perPerson=perPersonBudget(itinerary);
 function sameReviewedPlan(latest:EditableItinerary){
  // The country input persists on blur without remounting the save button.
  // Allow only that exact label qualification; all other concurrent edits
  // must be reviewed again rather than overwritten by a stale full draft.
  return JSON.stringify(latest)===JSON.stringify(plan)||Boolean(destination&&latest.destination===destination&&JSON.stringify({...latest,destination:plan.destination})===JSON.stringify(plan));
 }
 function update(next:EditableItinerary,message='',timingReview?:PipDraftTimingReview){
  try{
   const latest=readPipDraft(id,localStorage);
   if(!latest||!sameReviewedPlan(latest.plan))throw Error('This draft changed. Review the latest version before editing.');
   setDraft(keepPipDraft({...next,destination:destination||next.destination,destinationCity:city&&isSavedTripCity(destination||next.destination,city)?city:next.destinationCity},kind,preferences,id,true,localStorage,undefined,timingReview));setError('');setStatus(message);return true;}
  catch(e){setError(e instanceof Error?e.message:'Could not update this draft.');return false;}
 }
 function confirmTiming(useSuggested:boolean){
  const chosen=reviewedTiming?.basis===timing?.basis?reviewedTiming:timing;
  if(!chosen||!chosen.changed)return;
  const latest=readPipDraft(id,localStorage);
  if(!latest||initialDraftTimingBasis(latest)!==chosen.basis){setError('This draft changed. Review the latest timing before applying.');return;}
  const next=useSuggested?chosen.plan:plan;
  const ids=next.days.flatMap(day=>day.items.map(stop=>stop.id));
  if(update(next,useSuggested?'Suggested visit times applied to this draft. Your saved trips have not changed.':'Original visit times kept. Check travel and venue hours before you leave.',{protectedIds:ids,reviewed:true})){
   setReviewedTiming(null);setRouteDay(null);
  }
 }
 function changeDraftStop(action:DraftStopAction){
  try{
   const current=readPipDraft(id,localStorage);
   if(!current||JSON.stringify(current.plan.days)!==JSON.stringify(plan.days))throw Error('This draft changed. Reload it before editing its stops.');
   const next=editPipDraftStop(current.plan,action);
   if(!update(next,'Draft updated. Your saved journeys have not changed.'))return false;
   setRouteDay(null);return true;
  }catch(e){setError(e instanceof Error?e.message:'Could not edit this stop.');return false;}
 }
 function rememberOrigin(value:string,selected?:EventCity|null){
  const label=tripCityLabel(value);
  if(!label)return;
  try{
   const current=readPipDraft(id,localStorage);
   if(!current||!sameReviewedPlan(current.plan))throw Error('This draft changed. Review the latest version before editing.');
   const matched=selected&&isSavedTripCity(label,selected)?selected:
    current.plan.departureLocation&&isSavedTripCity(label,current.plan.departureLocation)?current.plan.departureLocation:exactDestinationCity(label)??undefined;
   if(current.confirmedOrigin===label&&current.plan.departureCity===label&&JSON.stringify(current.plan.departureLocation)===JSON.stringify(matched))return;
   // Only the traveler-confirmed departure may be retained. A model-proposed
   // origin or a mismatched old city identity cannot become the saved origin.
   const kept=keepPipDraft({...current.plan,departureCity:label,departureLocation:matched},current.kind,current.preferences,id,false,localStorage,label);
   setDraft(kept);
  }catch(e){setError(e instanceof Error?e.message:'Could not keep this departure in the draft.');}
 }
 function rememberCountry(){
  if(!destination||!draft)return;
  try{
   // Country already renders from the field's state. Persist it without
   // broadcasting a draft refresh during the click that blurred the input.
   const current=readPipDraft(id,localStorage);
   if(!current||current.plan.destination===destination)return;
   const stored=keepPipDraft({...current.plan,destination},current.kind,current.preferences,id,false,localStorage);
   if(!stored.persistent)setDraft(stored);
  }catch{
   // The draft is still in view and explicit Save handles storage errors.
  }
 }
 function save(manual=false){
  if(saving.current||!destination||!departureCity||needsManualSave&&!manual||timing?.needsReview)return;
  try{
   if(reviewedTripOverlapKey(localStorage,itinerary)!==reviewContext.current?.signature){
    setNeedsTravelReview(true);setError('Other saved trips changed on these dates. Check the updated dates before saving.');return;
   }
  }catch(e){setError(e instanceof Error?e.message:'Could not check the other trips.');return;}
  if(savedTripDateOverlaps(localStorage,itinerary).some(item=>kind==='chat'||!item.canShareBoundary)){
   setError('These dates overlap another city. Review your travel dates before saving.');return;
  }
  saving.current=true;setError('');
  try{
   assertActiveJourneySpace(localStorage,{draft:true});
   const latest=readPipDraft(id,localStorage);
   if(!latest||!sameReviewedPlan(latest.plan))throw Error('This draft changed on this device. Review the latest version before saving.');
   const saved=saveItinerary(localStorage,manual?{...matched,source:'manual'}:matched,{allowConfirmedPlaces:true,reviewedDraft:true});
   if(kind==='chat')try{setTrip(t=>saveConfirmedStopFavorites(t,saved.days.flatMap(day=>day.items),saved.destination));}catch{/* Trip already saved. */}
   removePipDraft(id,localStorage);countUsage('pip_plan_saved');
   navigate('/trip/pip/'+encodeURIComponent(saved.id),{replace:true,state:{justSavedTrip:saved.id}});
  }catch(e){
   saving.current=false;setError(e instanceof DeviceTripLimitError?pipTripLimitMessage(e,{draft:true}):e instanceof Error?e.message:'This draft could not be saved.');
  }
 }
 return <main className="ww-page ww-pip-review-page" data-fieldnotes="draft"><div className="ww-shell">
  <nav aria-label="Trip navigation"><Link to="/trip#trip-plans">← My Trip</Link></nav>
  <header className="ww-heading"><div><span className="ww-kicker">MY TRIP · DRAFT</span><h1 ref={heading} tabIndex={-1}>Review your trip</h1><p>{draft.persistent?'This draft stays in My Trip on this device. It won’t become a saved trip until you confirm.':'This browser couldn’t store the draft. It is still open in this tab. Do not refresh or close the tab until you save it.'}</p></div></header>
  {!!risks?.size&&weatherCity&&<section aria-label="Forecast for this draft">
   {[...risks].map(([date,risk])=><TripWeatherNotice key={date} city={weatherCity.name.split(',')[0]} date={date} risk={risk}/>)}
   <p className="ww-small">Stops already in your draft have not changed. Review them before saving.</p>
  </section>}
  <section className="ww-panel ww-trip-panel ww-pip-review-summary" aria-label="Trip draft">
   <h2>{destination||plan.destination}</h2>
   <p>{plan.startDate}{plan.days.length>1?' to '+tripDate(plan.startDate,plan.days.length-1):''} · {plan.days.length} {plan.days.length===1?'day':'days'}</p>
   {kind==='chat'&&<p className="ww-small">Confirm the dates, group size and suggested stops before saving. AI suggestions are not verified bookings, opening hours, prices or routes.</p>}
   {preferences?.accessibility&&<p className="ww-small">Step-free access requested. Accessibility is not verified; check venue entrances and transport before travel.</p>}
   {preferences?.sightInterests&&<p className="ww-small">Interests: {preferences.sightInterests.join(' · ')}</p>}
   {kind==='guided'&&tripCityLabel(plan.departureCity||'')?<p>From: {originValue}</p>:<div>
    <label htmlFor="pip-draft-departure">Departure city</label>
    <CitySearchInput id="pip-draft-departure" value={originValue} onChange={e=>{setOriginCity(null);setOriginInput(e.target.value);}} onCityPick={item=>{const label=citySuggestionLabel(item);setOriginCity(item);setOriginInput(label);rememberOrigin(label,item);}}
     onBlur={()=>{if(departureCity){setOriginInput(departureCity);rememberOrigin(departureCity,originCity);}}} maxLength={100} required placeholder="e.g. Melbourne, Australia" aria-describedby="pip-draft-departure-hint"/>
    <small id="pip-draft-departure-hint">{tripCityFormatHint}</small>
   </div>}
   {plan.arrival?.departureDate&&<p>Depart {plan.arrival.departureDate} · Arrive {plan.arrival.date}</p>}
   {plan.arrival&&<p>{plan.arrival.planThatDay?'Arrival at '+plan.arrival.time+' local time. Pip will suggest one meal and one sight, starting at least one hour later.':'Your arrival day is left open. Pip can suggest stops for the other days.'}</p>}
   {plan.arrival&&overlaps.length>0&&<p>Keep spending in its original currency. Choose the currency when logging an expense on the shared date.</p>}
   {unqualifiedDestination&&<label>Destination country <input value={country} placeholder="e.g. Australia" onChange={e=>setCountry(e.target.value)}
    onBlur={rememberCountry} onKeyDown={e=>{if(e.key==='Enter'&&destination)e.currentTarget.blur();}}/><small>{tripCityFormatHint}</small></label>}
   <TripDateOverlapNotice review overlaps={overlaps}/>
   {needsTravelReview&&!dateConflict&&<button type="button" className="ww-secondary" onClick={()=>{
    try{reviewContext.current={basis:reviewBasis,signature:reviewedTripOverlapKey(localStorage,itinerary)};setNeedsTravelReview(false);setError('');}
    catch(e){setError(e instanceof Error?e.message:'Could not check the other trips.');}
   }}>Confirm updated trip dates</button>}
   {destination&&<button type="button" className="ww-secondary" onClick={()=>setAdjustDates(true)}>{dateConflict?'Review travel day':'Change dates'}</button>}
   {adjustDates&&<div className="ww-pip-review-date-form">
    <p>Stops on unchanged dates are kept when safe. Stops from removed dates or conflicting arrival times stay in a separate draft in My Trip. If you change currency, old estimates stay in that original draft rather than being treated as new-currency prices.</p>
    <PipTripQuestions initialCity={destination} initialDestinationCity={city??plan.destinationCity} initialStart={plan.startDate} initialDays={plan.days.length} fromCityChat replaceDraftId={id} initialDepartureCity={departureCity} initialDepartureLocation={itinerary.departureLocation} initialTravelerCount={tripTravelerCount(plan.travelerCount)} initialPreferences={preferences} initialBudget={plan.budget>0||plan.budgetIntent==='zero'?{amount:plan.budget,currency:plan.currency}:undefined} initialBudgetIntent={plan.budgetIntent} initialCurrency={plan.currency} initialBudgetScope={plan.budgetScope} initialBudgetAllocation={plan.budgetAllocation} initialArrival={plan.arrival} initialTravelNotes={{accommodation:plan.accommodation,transport:plan.transport}} onClose={()=>setAdjustDates(false)} onSave={()=>{setOriginInput(null);setOriginCity(null);reviewContext.current=null;setUnqualifiedDestination('');setCountry('');setNeedsTravelReview(false);setAdjustDates(false);setStatus('Draft dates updated.');}}/>
   </div>}
   <TripPartyPicker count={tripTravelerCount(plan.travelerCount)} onChange={travelerCount=>update({...plan,travelerCount})}/>
   <p>{perPerson?'Group budget':'Budget'}: {plan.budgetIntent==='free'?'Free activities only':plan.budgetIntent==='later'||!plan.budget&&plan.budgetIntent!=='zero'?'Decide later':plan.currency+' '+plan.budget}{kind==='chat'?' planned budget':''}</p>
   {plan.budgetAllocation&&<p className="ww-small">Budget style: {budgetModeLabels[plan.budgetAllocation.mode]}</p>}
   <BudgetCurrencyProjection amount={plan.budget} currency={plan.currency} destination={destination||plan.destination} country={city?.country} quote={budgetQuote}/>
   {perPerson&&<p className="ww-small">Estimated per person: {perPerson}</p>}

   <details><summary>Edit planned budget</summary>
    <BudgetForm budget={plan.budget} budgetIntent={plan.budgetIntent} currency={plan.currency} onSave={(budget,_reviewed,intent)=>{
     if(!update({...plan,budget,budgetIntent:intent},'Draft budget updated. No actual expense was recorded.'))throw Error('Could not update draft budget.');
    }}/>
    <BudgetScopeEditor key={plan.currency+':'+tripTravelerCount(plan.travelerCount)} scope={plan.budgetScope} currency={plan.currency} party={tripTravelerCount(plan.travelerCount)} onSave={(budgetScope,previous)=>{
     const latest=readPipDraft(id,localStorage);
     return Boolean(latest&&JSON.stringify(latest.plan.budgetScope??null)===previous&&latest.plan.currency===plan.currency&&latest.plan.budget===plan.budget&&(latest.plan.travelerCount??1)===(plan.travelerCount??1)&&update({...latest.plan,budgetScope},'Draft budget scope updated. No payment or activity was changed.'));
    }}/>
   </details>
   <details>
    <summary>Travel notes (optional)</summary>
    <label>Accommodation or area <input maxLength={200} value={plan.accommodation} onChange={e=>update({...plan,accommodation:e.target.value})} placeholder="Hotel or neighbourhood"/></label>
    <TransportNoteField value={plan.transport} onChange={e=>update({...plan,transport:e.target.value})} placeholder="e.g. Flight, then metro"/>
    <p className="ww-small">Notes stay in the draft on this device; they are not sent to a model from this form. They do not verify accommodation availability, location or travel times.</p>
   </details>
  </section>
  {kind==='guided'&&!dateConflict&&!adjustDates&&destination&&!city&&<section className="ww-panel ww-trip-panel" aria-label="Plan with Pip">
   <p role="status">{lookup?.label===destination?'Pip couldn’t verify this destination for place suggestions. You can retry or keep the dates as a draft.':'Finding your destination for Pip’s place suggestions…'}</p>
   {lookup?.label===destination&&<button type="button" className="ww-secondary" onClick={()=>{setLookup(null);retryLookup(n=>n+1);}}>Retry destination lookup</button>}
  </section>}
  {!dateConflict&&!adjustDates&&city&&<PipFillTrip plan={{...plan,id,destination:destination||plan.destination,destinationCity:city}} city={city} places={places} notBefore={localDate()} explore={null} dayIndex={0} draftOnly requireNamedStop autoOpen={startAutomatic&&kind==='guided'&&needsManualSave} autoGenerateOnOpen={startAutomatic} onClose={()=>setStartAutomatic(false)} autoDraftOnOpen={kind==='guided'&&needsManualSave} preferences={preferences}
   onApply={(snapshot,slots)=>{try{return update({...plan,days:applyTripFill({...plan,id,destination:destination||plan.destination,destinationCity:city},snapshot,slots)},'Stops added to the draft. Nothing is saved until you choose Save to My Trip.');}
    catch(e){setError(e instanceof Error?e.message:'The draft changed. Try again.');return false;}}}/>}
   {kind==='chat'&&timing?.changed&&<section className="ww-panel ww-trip-panel" aria-label="Review draft timing">
    <h3>Check suggested visit times</h3>
    <p>{timing.needsReview?'Some generated visit times may not fit the day. Choose a reviewed timing option before saving.':'Pip can offer a more practical draft with estimated visit durations and travel buffers.'}</p>
    <p className="ww-small">These are planning suggestions, not verified opening hours or travel times. Bookings, events and edited stops stay unchanged. Every visit stays in your draft.</p>
    {!reviewedTiming||reviewedTiming.basis!==timing.basis?<div className="ww-trip-actions"><button type="button" onClick={()=>setReviewedTiming(timing)}>Review suggested timing</button><button type="button" className="ww-secondary" onClick={()=>confirmTiming(false)}>Keep original times</button></div>:<>
     {reviewedTiming.days.filter(row=>JSON.stringify(plan.days.find(d=>d.id===row.dayId)?.items)!==JSON.stringify(reviewedTiming.plan.days.find(d=>d.id===row.dayId)?.items)).map(row=>{
      const before=plan.days.find(d=>d.id===row.dayId)!,after=reviewedTiming.plan.days.find(d=>d.id===row.dayId)!;
      return <details key={row.dayId} open><summary>Day {plan.days.indexOf(before)+1} · {row.date}</summary>
       <ol>{after.items.map(stop=>{
        const old=before.items.find(item=>item.id===stop.id)!;
        const unplaced=row.draft.unplaced.find(item=>item.id===stop.id);
        const transfer=row.draft.travelBefore[stop.id],hours=row.draft.hours[stop.id];
        return <li key={stop.id}><strong>{itineraryDisplayTitle(stop.title).title}</strong> <span>{old.time||'No time'} → {stop.time||'No suitable time yet'}</span>
         {row.draft.times[stop.id]&&<small> · Estimated visit time{!hours?' · Opening hours unknown':''}</small>}
         {transfer&&<small> · {transfer.minutes} min {transfer.kind==='checked'?'checked walking connection':'planning buffer, travel unverified'}</small>}
         {hours&&<small> · <a href={hours.url} target="_blank" rel="noreferrer">Listed hours {hours.opens}–{hours.closes}</a></small>}
         {unplaced&&!stop.time&&<p className="ww-small">{unplaced.reason} Keep for another day or set a time yourself.</p>}
        </li>;
       })}</ol>
      </details>;
     })}
     <p className="ww-small">Check the proposed order, listed venue hours and travel connections. Visits without suitable times are retained rather than removed.</p>
     <div className="ww-trip-actions"><button type="button" onClick={()=>confirmTiming(true)}>Use suggested visit times</button><button type="button" className="ww-secondary" onClick={()=>confirmTiming(false)}>Keep original times</button><button type="button" className="ww-secondary" onClick={()=>setReviewedTiming(null)}>Close comparison</button></div>
    </>}
   </section>}
  <section className="ww-panel ww-trip-panel" aria-label="Draft itinerary">
   <h2>Draft itinerary</h2>
   <p className="ww-small" role="status">{plan.days.length-openDays.length} of {plan.days.length} days have confirmed map stops.{openDays.length?' Still to review: Day '+openDays.join(', ')+'. You can add more places to this same draft or after saving.':' Review times, prices and routes before travelling.'}</p>
   {kind==='chat'&&!draft.timingReview?.reviewed&&!timing&&<p className="ww-small" role="status">Timing feasibility could not be checked because the destination, time zone or draft data is unavailable. Review the proposed times manually before saving.</p>}
   <PipDraftStops draft={matched} quote={budgetQuote} unverifiedModelSuggestions={kind==='chat'} destinationCity={city} onChange={changeDraftStop} onConfirm={(day,stop,changed)=>update({...plan,days:plan.days.map((value,i)=>i===day?{...value,items:value.items.map((item,j)=>j===stop?{...item,place:changed.place}:item)}:value)})}/>
   {city&&plan.days.some(day=>day.items.length>1)&&<details className="ww-pip-route-review" onToggle={event=>{if(!event.currentTarget.open)setRouteDay(null);}}>
    <summary>Check travel between draft stops</summary>
    <p className="ww-small">Choose a day and check confirmed stops on the map. This does not change or save the draft.</p>
    <label>Day to check <select value={routeDay??''} onChange={event=>setRouteDay(event.target.value===''?null:Number(event.target.value))}>
     <option value="">Select a day</option>
     {plan.days.map((day,i)=><option key={i} value={i} disabled={day.items.length<2}>Day {i+1} · {tripDate(plan.startDate,i)}</option>)}
    </select></label>
    {routeDay!==null&&routeDayPlan&&routeDayPlan.items.length>1&&<div>
     <ItineraryDayMap key={JSON.stringify([destination,plan.startDate,routeDay,routeDayPlan.items.map(({id,time,place})=>[id,time,place?.latitude,place?.longitude])])}
      items={routeDayPlan.items} city={city} destinationName={destination} routeDate={tripDate(plan.startDate,routeDay)} initialView="map">
      {item=><div className="ww-itinerary-stop-content"><strong>{item.title}</strong><p>{item.time}</p></div>}
     </ItineraryDayMap>
    </div>}
   </details>}
  </section>
  <section className="ww-panel ww-trip-panel" aria-label="Draft budget review">
   <details><summary>Review category and daily budget targets</summary>
    <StructuredTripBudget plan={{...plan,id}} expenses={[]} stays={[]} editable={false} quote={budgetQuote}/>
    <TripPlanningEstimates plan={{...plan,id}} stays={[]}/>
   </details>
  </section>
  <section className="ww-panel ww-trip-panel ww-pip-review-actions" aria-label="Draft actions">
   {status&&<p role="status">{status}</p>}
   {error&&<ServiceNotice kind="unavailable" compact title={error} link={{to:'/trip#trip-plans',label:'Manage trips in My Trip'}}/>}
   {discard?<section className="ww-pip-review-discard" aria-label="Discard this draft?" onKeyDown={event=>{if(event.key==='Escape')cancelDiscard();}}>
    <h3>Discard this draft?</h3><p>Your saved trips will not change.</p>
    <div className="ww-pip-review-primary-row">
     <button type="button" ref={keepDraftButton} className="ww-pip-review-secondary" onClick={cancelDiscard}>Keep draft</button>
     <button type="button" className="ww-pip-review-danger" onClick={()=>{removePipDraft(id,localStorage);navigate('/trip#trip-plans',{replace:true});}}>Discard draft</button>
    </div>
   </section>:<>
    <div className="ww-pip-review-primary-row">
     {needsManualSave&&<p role="status">No named activities have been added yet. Ask Pip for suggestions, keep this draft, or save the dates explicitly for manual planning.</p>}
     <button type="button" className="ww-pip-review-save" disabled={!destination||!departureCity||dateConflict||adjustDates||needsTravelReview||!!timing?.needsReview} onClick={()=>save(needsManualSave)}>{needsManualSave?'Save dates for manual planning':'Save to My Trip'}</button>
     <Link className="ww-pip-review-secondary" to="/trip#trip-plans">Back to My Trip</Link>
    </div>
    <p className="ww-small">Saving only adds the plan. Nothing is booked or charged.</p>
    <button type="button" ref={discardTrigger} className="ww-pip-review-discard-link" onClick={()=>setDiscard(true)}>Discard draft</button>
   </>}
  </section>
 </div></main>;
}
