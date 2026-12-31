import {workspaceLocalStorage,workspaceSessionStorage} from '../../utils/deviceWorkspaceScope';
import {activeJourneyLimitMessage,assertActiveJourneySpace} from '../../utils/journeyCapacity';
import {CitySearchInput,citySuggestionLabel} from './CitySearchInput';
import OptionalTripArrival from './OptionalTripArrival';
import type {OptionalArrivalChoice} from './OptionalTripArrival';
import TripTransferDates from './TripTransferDates';
import TripDateOverlapNotice from './TripDateOverlapNotice';
import {countUsage} from '../../utils/localUsage';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {buildStarterItinerary,formatTripCity,inspectSavedItineraries,localDate,MAX_TRIP_DAYS,saveItinerary,tripDate,validDate,validateEditableItinerary,MAX_DAY_STOPS} from '../../utils/pipItinerary.mjs';
import {destinationCountry,destinationSavedPlaces,exactDestinationCity,resolveSavedTripCity,tripCityFormatHint,tripCityLabel} from '../../utils/itineraryDestination';
import BudgetCurrencyProjection from './BudgetCurrencyProjection';
import BudgetCurrencyChoice from './BudgetCurrencyChoice';
import {selectedBudgetCurrency,supportedBudgetCurrency} from '../../utils/budgetCurrencyChoice';
import {validateBudgetScope,type BudgetScope} from '../../utils/budgetScope';
import {budgetModes,budgetModeLabels,defaultWeights,type BudgetMode} from '../../utils/budgetAllocation';
import {currencyDecimals,currencyForCountry} from '../../utils/tripCurrency.mjs';

import {amountError,canPlan,eventDatesLabel} from '../../utils/tripPlan.mjs';
import {coordinate} from '../../utils/mapData.mjs';
import {distanceKm} from '../../utils/discovery.mjs';
import {groupFavoriteCities} from '../../utils/favoriteCities.mjs';
import {favoriteTripEntry} from '../../utils/favoriteTripEntry';
import {fetchLocalEventCity,searchEventCities} from '../../utils/eventCities.mjs';
import type {EventCity} from '../../utils/eventCities.mjs';
import {starterDiscoverPlaces} from '../../utils/starterDiscovery';
import type {StarterDiscoverPlace} from '../../utils/starterDiscovery';
import {useTrip} from './TripContext';
import PipFillTrip from './PipFillTrip';
import TripPartyPicker from './TripPartyPicker';
import {perPersonBudget,tripTravelerCount} from '../../utils/tripParty';
import {applyTripFill} from '../../utils/pipFillTrip';
import {foodPreferences,sightPreferences,paces,type TripPreferences} from '../../utils/pipTripPreferences';
import {discoveryTripActivity,discoveryTripStarter} from '../../utils/discoveryTrip';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import '../pages/trip-itinerary.css';
import {mayTransferFromSavedTrip,mayTransferFromTripPlans,reviewedTripOverlapKey,savedTripDateOverlaps,sharedTripStart,sharedTripStartForPlans,validArrivalTime} from '../../utils/tripArrival';
import type {EditableItinerary,SavedItinerary,TripArrival} from '../../utils/pipItinerary.mjs';
import {readStarterTripDraft,writeStarterTripDraft,starterTripDraftKey,type StarterBudgetChoice as BudgetChoice,type StarterReview as Review} from '../../utils/starterTripDraft';

type Discovery =
 {kind:'idle'|'loading'|'error'|'no-city'} |
 {kind:'cities';cities:EventCity[]} |
 {kind:'places';places:StarterDiscoverPlace[]};

export default function StarterTrip({currency,onCancel,savedPlans,activeLimitReached}: {currency:string;onCancel?:()=>void;savedPlans:readonly SavedItinerary[];activeLimitReached:boolean}){
 const localStorage=workspaceLocalStorage(),sessionStorage=workspaceSessionStorage();
 const navigate=useNavigate(),location=useLocation(),starter=useRef<HTMLElement>(null),title=useRef<HTMLHeadingElement>(null);
 const isOpen=location.hash==='#trip-starter';
 useEffect(()=>{
  if(location.hash!=='#trip-starter'||!starter.current)return;
  title.current?.focus({preventScroll:true});
  starter.current.scrollIntoView({block:'start'});
 },[location.hash,location.key]);
 const favoriteGroup=typeof location.state?.favoriteCityGroup==='string'?location.state.favoriteCityGroup:'';
 const seed=useMemo(()=>discoveryTripStarter(location.state?.discoveryStarter),[location.state]);
 const continueFrom=typeof location.state?.continueFrom==='string'?location.state.continueFrom:'';
 const continuation=useMemo(()=>{
  if(!continueFrom||!isOpen)return '';
  const saved=inspectSavedItineraries();
  const previous=saved.plans.find(plan=>plan.id===continueFrom)?.destination||'';
  return !saved.unreadable&&destinationCountry(previous)?tripCityLabel(previous):'';
 },[continueFrom,isOpen,location.key]);
 const origin=seed?.returnTo||(favoriteGroup?'/trip#trip-favorites':typeof location.state?.fromPlan==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(location.state.fromPlan)?'/trip/pip/'+encodeURIComponent(location.state.fromPlan):'/trip#trip-plans');
 const {trip}=useTrip();
 const draftContext=JSON.stringify([favoriteGroup,continueFrom,seed?.item.id??'',seed?.destination??'',seed?.eventDate??'']);
 const [restoredDraft]=useState(()=>readStarterTripDraft(sessionStorage,draftContext));
 const suppressDraftWrite=useRef(false);
 const [draftStorageError,setDraftStorageError]=useState(false);
 function clearStarterDraft(){suppressDraftWrite.current=true;try{sessionStorage.removeItem(starterTripDraftKey);}catch{/* Saving or cancelling a trip does not depend on session storage. */}}
 const [departureCity,setDepartureCity]=useState(restoredDraft?.departureCity??'');
 const [departureLocation,setDepartureLocation]=useState<EventCity|null>(restoredDraft?.departureLocation??null);
 const [departureStatus,setDepartureStatus]=useState('');
 const departureRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>departureRequest.current?.abort(),[]);
 function cancelDeparture(){departureRequest.current?.abort();departureRequest.current=null;setDepartureStatus('');}
 function locateDeparture(){
  cancelCityResolution();cancelDeparture();
  const ctrl=new AbortController();departureRequest.current=ctrl;
  setDepartureStatus('Finding your departure city…');
  const active=()=>departureRequest.current===ctrl&&!ctrl.signal.aborted;
  const finish=(city?:EventCity|null)=>{
   if(!active())return;
   departureRequest.current=null;
   ctrl.abort(); // clear all timers, and ignore any late native callback
   const cityLabel=tripCityLabel(city?.name||'',city?.country);
   if(cityLabel){setDepartureLocation(city??null);setDepartureCity(cityLabel);setReview(null);setDepartureStatus('Departure city set. You can change it.');}
   else setDepartureStatus('Couldn’t find your city. Enter your departure city.');
  };
  // Some mobile permission prompts never invoke either native callback.
  // The form stays editable and the previous departure remains untouched.
  const deadline=setTimeout(()=>finish(),18000);
  ctrl.signal.addEventListener('abort',()=>clearTimeout(deadline),{once:true});
  try{
   requestDeviceLocation(navigator.geolocation,{enableHighAccuracy:false,timeout:6500,maximumAge:60000},position=>{
    const timer=setTimeout(()=>finish(),7500);
    ctrl.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    void fetchLocalEventCity(position.coords,ctrl.signal).then(finish,()=>finish()).finally(()=>clearTimeout(timer));
   },()=>finish(),active);
  }catch{finish();}
 }
 const [destination,setDestination]=useState(restoredDraft?.destination??(seed?.destination||'')),[error,setError]=useState(''),[days,setDays]=useState(restoredDraft?.days??(seed?'1':'2'));
 const [seedDay,setSeedDay]=useState(restoredDraft?.seedDay??(seed?'1':''));
 const [startDate,setStartDate]=useState(()=>restoredDraft?.startDate??(seed?.eventDate||localDate())),[endDate,setEndDate]=useState(restoredDraft?.endDate??''),[custom,setCustom]=useState(restoredDraft?.custom??false);
 const [optionalArrival,setOptionalArrival]=useState<OptionalArrivalChoice>(restoredDraft?.optionalArrival??{mode:'',time:''});
 const [revisedDates,setRevisedDates]=useState<{destination:string;departure:string;arrival:string}|null>(restoredDraft?.revisedDates??null);
 const [transfer,setTransfer]=useState<{key:string;choice:string;time:string;day:string}>(restoredDraft?.transfer??{key:'',choice:'',time:'',day:''});
 const transferFields=useRef<HTMLFieldSetElement>(null);
 const [budgetChoice,setBudgetChoice]=useState<BudgetChoice>(restoredDraft?.budgetChoice??'later'),[chosenCode,setChosenCode]=useState(restoredDraft?.chosenCode??'');
 const [budgetScope,setBudgetScope]=useState<BudgetScope>(restoredDraft?.budgetScope??{});
 const [budgetMode,setBudgetMode]=useState<BudgetMode>(restoredDraft?.budgetMode??'balanced'),[budgetInput,setBudgetInput]=useState(restoredDraft?.budgetInput??''),[currencyNotice,setCurrencyNotice]=useState('');
 const [travelerCount,setTravelerCount]=useState(restoredDraft?.travelerCount??1);
 const [accommodation,setAccommodation]=useState(restoredDraft?.accommodation??'');
 const [preferences,setPreferences]=useState<TripPreferences>(restoredDraft?.preferences??{food:'',sight:'',pace:'balanced'});
 const [resolvingCity,setResolvingCity]=useState(false);
 const cityRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>cityRequest.current?.abort(),[]);
 function cancelCityResolution(){cityRequest.current?.abort();cityRequest.current=null;setResolvingCity(false);}
 const [chosenDays,setChosenDays]=useState<Record<string,string>>(restoredDraft?.chosenDays??{});
 const [review,setReview]=useState<Review|null>(restoredDraft?.review??null);
 const [saveError,setSaveError]=useState('');
 const saving=useRef(false),saveErrorAlert=useRef<HTMLParagraphElement>(null);
 useEffect(()=>{if(saveError)saveErrorAlert.current?.focus();},[saveError]);
 const [discovery,setDiscovery]=useState<Discovery>(restoredDraft?.discovery??{kind:'idle'});
 const [confirmedCity,setConfirmedCity]=useState<EventCity|null>(restoredDraft?restoredDraft.confirmedCity:seed?.city||null);
 const discoveryRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>discoveryRequest.current?.abort(),[]);
 useEffect(()=>{
  if(isOpen)return;
  // Format manual text only after leaving the visible form. Doing this on
  // blur can shift the suggestion list during a mobile tap. Keep confirmed
  // provider labels and identities exactly as selected.
  if(!departureLocation)setDepartureCity(formatTripCity);
  if(!confirmedCity)setDestination(formatTripCity);
  // My Trip keeps this form mounted when the hash changes. Stop background
  // lookups on navigation without clearing the user's existing form values.
  if(departureRequest.current){departureRequest.current.abort();departureRequest.current=null;setDepartureStatus('');}
  if(cityRequest.current){cityRequest.current.abort();cityRequest.current=null;setResolvingCity(false);}
  if(discoveryRequest.current){discoveryRequest.current.abort();discoveryRequest.current=null;setDiscovery({kind:'idle'});}
 },[isOpen]);
 function clearDiscovery(){
  cancelCityResolution();
  const request=discoveryRequest.current;discoveryRequest.current=null;request?.abort();
  setDiscovery({kind:'idle'});setConfirmedCity(null);
 }

 const reviewTitle=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{
  if(!review)return;
  reviewTitle.current?.focus({preventScroll:true});
  reviewTitle.current?.scrollIntoView({block:'start'});
 },[review]);
 const favoritesEntry=useMemo(()=>favoriteGroup?favoriteTripEntry(groupFavoriteCities(trip.saved).find(group=>group.key===favoriteGroup)):null,[favoriteGroup,trip.saved]);
 const opened=useRef<{key:string;favorites:boolean;continuation:boolean}|null>(null);
 useLayoutEffect(()=>{
  if(!isOpen||opened.current?.key===location.key)return;
  const firstOpen=!opened.current;
  const wasFavorites=opened.current?.favorites,wasContinuation=opened.current?.continuation;
  opened.current={key:location.key,favorites:Boolean(favoriteGroup),continuation:Boolean(continueFrom)};
  if(firstOpen&&restoredDraft?.context===draftContext)return;
  if(continueFrom||wasContinuation){
   cancelDeparture();setDepartureLocation(null);setDepartureCity(continuation);setSeedDay('');
  }
  if(!favoriteGroup&&!wasFavorites&&!continueFrom&&!wasContinuation)return;
  clearDiscovery();setDestination(favoritesEntry?.destination||'');setReview(null);setChosenDays({});setChosenCode('');setBudgetInput('');setCurrencyNotice('');setError('');
 },[isOpen,location.key,favoriteGroup,favoritesEntry,continueFrom,continuation]);
 // Preserve unfinished inputs and an already-reviewed plan on reload in this
 // account's current tab only. An explicit Save or Cancel removes the draft.
 useLayoutEffect(()=>{
  if(!isOpen||suppressDraftWrite.current)return;
  try{
   writeStarterTripDraft(sessionStorage,{context:draftContext,departureCity,departureLocation,destination,confirmedCity,days,seedDay,startDate,endDate,custom,optionalArrival,revisedDates,transfer,budgetChoice,chosenCode,budgetScope,budgetMode,budgetInput,travelerCount,preferences,accommodation,chosenDays,discovery:discovery.kind==='places'?discovery:{kind:'idle'},review});
   setDraftStorageError(false);
  }catch{setDraftStorageError(true);}
 },[isOpen,draftContext,departureCity,departureLocation,destination,confirmedCity,days,seedDay,startDate,endDate,custom,optionalArrival,revisedDates,transfer,budgetChoice,chosenCode,budgetScope,budgetMode,budgetInput,travelerCount,preferences,accommodation,chosenDays,discovery,review]);
 const scopedSeed=seed&&formatTripCity(destination)===seed.destination?seed:null;
 const scopedFavorites=favoritesEntry&&formatTripCity(destination).toLowerCase()===favoritesEntry.destination.toLowerCase();
 const city=useMemo(()=>confirmedCity||exactDestinationCity(destination),[confirmedCity,destination]);
 const checkedDestination=useMemo(()=>tripCityLabel(destination,city?.country||scopedSeed?.location.country),[destination,city?.country,scopedSeed?.location.country]);
 const shared=useMemo(()=>isOpen?sharedTripStartForPlans(savedPlans,checkedDestination,startDate):{cities:[],currencies:[],lastDeparture:''},[isOpen,savedPlans,checkedDestination,startDate]);
 const revised=revisedDates?.destination===checkedDestination&&revisedDates.arrival===startDate?revisedDates:null;
 const canTransfer=useMemo(()=>isOpen&&shared.cities.length>0&&mayTransferFromTripPlans(savedPlans,checkedDestination,startDate),[isOpen,savedPlans,checkedDestination,startDate,shared.cities.length]);
 const conflictContinues=shared.cities.length>0&&!canTransfer;
 const transferKey=JSON.stringify([checkedDestination,startDate,shared.cities]);
 const tripTransfer=transfer.key===transferKey?transfer:{key:transferKey,choice:'',time:'',day:''};
 const code=budgetChoice==='amount'?selectedBudgetCurrency(chosenCode,departureCity):chosenCode||currencyForCountry(city?.country||destinationCountry(destination))||currency||'USD';
 const favoritePlaces=useMemo(()=>(scopedFavorites&&!city?favoritesEntry.places:destinationSavedPlaces(city,scopedFavorites?favoritesEntry.places:trip.saved).filter(place=>place.kind!=='event').flatMap(place=>{
  const point=coordinate(place.latitude,place.longitude);
  return point?[{...place,...point}]:[];
 })).filter(place=>place.id!==scopedSeed?.item.id).slice(0,48),[scopedFavorites,city,favoritesEntry,trip.saved,scopedSeed?.item.id]);
 const found=discovery.kind==='places'?discovery.places:[];
 const suggestions=found.filter(place=>place.id!==scopedSeed?.item.id&&!favoritePlaces.some(saved=>saved.id===place.id));
 const places=[...favoritePlaces,...suggestions];
 async function discover<T>(lookup:(signal:AbortSignal)=>Promise<T>,response:(data:T)=>Discovery){
  discoveryRequest.current?.abort();
  const request=new AbortController();discoveryRequest.current=request;
  const timer=window.setTimeout(()=>request.abort('timeout'),15000);
  setDiscovery({kind:'loading'});
  try{
   const result=await lookup(request.signal);
   if(discoveryRequest.current===request)setDiscovery(request.signal.aborted?{kind:'error'}:response(result));
  }catch{
   if(discoveryRequest.current===request)setDiscovery({kind:'error'});
  }finally{
   window.clearTimeout(timer);
   if(discoveryRequest.current===request)discoveryRequest.current=null;
  }
 }
 function findPlaces(){
  const query=formatTripCity(destination);
  if(!query)return;
  if(city){
   void discover(signal=>starterDiscoverPlaces(city,signal),places=>({kind:'places',places}));
  }else{
   void discover(signal=>searchEventCities(query,signal),rows=>{
    const cities=rows.filter(row=>row.name.length<=100);
    return cities.length?{kind:'cities',cities}:{kind:'no-city'};
   });
  }
 }
 function pickDiscoveryCity(choice:EventCity){
  setConfirmedCity(choice);setDestination(tripCityLabel(choice.name,choice.country)||formatTripCity(choice.name));setChosenDays({});setReview(null);setError('');
  void discover(signal=>starterDiscoverPlaces(choice,signal),places=>({kind:'places',places}));
 }

 const pickedDays=custom?(validDate(startDate)&&validDate(endDate)&&endDate>=startDate?(Date.parse(endDate)-Date.parse(startDate))/86400000+1:0):Number(days);
 const dayOptions=Array.from({length:Math.max(0,Math.min(MAX_TRIP_DAYS,Math.floor(pickedDays)||0))},(_,i)=>i+1);
 const seedDayOptions=dayOptions.filter(day=>!scopedSeed||canPlan(scopedSeed.item,tripDate(startDate,day-1)));
 const activeSeedDay=seedDay&&seedDayOptions.includes(Number(seedDay))?Number(seedDay):undefined;
 const seedDayInvalid=Boolean(scopedSeed&&seedDay&&!activeSeedDay);
 const invalidPlaceDay=(id:string)=>Boolean(chosenDays[id]&&chosenDays[id]!=='auto'&&!dayOptions.includes(Number(chosenDays[id])));
 function placeDayOptions(id:string){
  return <><option value="">Don't add</option>
   {invalidPlaceDay(id)&&<option value={chosenDays[id]} disabled>Day {chosenDays[id]} no longer available</option>}
   {dayOptions.length>0&&<option value="auto">Suggest a day</option>}
   {dayOptions.map(day=><option key={day} value={day}>Day {day}</option>)}</>;
 }
 function chooseCustom(){
  if(!custom){
   setEndDate(validDate(startDate)?tripDate(startDate,Math.max(0,Math.min(MAX_TRIP_DAYS,Math.floor(Number(days))||1)-1)):'');
   setCustom(true);setReview(null);setError('');
  }
 }
 async function create(event: FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(cityRequest.current)return;
  const automatic=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('data-pip')==='true';
  const fields=new FormData(event.currentTarget);
  cancelDeparture();
  try{
   assertActiveJourneySpace(localStorage);
   let budget=0;
   if(budgetChoice==='amount'){
    if(!supportedBudgetCurrency(code))throw Error('Choose the currency of your planned budget.');
    const amount=String(fields.get('planned-budget')??'').trim();
    if(amountError(amount,code,true)||!Number.isFinite(Number(amount))||Number(amount)<0)throw Error('Enter a valid budget amount, or choose Decide later.');
    budget=Number(amount);
   }
   if(custom&&!pickedDays)throw Error('Choose an end date on or after the start date.');
   const rawDestination=String(fields.get('destination')||'');
   const fullDestination=tripCityLabel(rawDestination,city?.country||scopedSeed?.location.country);
   if(!fullDestination)throw Error(tripCityFormatHint);
   let resolvedCity=city;
   if(automatic&&!resolvedCity){
    const request=new AbortController();cityRequest.current=request;setResolvingCity(true);
    const timeout=setTimeout(()=>request.abort('timeout'),6500);
    try{resolvedCity=await resolveSavedTripCity(fullDestination,request.signal);}
    catch{resolvedCity=null;}
    finally{clearTimeout(timeout);if(cityRequest.current===request){cityRequest.current=null;setResolvingCity(false);}else return;}
    if(!resolvedCity)throw Error('Confirm the destination from city suggestions, then try Draft with Pip again. Manual planning is still available.');
    setConfirmedCity(resolvedCity);
   }
   if(automatic&&preferences.food==='skip'&&preferences.sight==='skip')throw Error('Choose food or sightseeing for Pip, or use Plan myself.');
   const rawDeparture=String(fields.get('departure-city')||'').trim();
   const fullDeparture=tripCityLabel(rawDeparture);
   if(!fullDeparture)throw Error('Departure city: '+tripCityFormatHint);
   const existing=sharedTripStart(localStorage,fullDestination,startDate);
   let arrival:TripArrival|undefined;
   if(existing.cities.length&&!mayTransferFromSavedTrip(localStorage,fullDestination,startDate))throw Error('The earlier trip continues after this date. Choose when you’ll reach your next city before reviewing.');
   if(existing.cities.length||revised){
    const currentKey=JSON.stringify([fullDestination,startDate,existing.cities]);
    if(tripTransfer.key!==currentKey||!tripTransfer.choice||
      (tripTransfer.choice==='transfer'&&(!tripTransfer.day||(tripTransfer.day==='plan'&&!validArrivalTime(tripTransfer.time))))){
     requestAnimationFrame(()=>transferFields.current?.querySelector('select')?.focus());
     throw Error('Confirm your travel day before reviewing this trip.');
    }
    if(tripTransfer.choice==='transfer')arrival={date:startDate,...(revised?{departureDate:revised.departure}:{}),planThatDay:tripTransfer.day==='plan',...(validArrivalTime(tripTransfer.time)?{time:tripTransfer.time}:{})};
   }else if(optionalArrival.mode){
    if(optionalArrival.mode==='after'&&!validArrivalTime(optionalArrival.time))throw Error('Enter your local arrival time or leave the first day open.');
    arrival={date:startDate,planThatDay:optionalArrival.mode==='after',...(optionalArrival.mode==='after'?{time:optionalArrival.time}:{})};
   }
   const blank=buildStarterItinerary({
    destination:fullDestination,destinationCity:resolvedCity??undefined,departureCity:fullDeparture,departureLocation:departureLocation??exactDestinationCity(fullDeparture)??undefined,startDate:fields.get('start-date'),
    days:pickedDays,currency:code,budget,travelerCount,budgetIntent:budgetChoice==='amount'?(budget===0?'zero':undefined):budgetChoice,budgetAllocation:budgetChoice==='amount'?{mode:budgetMode,...(budgetMode==='custom'?{weights:defaultWeights}:{})}:undefined
   });
   if(savedTripDateOverlaps(localStorage,{...blank,arrival}).some(item=>!item.canShareBoundary))throw Error('These dates overlap another city. Change the start or end date before reviewing.');
   const selected=places.filter(place=>chosenDays[place.id]);
   if(Object.keys(chosenDays).some(id=>chosenDays[id]&&!selected.some(place=>place.id===id))){
    setChosenDays(Object.fromEntries(selected.map(place=>[place.id,chosenDays[place.id]])));
    throw Error('A selected place is no longer available here. Check the remaining stops and review again.');
   }
   const assignments={...chosenDays};
   if(selected.some(place=>assignments[place.id]!=='auto'&&!dayOptions.includes(Number(assignments[place.id]))))
    throw Error('A selected place has a day outside these dates. Choose a new day for it.');
   const openArrival=arrival&&!arrival.planThatDay;
   if(openArrival&&(activeSeedDay===1||selected.some(place=>assignments[place.id]==='1')))
    throw Error('Day 1 is left open for travel. Move the selected places to another day or choose to plan after arrival.');
   const assignableDays=openArrival?dayOptions.filter(day=>day!==1):dayOptions;
   const grouping=new Map(assignableDays.map(day=>[day,selected.filter(place=>Number(assignments[place.id])===day)]));
   const pending=selected.filter(place=>assignments[place.id]==='auto');
   // Do not move places the traveler already assigned. Fill nearby clusters in
   // open slots, with a predictable grouping rather than guessed visit times.
   const groupSize=Math.ceil(selected.length/Math.max(1,assignableDays.length));
   for(const [day,group] of grouping){
    while(pending.length&&group.length<groupSize){
     const previous=group.at(-1);
     const next=previous?pending.reduce((best,place,i)=>
      distanceKm(previous,place)<distanceKm(previous,pending[best])?i:best,0):0;
     const [place]=pending.splice(next,1);group.push(place);assignments[place.id]=String(day);
    }
   }
   if(seedDayInvalid)
    throw Error('The selected day is no longer available. Choose another day, or select Don’t add.');
   if(pending.length||[...grouping].some(([day,group])=>group.length+(activeSeedDay===day?1:0)>MAX_DAY_STOPS))
    throw Error('Choose no more than '+MAX_DAY_STOPS+' places for each day.');
   const plan=validateEditableItinerary({...blank,...(budgetChoice==='amount'?{budgetScope:validateBudgetScope(budgetScope,code,travelerCount)}:{}),...(automatic?{planningPreferences:preferences}:{}),arrival,accommodation:String(fields.get('accommodation')||'').trim(),days:blank.days.map(day=>({...day,items:[
    ...(scopedSeed&&activeSeedDay===day.day?[discoveryTripActivity(scopedSeed.item)]:[]),
    ...(grouping.get(day.day)??[]).map(place=>({
     title:place.name,time:'',category:place.kind==='food'?'Food':place.kind==='event'?'Event':'Sightseeing',estimate:null,
     place:{id:place.id,name:place.name,latitude:place.lat,longitude:place.lng}
    }))
   ]}))});
   setError('');
   const openPip=automatic;
   setSaveError('');saving.current=false;
   setReview({plan,overlapKey:reviewedTripOverlapKey(localStorage,plan),budgetChoice,openPip,automatic,discoveryDate:scopedSeed&&activeSeedDay?tripDate(blank.startDate,activeSeedDay-1):undefined});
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
 function savePlan(plan:EditableItinerary,overlapKey:string){
  if(saving.current)return;
  if(review?.automatic&&!review.draftApplied){setSaveError('Generate and review an actual Pip itinerary before saving, or choose Plan myself above.');return;}
  saving.current=true;
  setSaveError('');
  try{
   if(reviewedTripOverlapKey(localStorage,plan)!==overlapKey)throw Error('Other saved trips changed on these dates. Choose Review trip again before saving.');
   if(savedTripDateOverlaps(localStorage,plan).some(item=>!item.canShareBoundary))throw Error('These dates now overlap another city. Change the dates before saving.');
   assertActiveJourneySpace(localStorage);
   const saved=saveItinerary(localStorage,plan,{allowConfirmedPlaces:true});
   if(city&&!exactDestinationCity(saved.destination))try{
    sessionStorage.setItem('wander.trip.map-city.v1.'+saved.id,JSON.stringify({destination:saved.destination,city}));
   }catch{/* Saving remains usable without navigation metadata. */}
   countUsage('manual_plan_created');
   clearStarterDraft();setAccommodation('');
   clearDiscovery();setReview(null);setOptionalArrival({mode:'',time:''});setDepartureCity('');setDepartureLocation(null);setDestination('');setChosenDays({});setChosenCode('');setBudgetInput('');setCurrencyNotice('');setBudgetChoice('later');setBudgetScope({});setTravelerCount(1);setPreferences({food:'',sight:'',pace:'balanced'});setDays('2');setCustom(false);setStartDate(localDate());setEndDate('');
   const chosenDate=review?.discoveryDate;
   const pinned=Boolean(scopedSeed?.item.latitude!=null&&scopedSeed.item.longitude!=null);
   navigate('/trip/pip/'+encodeURIComponent(saved.id)+(chosenDate?'?date='+encodeURIComponent(chosenDate)+(pinned?'&page=map':''):''),{
    replace:Boolean(seed),state:{justSavedTrip:saved.id}
   });
  }catch(e){saving.current=false;setSaveError((e as {message?: string}).message||'This plan could not be saved. Try again.');}
 }
 const perPerson=review?perPersonBudget(review.plan):null;
 if(isOpen&&!review&&activeLimitReached)return <section ref={starter} id="trip-starter" aria-labelledby="trip-starter-title" className="ww-panel ww-trip-panel ww-balance">
  <h3 ref={title} id="trip-starter-title" tabIndex={-1}>Trip limit reached</h3><p>{activeJourneyLimitMessage()}</p>
  <Link to="/trip#trip-plans" className="ww-secondary">Back to My Journeys</Link>
 </section>;
 return <section ref={starter} id="trip-starter" aria-labelledby="trip-starter-title" hidden={!isOpen} className="ww-panel ww-trip-panel ww-balance">
  <h3 id="trip-starter-title" ref={title} tabIndex={-1}>{scopedSeed?'Plan your trip to '+scopedSeed.destination:'Trip details'}</h3>
  {scopedFavorites&&<p className="ww-small">Choose which saved places to include before reviewing.</p>}
  <form className="ww-trip-form" aria-label="Create a starter itinerary" onSubmit={create} onChange={()=>{cancelCityResolution();if(error)setError('');if(review)setReview(null);}}>
   <label htmlFor="starter-departure-city">Departure city</label><CitySearchInput manualEntryHelp id="starter-departure-city" onCityPick={item=>{cancelCityResolution();cancelDeparture();setDepartureLocation(item);setDepartureCity(citySuggestionLabel(item));setReview(null);setError('');}} name="departure-city" value={departureCity} onChange={event=>{cancelDeparture();if(event.target.value===departureCity)return;setDepartureLocation(null);setDepartureCity(event.target.value);}} required maxLength={100} placeholder="e.g. Melbourne, Australia"/>
   <button type="button" className="ww-secondary" onClick={locateDeparture}>Use my current city</button>
   {departureStatus&&<p role="status" className="ww-small">{departureStatus}</p>}
   {continuation&&<p className="ww-small">Continuing from {continuation}. You can change the departure city.</p>}
   {continueFrom&&!continuation&&<p className="ww-small" role="status">The earlier destination couldn’t be confirmed. Enter your departure city.</p>}
   <label htmlFor="starter-destination">Destination</label><CitySearchInput manualEntryHelp id="starter-destination" onCityPick={item=>{clearDiscovery();setConfirmedCity(item);setDestination(citySuggestionLabel(item));setSeedDay('');setChosenDays({});setReview(null);setError('');}} name="destination" value={destination} onChange={event=>{if(event.target.value===destination)return;clearDiscovery();setDestination(event.target.value);setSeedDay('');setChosenDays({});}} required maxLength={100} placeholder="e.g. Tokyo, Japan"/>
   <label>Start date <input name="start-date" type="date" required value={startDate} onChange={event=>{const value=event.target.value;setStartDate(value);if(custom&&endDate<value)setEndDate('');}}/></label>
   {shared.cities.length>0&&!revised&&<TripTransferDates key={transferKey} lastDate={shared.lastDeparture} onChoose={dates=>{
    if(custom&&pickedDays&&validDate(tripDate(dates.arrival,pickedDays-1)))setEndDate(tripDate(dates.arrival,pickedDays-1));
    const next=sharedTripStart(localStorage,checkedDestination,dates.arrival);
    setStartDate(dates.arrival);setRevisedDates({...dates,destination:checkedDestination});
    setTransfer({key:JSON.stringify([checkedDestination,dates.arrival,next.cities]),choice:'transfer',time:'',day:''});setError('');
   }}/>}
   {(!conflictContinues&&(shared.cities.length>0||revised))&&<fieldset ref={transferFields} className="ww-starter-transfer">
    <legend>Are you travelling between cities that day?</legend>
    {shared.cities.length>0?<p>{startDate} is already part of a saved trip in {shared.cities.join(', ')}. That trip won’t change.</p>:<p>Plan from {startDate}, the day you arrive.</p>}
    {shared.currencies.length>1&&<p className="ww-small">Currencies for this date: {shared.currencies.join(', ')}. Record each expense in the currency you paid.</p>}
    <label>Travel day <select aria-label="Travel day" value={tripTransfer.choice} onChange={e=>setTransfer({key:transferKey,choice:e.target.value,time:'',day:''})}>
     <option value="">Choose one</option>{(revised||canTransfer)&&<option value="transfer">Yes, it’s a travel day</option>}<option value="separate">No, plan separately</option>
    </select></label>
    {tripTransfer.choice==='transfer'&&<>
     <label>Arrival time (local, if known) <input type="time" value={tripTransfer.time} onChange={e=>setTransfer({...tripTransfer,time:e.target.value})}/></label>
     <label>Arrival day <select aria-label="Arrival day" value={tripTransfer.day} onChange={e=>setTransfer({...tripTransfer,day:e.target.value})}>
      <option value="">Choose one</option><option value="open">Leave arrival day open</option><option value="plan">Plan after I arrive</option>
     </select></label>
    </>}
   </fieldset>}
   {custom?<><label>End date <input name="end-date" type="date" required value={endDate} min={validDate(startDate)?startDate:undefined}
    max={validDate(startDate)&&validDate(tripDate(startDate,MAX_TRIP_DAYS-1))?tripDate(startDate,MAX_TRIP_DAYS-1):undefined}
    onChange={event=>setEndDate(event.target.value)}/></label>
    <p className="ww-small">{pickedDays>0&&pickedDays<=MAX_TRIP_DAYS?pickedDays+(pickedDays===1?' day':' days')+' · ':''}Up to {MAX_TRIP_DAYS} days, including the start and end dates.</p></>:
   <label>Days <input name="duration" type="number" min={1} max={MAX_TRIP_DAYS} step={1} value={days} onChange={event=>setDays(event.target.value)} required/></label>}
   <button type="button" className="ww-secondary ww-starter-duration-switch" onClick={()=>{if(custom){if(pickedDays>0&&pickedDays<=MAX_TRIP_DAYS)setDays(String(pickedDays));setCustom(false);setReview(null);setError('');}else chooseCustom();}}>{custom?'Use number of days':'Custom dates'}</button>
   {scopedSeed&&<fieldset>
    <legend>{scopedSeed.item.kind==='event'?'Event you chose':'Place you chose'}</legend>
    <label>{scopedSeed.item.name}<select aria-label={'Day for '+scopedSeed.item.name} aria-invalid={seedDayInvalid||undefined} aria-describedby={seedDayInvalid?'ww-starter-seed-day-message':undefined} value={activeSeedDay??(seedDay?'unavailable':'')} onChange={event=>setSeedDay(event.target.value)}>
     <option value="">Don’t add</option>{seedDayInvalid&&<option value="unavailable" disabled>Choose a new day</option>}
     {seedDayOptions.map(day=><option key={day} value={day}>Day {day} · {tripDate(startDate,day-1)}</option>)}
    </select></label>
    {seedDayInvalid&&<p id="ww-starter-seed-day-message" className="ww-small" role="status">Your previous day is no longer available. Choose another day, or select Don’t add.</p>}
    {scopedSeed.item.kind==='event'&&<p className="ww-small">Listed dates: {eventDatesLabel(scopedSeed.item)}. Adding this event does not buy a ticket.</p>}
   </fieldset>}
   {error&&<p id="starter-error" role="alert">{error}</p>}
   {draftStorageError&&<p role="status" className="ww-small">This browser couldn’t keep the unfinished form. You can still review and save, but refreshing may lose these inputs.</p>}
   <p className="ww-small"><strong>Plan myself:</strong> review your own stops or open days. <strong>Plan with Pip:</strong> generate daily suggestions using available listings.</p>
   {resolvingCity&&<p role="status">Confirming your destination…</p>}
   <div className="ww-trip-actions ww-starter-form-actions"><button type="submit" disabled={resolvingCity}>Review trip</button>{!review&&<button type="submit" data-pip="true" disabled={resolvingCity}>Draft with Pip</button>}<Link className="ww-secondary" to={origin} replace={Boolean(seed)} state={seed?{resumeExploreCity:{label:seed.destination,lat:seed.location.lat,lng:seed.location.lng}}:undefined} onClick={()=>{clearStarterDraft();onCancel?.();}}>Cancel</Link></div>
   <details className="ww-starter-optional" onInvalidCapture={event=>{event.currentTarget.open=true;}}>
    <summary>Optional trip details</summary>
    <div className="ww-starter-optional-fields">
   {!shared.cities.length&&!revised&&<OptionalTripArrival choice={optionalArrival} onChange={setOptionalArrival}/>}
   <TripPartyPicker count={travelerCount} onChange={setTravelerCount}/>
   <label>Pip pace <select value={preferences.pace} onChange={e=>setPreferences(p=>({...p,pace:e.target.value as TripPreferences['pace']}))}>{Object.entries(paces).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <label>Food preference <select value={preferences.food} onChange={e=>setPreferences(p=>({...p,food:e.target.value as TripPreferences['food']}))}>{Object.entries(foodPreferences).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <label>Sight preference <select value={preferences.sight} onChange={e=>setPreferences(p=>({...p,sight:e.target.value as TripPreferences['sight']}))}>{Object.entries(sightPreferences).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <label>Visit experience <select value={preferences.visitExperience??''} onChange={event=>setPreferences(p=>({...p,visitExperience:event.target.value==='first'?'first':event.target.value==='returning'?'returning':undefined}))}><option value="">No preference</option><option value="first">First visit · highlights</option><option value="returning">Returning · explore more</option></select></label>
   <label>Budget <select aria-label="Budget choice" value={budgetChoice} onChange={event=>setBudgetChoice(event.target.value as BudgetChoice)}>
    <option value="later">Decide later</option><option value="free">Free activities only</option><option value="amount">I have a budget</option>
   </select></label>
   {budgetChoice==='amount'&&<>
    <BudgetCurrencyChoice value={code} departure={departureCity} onChoose={value=>{if(value!==code&&budgetInput){setBudgetInput('');setCurrencyNotice('Currency changed. Enter the planned amount in '+value+'.');}else setCurrencyNotice('');setChosenCode(value);setReview(null);setError('');}}/>
    <label>{travelerCount>1?'Planned group amount':'Planned amount'} <input name="planned-budget" type="number" min={0} step={10**(-currencyDecimals(code||'USD'))} inputMode="decimal" value={budgetInput} disabled={!code} onChange={event=>{if(!chosenCode&&code&&event.target.value)setChosenCode(code);setBudgetInput(event.target.value);setCurrencyNotice('');}} required/></label>
    {currencyNotice&&<p role="status" className="ww-small">{currencyNotice}</p>}
    {code&&<BudgetCurrencyProjection amount={Number(budgetInput)} currency={code} destination={destination} country={city?.country}/>}
    <label>Accommodation cost <select value={budgetScope.accommodation??''} onChange={e=>setBudgetScope(p=>({...p,accommodation:e.target.value as BudgetScope['accommodation']}))}><option value="">Not confirmed</option><option value="included">Included in this budget</option><option value="excluded">Outside this budget</option><option value="prepaid">Already paid; inclusion not confirmed</option></select></label>
    <label>Airfare cost <select value={budgetScope.airfare??''} onChange={e=>setBudgetScope(p=>({...p,airfare:e.target.value as BudgetScope['airfare']}))}><option value="">Not confirmed</option><option value="included">Included in this budget</option><option value="excluded">Outside this budget</option><option value="prepaid">Already paid; inclusion not confirmed</option></select></label>
    <label>Budget mode <select value={budgetMode} onChange={event=>setBudgetMode(event.target.value as BudgetMode)}>{budgetModes.map(mode=><option key={mode} value={mode}>{budgetModeLabels[mode]}</option>)}</select></label>
   </>}
   <label>Where you’re staying (optional) <input name="accommodation" maxLength={200} value={accommodation} onChange={e=>setAccommodation(e.target.value)} placeholder="Add a hotel or area, or decide later"/></label>
    </div>
   </details>
   <details className="ww-starter-optional" open={Boolean(scopedFavorites)||undefined}>
    <summary>Add places or draft with Pip</summary>
    <div className="ww-starter-optional-fields">
   {favoritePlaces.length>0&&<fieldset><legend>Add places from Favorites (optional)</legend>
    {favoritePlaces.map(place=><label key={place.id}>{place.name}<select aria-label={'Day for '+place.name} aria-invalid={invalidPlaceDay(place.id)||undefined} value={chosenDays[place.id]||''} onChange={event=>setChosenDays(old=>({...old,[place.id]:event.target.value}))}>
     {placeDayOptions(place.id)}
    </select></label>)}
    {budgetChoice==='free'&&<p className="ww-small">Places you choose may charge admission. Check before you go.</p>}
   </fieldset>}
   {(!favoritePlaces.length||suggestions.length>0)&&<fieldset><legend>Find places to visit (optional)</legend>
    {!favoritePlaces.length&&<p className="ww-small">{scopedSeed?'You can keep just this stop or look for more places nearby.':'No favorites with a map pin for this destination yet. Find ideas here or start with open days and add stops later.'}</p>}
    {!destination.trim()&&<p className="ww-small">Enter a destination to look for places nearby.</p>}
    {destination.trim()&&discovery.kind==='idle'&&<button type="button" className="ww-secondary" onClick={findPlaces}>Find nearby places</button>}
    {discovery.kind==='loading'&&<p role="status">Looking for {city?'places near '+city.name:'your destination city'}…</p>}
    {discovery.kind==='error'&&<div><p role="status">Suggestions are temporarily unavailable. You can still review a trip with open days.</p><button type="button" className="ww-secondary" onClick={findPlaces}>Try again</button></div>}
    {discovery.kind==='no-city'&&<p role="status">We couldn’t find that city. Try adding the country, or continue without suggestions.</p>}
    {discovery.kind==='cities'&&<div><p>Choose the city you mean:</p><div className="ww-trip-actions">{discovery.cities.map((choice,i)=><button key={choice.name+':'+i} type="button" className="ww-secondary" onClick={()=>pickDiscoveryCity(choice)}>{choice.name}</button>)}</div></div>}
    {discovery.kind==='places'&&(suggestions.length>0?<>
     <p className="ww-small">Ideas from Explore. Check opening hours and admission with the venue before you go.</p>
     {suggestions.map(place=><div className="ww-trip-inline" key={place.id}>
      <label>{place.name}<select aria-label={'Day for '+place.name} aria-invalid={invalidPlaceDay(place.id)||undefined} value={chosenDays[place.id]||''} onChange={event=>setChosenDays(old=>({...old,[place.id]:event.target.value}))}>
       {placeDayOptions(place.id)}
      </select></label>
      <small className="ww-small">{place.address&&<>{place.address} · </>}Source: {place.source}{place.url&&<> · <a href={place.url} target="_blank" rel="noreferrer">Check listing</a></>}</small>
     </div>)}
    </>:<p role="status">No nearby place listings with a map pin were found. You can still plan open days.</p>)}
   </fieldset>}
   {!city&&<p className="ww-small">For automatic planning, select a city suggestion or enter a city and country. Manual trips can keep open days.</p>}
    </div>
   </details>
  </form>
  {review&&<section className="ww-panel ww-trip-panel" aria-labelledby="starter-review">
   <h3 id="starter-review" tabIndex={-1} ref={reviewTitle}>Review your trip</h3>
   <p>{review.plan.destination} · {review.plan.days.length} {review.plan.days.length===1?'day':'days'}</p>
   {review.plan.departureCity&&<p>From: {review.plan.departureCity}</p>}
   {tripTravelerCount(review.plan.travelerCount)>1&&<p>{tripTravelerCount(review.plan.travelerCount)} travelers</p>}
   {review.budgetChoice==='later'&&<p>Budget: Decide later. Unknown costs are not zero.</p>}
   {review.budgetChoice==='free'&&<p className="ww-small">Free entry activities only; food, lodging and transport may still cost money.</p>}
   {review.budgetChoice!=='later'&&<p>{perPerson?'Group budget':'Budget'}: {review.budgetChoice==='free'?'Free activities only':review.plan.currency+' '+review.plan.budget}</p>}
   <BudgetCurrencyProjection amount={review.plan.budget} currency={review.plan.currency} destination={review.plan.destination}/>
   {perPerson&&<p className="ww-small">Estimated per person: {perPerson}</p>}
   {Object.values(chosenDays).includes('auto')&&<p className="ww-small">Suggested days use only the places you picked, grouped by map distance. You can change a day above before saving.</p>}
   <p>{review.plan.startDate}{review.plan.days.length>1?' to '+tripDate(review.plan.startDate,review.plan.days.length-1):''}</p>
   <TripDateOverlapNotice review overlaps={savedTripDateOverlaps(localStorage,review.plan,true)}/>
   {review.plan.arrival?.departureDate&&<p>Depart {review.plan.arrival.departureDate} · Arrive {review.plan.arrival.date}</p>}
   {review.plan.arrival&&<p>{review.plan.arrival.planThatDay?'Arrive at '+review.plan.arrival.time+' local time. Pip will suggest one meal and one sight, starting at least one hour later.':'Day 1 is left open for travel.'}</p>}
   <div className="ww-starter-review-actions">
    <button type="button" disabled={review.automatic&&!review.draftApplied} onClick={()=>savePlan(review.plan,review.overlapKey)}>Save to My Trip</button>
    {review.automatic&&!review.draftApplied&&<p className="ww-small" role="status">Save is available after reviewing actual suggested stops. You can retry the draft or review a manual trip above.</p>}
    {saveError&&<p role="alert" tabIndex={-1} ref={saveErrorAlert}>{saveError}</p>}
   </div>
   <ol>{review.plan.days.filter((day,i)=>i<7||day.items.length>0).map(day=><li key={day.id}>Day {day.day} · {tripDate(review.plan.startDate,day.day-1)}: {day.items.length?day.items.map(stop=>stop.title).join(', '):'Open day'}</li>)}</ol>
   {review.plan.days.slice(7).some(day=>!day.items.length)&&<p className="ww-small">Other dates are kept as open days. See all dates in the trip calendar after saving.</p>}
   {scopedFavorites&&review.plan.days.some(day=>day.items.length>=3)&&<div>
    <button type="button" className="ww-secondary" onClick={suggestCloserOrder}>Suggest a closer stop order</button>
    <p className="ww-small">Uses only the favorites you chose and keeps their days. Order is based on straight-line distance, not travel time or opening hours.</p>
   </div>}
   {city&&<PipFillTrip plan={{...review.plan,id:'starter-draft'}} city={city} dayIndex={0}
    places={destinationSavedPlaces(city,trip.saved)} notBefore="" explore={null}
    autoOpen={review.openPip} autoDraftOnOpen={review.automatic} autoGenerateOnOpen={review.automatic} requireNamedStop={review.automatic} preferences={review.plan.planningPreferences} onClose={()=>setReview(old=>old?{...old,openPip:false}:old)} draftOnly onApply={(snapshot,slots)=>{
     try{if(review.automatic&&!slots.some(slot=>slot.activity.place))return false;setReview({...review,openPip:false,draftApplied:true,plan:{...review.plan,days:applyTripFill({...review.plan,id:'starter-draft'},snapshot,slots)}});return true;}
     catch(error){setError(error instanceof Error?error.message:'Could not update this draft.');return false;}
    }}/>}
   {review.draftApplied&&<p role="status">Stops added to the draft. Nothing is saved until you choose Save to My Trip.</p>}
  </section>}
 </section>;
}
