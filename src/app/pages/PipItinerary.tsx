import {activeJourneysFull,activeJourneyLimitMessage} from '../../utils/journeyCapacity';
import '../design/view-tabs.css';
import {ActionButton} from '../design/ActionButton';
import TripWeatherNotice,{useTripForecast} from '../components/TripWeatherNotice';
import TripWeatherDialog from '../components/TripWeatherDialog';
import {reliableCityForecastDay} from '../../utils/tripDecisionEvidence';
import {tripWeatherForDate} from '../../utils/tripWeather';
import {tripDateOverlaps,validArrivalTime} from '../../utils/tripArrival';
import TripDateOverlapNotice from '../components/TripDateOverlapNotice';
import {AGENDA_LABEL} from '../../utils/agendaNavigation';
import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import type {KeyboardEvent,MouseEvent} from 'react';
import {Link,useLocation,useParams,Navigate,useNavigate} from 'react-router-dom';
import {FiCalendar,FiChevronLeft,FiChevronRight,FiMoreHorizontal,FiPlus,FiMapPin,FiRepeat,FiEdit2,FiArrowRight,FiTrash2} from 'react-icons/fi';
import {readItineraries,tripDate,localDate,validDate,scheduledEvent,updateItinerary,validateEditableItinerary,newItineraryItemId,MAX_TRIP_DAYS,itineraryKey,itinerariesChanged,fullDeviceTripStorage,pipTripLimitMessage} from '../../utils/pipItinerary.mjs';
import type {EditableActivity,EditableDay,ItineraryPatch,SavedItinerary,TripArrival} from '../../utils/pipItinerary.mjs';
import {addTripDay,removeTripDay,addTripStop,editTripStop,removeTripStop,moveTripStops,reorderTripStop} from '../../utils/itineraryEditor.mjs';
import {useTrip} from '../components/TripContext';
import {tripDiscoveryLink} from '../../utils/discoveryTrip';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';
import ItineraryCalendar from '../components/ItineraryCalendar';
import AccommodationEditor,{accommodationSeed,StaySummary,type StayRead} from '../components/AccommodationEditor';
import {adoptGuestTripStays,exportTripStays,readTripStays,saveTripStayChoice,saveTripStays,tripStaysChanged,tripStaysStorageKey} from '../../utils/stayStorage';
import {useStayScope} from '../components/useStayScope';
import {deleteTripWithStays} from '../../utils/deviceTripDeletion';
import {withWorkspaceLock} from '../../utils/workspaceSyncPolicy';
import {auth} from '../../firebase';
import type {StayDraft} from '../../utils/stayDraft';
import {resolveStayDayAnchors} from '../../utils/stayRouting';
import {staySimulation} from '../../utils/whatIfStayEvidence';
import {itineraryWorkspaceView,ItineraryWorkspaceNav,ItineraryWorkspaceOverview,ItinerarySpendingSummary,type WorkspacePaymentEdit} from '../components/ItineraryWorkspaceSections';
import ItineraryDayMap from '../components/ItineraryDayMap';
import {MoveStopsForm,StopForm,type StopFormDraft} from '../components/ItineraryControls';
import {destinationSavedEvents,destinationSavedPlaces,exactDestinationCity,isPinOutsideTripCity,isSavedTripCity,readRememberedTripCity,resolveSavedTripCity,savedTripCityKey,tripCityLabel} from '../../utils/itineraryDestination';
import type {EventCity} from '../../utils/eventCities.mjs';
import {canPlan,eventDatesLabel,eventOccursOn} from '../../utils/tripPlan.mjs';
import type {SavedPlace} from '../../utils/tripPlan.mjs';
import {favoriteMatchesPlace,saveConfirmedStopFavorites,stopMatchesFavorite,withLegacyEventDates} from '../../utils/itineraryFavorites';
import type {ItineraryActivity} from '../../utils/pipItinerary.mjs';
import {coordinate} from '../../utils/mapData.mjs';
import {distanceKm} from '../../utils/discovery.mjs';
import {publicExploreLink} from '../../utils/pipDestination.mjs';
import {downloadOfflineTrip} from '../../utils/offlineItinerary.mjs';
import {finishTrip,readTripLifecycle,readTripLifecycleForWrite,removeTripLifecycle,startOrReopenTrip,tripReviewClock} from '../../utils/tripLifecycle.mjs';
import {TripDayReview,TripLifecyclePanel,useTripLifecycle} from '../components/TripLifecycle';
import TripAdjustment,{destinationClock,TripTimeConflicts,verifyTripAdjustment} from '../components/TripAdjustment';
import PipDayReplan from '../components/PipDayReplan';
import TripDecisionReview from '../components/TripDecisionReview';
import PipFillTrip from '../components/PipFillTrip';
import TripPartyPicker from '../components/TripPartyPicker';
import {tripTravelerCount} from '../../utils/tripParty';
import PipMascot from '../components/TravelBuddy/PipMascot';
import PipTripQuestions from '../components/TravelBuddy/PipTripQuestions';
import {applyTripTimeRepair} from '../../utils/tripTimeRepair';
import {applyTripFill,lodgingAnchorForPip} from '../../utils/pipFillTrip';
import {dayReplanSnapshot} from '../../utils/pipDayReplan';
import './trip-itinerary.css';
import './my-trip-clarity.css';

// Illustrative stops. Map pins reuse the locations from the Melbourne visitor guide.
const demo={id:'preview',destination:'Melbourne, Australia',currency:'AUD',budget:180,days:[
 {day:1,items:[
  {time:'09:30',category:'Culture',title:'Federation Square',estimate:null,place:{id:'sample-fed-square',name:'Federation Square',latitude:-37.8179,longitude:144.9691}},
  {time:'11:00',category:'Culture',title:'National Gallery of Victoria',estimate:null,place:{id:'sample-ngv',name:'National Gallery of Victoria',latitude:-37.8226,longitude:144.9691}},
  {time:'13:00',category:'Food',title:'Lunch in central Melbourne',estimate:25},
 ]},
 {day:2,items:[
  {time:'10:00',category:'Nature',title:'Royal Botanic Gardens Melbourne',estimate:null,place:{id:'sample-rbg',name:'Royal Botanic Gardens Melbourne',latitude:-37.8304,longitude:144.9796}},
  {time:'15:00',category:'Explore',title:'St Kilda Pier',estimate:null,place:{id:'sample-st-kilda',name:'St Kilda Pier',latitude:-37.8637,longitude:144.9696}},
 ]},
 {day:3,items:[
  {time:'10:00',category:'Culture',title:'Melbourne Museum',estimate:null,place:{id:'sample-museum',name:'Melbourne Museum',latitude:-37.8033,longitude:144.9717}},
  {time:'14:00',category:'Nature',title:'Melbourne Zoo',estimate:null,place:{id:'sample-zoo',name:'Melbourne Zoo',latitude:-37.7844,longitude:144.9515}},
 ]},
]};

type Editor = {kind:'add'|'explore'|'pipCity'} | {kind:'moveDay'} | {kind:'edit'|'confirmLocation'|'swapPlace'; stop: EditableActivity} | {kind:'moveStop'; stop: EditableActivity} | {kind:'removeStop'; stop: EditableActivity} | {kind:'removeDay'; day: EditableDay};

function closeMenu(event: MouseEvent<HTMLButtonElement>){
 const menu=event.currentTarget.closest('details');
 if(menu){menu.open=false;menu.querySelector('summary')?.focus();}
}
function closeStopMenuOnEscape(event:KeyboardEvent<HTMLDetailsElement>){
 const menu=event.currentTarget;
 if(event.key!=='Escape'||!menu.open)return;
 event.preventDefault();
 event.stopPropagation();
 menu.open=false;
 menu.querySelector('summary')?.focus({preventScroll:true});
}
const itineraryShortDate=new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',timeZone:'UTC'});

const ItineraryWhatIf=lazy(()=>import('../components/ItineraryWhatIf'));

export default function PipItinerary(){
 const {id}=useParams();
 return id?<ItineraryWorkspace key={id} id={id}/>:<Navigate to="/trip" replace/>;
}

function ItineraryWorkspace({id}: {id: string}){
 const preview=id==='preview',navigate=useNavigate(),location=useLocation();
 const stayScope=useStayScope();
 const usableStayScope=preview||stayScope.ready&&!stayScope.unavailable;
 const stayScopeKey=preview?'sample':usableStayScope?(stayScope.ownerId?'user:'+stayScope.ownerId:'guest'):'unavailable';
 const activeScope=useRef(stayScopeKey);activeScope.current=stayScopeKey;
 const ownerId=stayScope.ownerId;
 const currentScope=()=>!preview&&usableStayScope&&activeScope.current===stayScopeKey&&
  (auth?auth.currentUser?.uid===ownerId||ownerId===null&&!auth.currentUser:ownerId===null);
 const readStays=():StayRead=>{
  try{return preview?{ok:true,stays:[],dayChoices:{},revision:null}:currentScope()?readTripStays(localStorage,id,ownerId):{ok:false,reason:'storage'};}
  catch{return {ok:false,reason:'storage'};}
 };
 const [staySnapshot,setStaySnapshot]=useState<{scope:string;result:StayRead}>(()=>({scope:stayScopeKey,result:readStays()}));
 const stayResult:StayRead=staySnapshot.scope===stayScopeKey?staySnapshot.result:readStays();
 useEffect(()=>{
  const refresh=()=>setStaySnapshot({scope:stayScopeKey,result:readStays()});refresh();
  window.addEventListener(tripStaysChanged,refresh);window.addEventListener('storage',refresh);
  return()=>{window.removeEventListener(tripStaysChanged,refresh);window.removeEventListener('storage',refresh);};
 },[id,preview,stayScopeKey]);
 const stayChoices=stayResult.ok?stayResult.dayChoices:{};
 // Never put the raw accommodation row/notes into the UI key.
 const stayRevisionKey=stayResult.ok?String((stayResult.revision??'').split('').reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)|0,2166136261)):'unavailable';
 const saveStays=(rows:StayDraft[],allowOverlap:boolean,revision:string|null):ReturnType<typeof saveTripStays>=>{
  if(!currentScope())return {ok:false,reason:'conflict'};
  try{const result=saveTripStays(localStorage,id,rows,{ownerId,allowOverlap,expectedRevision:revision});if(result.ok)window.dispatchEvent(new Event(tripStaysChanged));return result;}
  catch{return {ok:false,reason:'storage'};}
 };
 const hasGuestStayCopy=()=>{try{return Boolean(currentScope()&&ownerId&&stayResult.ok&&stayResult.revision===null&&localStorage.getItem(tripStaysStorageKey(id,null)!));}catch{return false;}};
 function copyGuestStays(){
  if(!ownerId||!currentScope()||!hasGuestStayCopy())return;
  if(!window.confirm('Copy the accommodation saved in guest mode on this browser into your signed-in account? Only continue if these are your own records. The original guest copy is kept.'))return;
  const result=adoptGuestTripStays(localStorage,id,ownerId);
  if(result.ok)window.dispatchEvent(new Event(tripStaysChanged));else setError('Guest accommodation could not be copied. Nothing was changed.');
 }
 const incomingStay=preview?undefined:accommodationSeed(location.state?.accommodationSeed);
 function clearStayHandoff(){
  if(!incomingStay)return;
  const {accommodationSeed:ignored,...state}=location.state??{};
  navigate({pathname:location.pathname,search:location.search,hash:location.hash},{replace:true,state,preventScrollReset:true});
 }
 const workspace=itineraryWorkspaceView(location.search,location.hash);
 const [whatIfOpened,setWhatIfOpened]=useState(workspace==='what-if');
 useEffect(()=>{if(workspace==='what-if')setWhatIfOpened(true);},[workspace]);
 const bookmarkParams=new URLSearchParams(location.search);
 const bookmarkKey=bookmarkParams.get('page');
 const requestedBookmark=bookmarkKey==='day'||bookmarkKey==='map'||bookmarkKey==='places'||bookmarkKey==='settings'?bookmarkKey:
  location.state?.openDiscoveryMapDate&&location.state.openDiscoveryMapDate===bookmarkParams.get('date')?'map':
  location.state?.favoriteId||location.hash==='#trip-pip-actions'?'places':'day';
 const planPageTo=(page:'day'|'map'|'places'|'settings')=>{
  const params=new URLSearchParams(location.search);
  params.set('view','plan');params.set('page',page);
  return {pathname:location.pathname,search:params.toString()};
 };
 const [compactDate,setCompactDate]=useState(()=>typeof window!=='undefined'&&window.matchMedia('(max-width:520px)').matches);
 useEffect(()=>{
  const media=window.matchMedia('(max-width:520px)');
  const update=()=>setCompactDate(media.matches);
  media.addEventListener('change',update);
  return()=>media.removeEventListener('change',update);
 },[]);
 const previousWorkspace=useRef(workspace);
 useEffect(()=>{
  if(previousWorkspace.current===workspace)return;
  previousWorkspace.current=workspace;
  document.querySelector<HTMLElement>('.ww-trip-detail-page [data-workspace-heading]')?.focus();
 },[workspace]);
 const lifecycle=useTripLifecycle(id,!preview),archived=lifecycle.life?.stage==='finished';
 const planPage=requestedBookmark==='places'&&(archived||preview)?'day':requestedBookmark;
 const showDay=planPage==='day',showMap=planPage==='map';
 const {trip,setTrip,storageReadError}=useTrip();
 const [plans,setPlans]=useState<SavedItinerary[]>(()=>preview?[{
  ...validateEditableItinerary({...demo,name:'Melbourne trip example',startDate:localDate(),accommodation:'Central Melbourne (sample)',transport:'Walking and public transport (sample)'}),id:'preview',
 }]:readItineraries());
 const exploreDayKey='wander.trip.explore-day.v1.'+id;
 const requestedDate=new URLSearchParams(location.search).get('date');
 const requestedPlan=plans.find(p=>p.id===id);
 const requestedDayId=requestedDate&&requestedPlan?.days.find((_,i)=>tripDate(requestedPlan.startDate,i)===requestedDate)?.id;
 const [selectedDay,setSelectedDay]=useState(()=>{if(requestedDayId)return requestedDayId;try{return preview?'':localStorage.getItem(exploreDayKey)||sessionStorage.getItem(exploreDayKey)||'';}catch{return '';}});
 useEffect(()=>{if(requestedDayId){setSelectedDay(requestedDayId);try{if(!preview)localStorage.setItem(exploreDayKey,requestedDayId);}catch{/* navigation still works */}}},[exploreDayKey,preview,requestedDayId,location.key]);
 const cityKey=savedTripCityKey(id);
 const [choice,setChoice]=useState<{destination:string;city:EventCity|null}|null>(()=>{
  if(preview)return null;
  try{
   const destination=requestedPlan?.destination;
   return destination?{destination,city:readRememberedTripCity(id,destination,localStorage,sessionStorage)}:null;
  }catch{return null;}
 });
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[dateError,setDateError]=useState('');
 const [pendingArrivalEdit,setArrivalEdit]=useState<{tripId:string;date:string;originalStart:string;originalArrival?:TripArrival;time:string;departureDate:string;mode:'plan'|'open'|''}|null>(null);
 const arrivalEdit=pendingArrivalEdit?.tripId===id?pendingArrivalEdit:null;
 useEffect(()=>{setArrivalEdit(null);setDateError('');},[id]);
 const [downloadNote,setDownloadNote]=useState('');
 const [startConflict,setStartConflict]=useState('');
 const [editor,setEditor]=useState<Editor|null>(null);
 const [paymentEdit,setPaymentEdit]=useState<WorkspacePaymentEdit|null>(null);
 useEffect(()=>{setPaymentEdit(null);},[id]);
 const stopDraft=useRef<StopFormDraft|null>(null),moveDraft=useRef('');
 const [openPipAfterCity,setOpenPipAfterCity]=useState(false);
 const [newPipOpen,setNewPipOpen]=useState(false);
 const newPipDialog=useRef<HTMLDialogElement>(null);
 const [unfavorite,setUnfavorite]=useState(false);
 const actionHead=useRef<HTMLHeadingElement>(null),favoriteFocus=useRef<HTMLLIElement>(null);
 const editorTrigger=useRef<HTMLElement|null>(null);
 const handoffFavorite=typeof location.state?.favoriteId==='string'?location.state.favoriteId:'';
 useEffect(()=>{
  if(planPage==='places'&&handoffFavorite&&favoriteFocus.current){
   favoriteFocus.current.focus({preventScroll:true});
   favoriteFocus.current.scrollIntoView({block:'nearest'});
  }
 },[handoffFavorite,location.key,planPage]);
 useEffect(()=>{
  if(preview)return;
  const refresh=(event: Event)=>{
   if(!(event instanceof StorageEvent)||event.key===null||event.key===itineraryKey) setPlans(readItineraries());
  };
  window.addEventListener('storage',refresh);
  window.addEventListener(itinerariesChanged,refresh);
  return()=>{window.removeEventListener('storage',refresh);window.removeEventListener(itinerariesChanged,refresh);};
 },[preview]);

 const plan=requestedPlan;
 const destination=plan?.destination??'';
 const knownCity=exactDestinationCity(destination);
 const cachedCity=choice?.destination===destination?choice.city:null;
 const mapCity=cachedCity&&isSavedTripCity(destination,cachedCity,true)?cachedCity:
  knownCity&&isSavedTripCity(destination,knownCity)?knownCity:null;
 const [lookupFinished,setLookupFinished]=useState<string|null>(null);
 useEffect(()=>{
  if(workspace!=='plan'||!destination||mapCity)return;
  setLookupFinished(null);
  const controller=new AbortController();
  const timeout=setTimeout(()=>{controller.abort();setLookupFinished(destination);},8000);
  void resolveSavedTripCity(destination,controller.signal).then(city=>{
   if(!city||controller.signal.aborted)return;
   const selected={destination,city};
   setChoice(selected);
   if(!preview)try{localStorage.setItem(cityKey,JSON.stringify(selected));}catch{/* Still available for this visit. */}
  }).catch(()=>{}).finally(()=>{
   clearTimeout(timeout);
   if(!controller.signal.aborted)setLookupFinished(destination);
  });
  return()=>{clearTimeout(timeout);controller.abort();};
 },[cityKey,destination,mapCity,preview,workspace]);
 const resolvingDestination=Boolean(destination&&!mapCity&&lookupFinished!==destination);
 const weather=useTripForecast(workspace!=='plan'||preview||archived?null:mapCity,plan?.startDate??'',plan?tripDate(plan.startDate,plan.days.length-1):'');
 if(!plan)return <Navigate to="/trip" replace/>;
 const dateOverlaps=preview?[]:tripDateOverlaps(plan,plans,true);
 function startWithoutDoubleTravel(reopening=false){
  const fresh=readItineraries(),current=fresh.find(plan=>plan.id===id);
  if(!current)return false;
  if(reopening&&activeJourneysFull()){setStartConflict(activeJourneyLimitMessage());return false;}
  const unresolved=tripDateOverlaps(current,fresh).filter(({canShareBoundary})=>!canShareBoundary);
  if(unresolved.length){setStartConflict('Change the dates in Plan settings before starting. This plan overlaps '+unresolved.map(({plan})=>plan.destination).join(', ')+'.');return false;}
  const pendingTransfer=tripDateOverlaps(current,fresh).some(({first,canShareBoundary,transfer})=>canShareBoundary&&!transfer&&first===current.startDate);
  if(pendingTransfer){setStartConflict('Confirm your arrival details in Plan settings before starting this trip. Its start date is shared with another city.');return false;}
  const conflicts=tripDateOverlaps(current,fresh,true).filter(({plan:other})=>readTripLifecycle(other.id).stage==='traveling');
  if(conflicts.length){setStartConflict('Another trip is already in progress on overlapping dates: '+conflicts.map(({plan:other})=>other.destination).join(', ')+'. End that trip or change the dates first.');return false;}
  setStartConflict('');
  return lifecycle.change(startOrReopenTrip,reopening?'Trip reopened. Visits kept.':'Trip started.');
 }
 const destinationBeforeEdit=plan.destination;
 const dayIndex=Math.max(0,plan.days.findIndex(d=>d.id===selectedDay));
 const active=plan.days[dayIndex],dates=plan.days.map((_,index)=>tripDate(plan.startDate,index)),date=dates[dayIndex];
 const stayChoiceKey=JSON.stringify([id,date]);
 const stayChoice=stayChoices[date];
 const stayAnchors=stayResult.ok?resolveStayDayAnchors(stayResult.stays,date,stayChoice):undefined;
 const unconfirmedStayEndpoint=stayResult.ok&&(['start','return'] as const).some(direction=>{
  if(stayChoice?.[direction]===null)return false;
  return stayResult.stays.some(stay=>!stay.point&&stay.checkIn&&stay.checkOut&&
   (stayChoice?.[direction]===undefined||stayChoice[direction]===stay.id)&&
   (direction==='start'?stay.checkIn<date&&date<=stay.checkOut:stay.checkIn<=date&&date<stay.checkOut));
 });
 const chooseStay=(direction:'start'|'return',value:string)=>{
  if(!currentScope()||!stayResult.ok)return;
  const result=saveTripStayChoice(localStorage,id,date,direction,value===''?undefined:value==='off'?null:value,{ownerId,expectedRevision:stayResult.revision});
  if(result.ok)window.dispatchEvent(new Event(tripStaysChanged));else setError('Accommodation choice could not be saved. Review the latest stay details.');
 };
 const isArrivalDay=plan.arrival?.date===date;
 const budgetLink='/trip?plan='+encodeURIComponent(id)+'&spendingDate='+encodeURIComponent(date)+'#trip-budget';
 const showBudget=!preview&&plan.budget>0;
 const travelerCount=tripTravelerCount(plan.travelerCount);
 const {today,evening}=tripReviewClock(mapCity?.zone);
 const forecastRisk=(on:string)=>mapCity&&weather?tripWeatherForDate(mapCity,on,weather.forecast,weather.seen):undefined;
 const weatherRisk=forecastRisk(date),tomorrow=tripDate(today,1);
 const tomorrowIndex=date===today?dates.indexOf(tomorrow):-1;
 const tomorrowRisk=tomorrowIndex>=0?forecastRisk(tomorrow):undefined;
 const hasVisitedStops=active.items.some(item=>lifecycle.life?.visits.some(visit=>visit.id===item.id));
 const places=preview?[]:destinationSavedPlaces(mapCity,trip.saved.filter(place=>place.kind!=='event'));
 const events=preview?[]:destinationSavedEvents(mapCity,trip.saved);
 const prioritizeHandoff=(rows:SavedPlace[])=>handoffFavorite?
  [...rows.filter(row=>row.id===handoffFavorite),...rows.filter(row=>row.id!==handoffFavorite)]:rows;
 const shownPlaces=prioritizeHandoff(places),shownEvents=prioritizeHandoff(events);
 const removalPlace=editor?.kind==='removeStop'?editor.stop.place:undefined;
 const removalFavorite=removalPlace?trip.saved.find(row=>favoriteMatchesPlace(row,removalPlace)):undefined;

 function rememberDay(dayId:string){try{if(!preview)localStorage.setItem(exploreDayKey,dayId);}catch{/* Stay usable without storage. */}}
 function rememberExploreDay(){rememberDay(active.id);}
 const exploreLink=mapCity?publicExploreLink({...mapCity,label:mapCity.name}):null;
 const exploreAction=(label:string)=>preview?null:exploreLink?
  <Link to={exploreLink} onClick={rememberExploreDay} className="ww-trip-explore-link">{label}</Link>:
  <button type="button" onClick={()=>showEditor({kind:'explore'})}>{label}</button>;
 const placePicker={places,showEstimate:false,city:mapCity,destination:plan.destination,showLookup:!preview,onExplore:rememberExploreDay,onCity:(city:EventCity)=>{
  if(!isSavedTripCity(plan.destination,city,true))return;
  const selected={destination:plan.destination,city};setChoice(selected);
  try{if(!preview)localStorage.setItem(cityKey,JSON.stringify(selected));}catch{/* In-memory selection remains usable. */}
 }};

 function keepSelectedDate(current:SavedItinerary,dayId:string){
  const index=current.days.findIndex(day=>day.id===dayId);
  if(index<0)return;
  const params=new URLSearchParams(location.search),nextDate=tripDate(current.startDate,index);
  if(params.get('date')===nextDate&&!params.has('review'))return;
  params.set('date',nextDate);
  params.delete('review');
  navigate({pathname:location.pathname,search:'?'+params.toString(),hash:location.hash},
   {replace:true,state:location.state,preventScrollReset:true});
 }
 function openDay(nextId: string){
  stopDraft.current=null;moveDraft.current='';
  rememberDay(nextId);setSelectedDay(nextId);setEditor(null);setError('');setMessage('');
  if(plan)keepSelectedDate(plan,nextId);
 }
 function selectDay(index: number){
  const next=plan?.days[index];
  if(next)openDay(next.id);
 }
 function update(patch: ItineraryPatch,feedback?: string,inline=false){
  if(!plan||archived)return;
  try{
   const next=preview?{...plan,...validateEditableItinerary({...plan,...(typeof patch==='function'?patch(plan):patch)})}
    :updateItinerary(window.localStorage,plan.id,current=>{
      const changes=typeof patch==='function'?patch(current):patch;
      if(!changes.days&&!changes.startDate)return changes;
      const nextRange={...current,...changes};
      if(nextRange.startDate!==current.startDate||nextRange.days.length!==current.days.length){
       const latest=readItineraries();
       const before=tripDateOverlaps(current,latest);
       const addedConflict=tripDateOverlaps(nextRange,latest).find(overlap=>!overlap.transfer&&
        !before.some(prior=>prior.plan.id===overlap.plan.id&&!prior.transfer&&prior.first<=overlap.first&&prior.last>=overlap.last));
       if(addedConflict)throw Error(addedConflict.canShareBoundary
        ?'These dates now share a transfer day with '+addedConflict.plan.destination+'. Confirm the arrival details for the trip that starts that day.'
        :'These trip dates overlap '+addedConflict.plan.destination+'. Choose non-overlapping dates, or share only the transfer day.');
      }
      return {...changes,days:withLegacyEventDates(current,changes.days??current.days,events)};
     });
   setPlans(old=>old.map(p=>p.id===next.id?next:p));
   setError('');
   if(feedback){setMessage(feedback);setDownloadNote('');}
   return next;
  }catch(e){if(inline)throw e;setError(e instanceof Error?e.message:'Could not update this trip.');}
 }
 function editStartDate(nextDate:string){
  if(!plan||!validDate(nextDate))return;
  const needsArrival=plan.arrival||(!preview&&tripDateOverlaps({...plan,startDate:nextDate,arrival:undefined},readItineraries()).some(
   row=>row.canShareBoundary&&!row.transfer&&nextDate===row.first));
  setDateError('');
  if(needsArrival){
   setArrivalEdit({tripId:plan.id,date:nextDate,originalStart:plan.startDate,originalArrival:plan.arrival,time:'',departureDate:'',mode:''});
   return;
  }
  setArrivalEdit(null);
  try{update({startDate:nextDate},'Start date updated.',true);setStartConflict('');}
  catch(issue){setDateError(issue instanceof Error?issue.message:'Start date could not be changed.');}
 }
 function confirmArrivalEdit(){
  if(!arrivalEdit)return;
  const {date,originalStart,originalArrival,time,departureDate,mode}=arrivalEdit;
  if(!mode||(time&&!validArrivalTime(time))||(mode==='plan'&&!time)){
   setDateError('Choose whether to plan after arrival. Enter the local arrival time if you want to plan that day.');return;
  }
  if(departureDate&&(!validDate(departureDate)||departureDate>date)){
   setDateError('Departure cannot be after arrival.');return;
  }
  const arrival={date,planThatDay:mode==='plan',...(time?{time}:{}),...(departureDate?{departureDate}:{})};
  try{
   const next=update(current=>{
    if(current.startDate!==originalStart||JSON.stringify(current.arrival)!==JSON.stringify(originalArrival))
     throw Error('The trip dates or arrival details changed. Cancel and review them again.');
    return {startDate:date,arrival};
   },'Arrival details confirmed.',true);
   if(next){setArrivalEdit(null);setDateError('');setStartConflict('');}
  }catch(issue){setDateError(issue instanceof Error?issue.message:'Arrival details could not be changed.');}
 }
 function changeDays(transform: (days: EditableDay[],current:SavedItinerary)=>EditableDay[],feedback: string,nextFocus?: (next: SavedItinerary)=>string){
  const next=update(old=>({days:transform(old.days,old)}),feedback);
  if(!next)return false;
  if(nextFocus){const nextId=nextFocus(next);rememberDay(nextId);setSelectedDay(nextId);keepSelectedDate(next,nextId);}
  stopDraft.current=null;moveDraft.current='';setEditor(null);
  window.requestAnimationFrame(()=>actionHead.current?.focus({preventScroll:true}));
  return true;
 }
 function renderSavedPlace(place:SavedPlace){
  const isEvent=place.kind==='event';
  const duplicate=(day:EditableDay)=>day.items.some(stop=>stopMatchesFavorite(stop,place));
  const alreadyAdded=duplicate(active),eligible=canPlan(place,date);
  const eventListing=isEvent?scheduledEvent(place):undefined;
  const highlighted=handoffFavorite===place.id;
  const point=coordinate(place.latitude,place.longitude);
  const pin=point&&mapCity&&distanceKm(mapCity,point)<=40
   ?{id:place.id,name:place.name,latitude:point.lat,longitude:point.lng}:undefined;
  const reason=alreadyAdded?'Added':!eligible?'Not listed for this day':'Add to day';
  return <li key={place.id} ref={highlighted?favoriteFocus:undefined} tabIndex={highlighted?-1:undefined} className={highlighted?'ww-favorite-handoff':''}><div><strong>{place.name}</strong>{place.address&&<small>{place.address}</small>}{eventListing&&<small>Listed dates: {eventDatesLabel(eventListing)}</small>}</div>
   <button type="button" className="ww-secondary" disabled={alreadyAdded||!eligible||(!isEvent&&!pin)}
     aria-label={alreadyAdded?place.name+' already on this day':!eligible?place.name+' is not listed for this day':'Add '+place.name+' to this day'}
     onClick={()=>changeDays((days,current)=>{
      const index=days.findIndex(day=>day.id===active.id);
      if(index<0||current.destination!==destinationBeforeEdit)throw Error('This trip changed. Choose a day again.');
      if(!canPlan(place,tripDate(current.startDate,index)))throw Error('This event is not listed for this day.');
      if(duplicate(days[index]))throw Error('This place is already on this day.');
      return addTripStop(days,active.id,{title:place.name,time:'',category:place.kind==='food'?'Food':isEvent?'Event':'Sightseeing',estimate:null,...(pin?{place:pin}:{}),...(eventListing?{eventListing}:{})});
     },place.name+' added to this day.')}>{reason}</button>
  </li>;
 }
 function addDay(){
  const dayId=newItineraryItemId();
  changeDays(days=>addTripDay(days,dayId),'Day added.',()=>dayId);
 }
 function removeDay(day: EditableDay){
  changeDays(days=>removeTripDay(days,day.id,day.items.map(stop=>stop.id)),
   dayIndex<(plan?.days.length??1)-1?'Day removed. Later dates moved one day earlier.':'Day removed.',
   next=>next.days[Math.min(dayIndex,next.days.length-1)].id);
 }
 function moveTo(target: string,stop?: EditableActivity){
  const targetIndex=plan?.days.findIndex(d=>d.id===target)??-1;
  const count=stop?1:active.items.length;
  changeDays(days=>moveTripStops(days,active.id,target,stop?.id),targetIndex<0?'Stops moved.':(count===1?'Stop moved':'Stops moved')+' to Day '+(targetIndex+1)+'.',()=>target);
 }
 function saveOffline(){
  try{
   // Use the current saved view, not a previous export.
   if(!plan)return;
   const safeDays=plan.days.map(day=>({...day,items:day.items.map(stop=>isPinOutsideTripCity(mapCity,stop.place)?{...stop,place:undefined}:stop)}));
   downloadOfflineTrip({...plan,days:safeDays},trip.saved);
   setDownloadNote('Open the file from Files or Downloads. Confirmed stops are shown in an offline overview, not a street map.');
  }catch{setDownloadNote('Could not download this trip. Try again before you go offline.');}
 }
 async function removePlan(){
  if(!window.confirm('Permanently delete '+(plan?.name||'this trip')+' from this device? This cannot be undone. The plan, its accommodation and recorded trip progress are removed; separate payments, favorites and backups are kept.'))return;
  try{
   if(preview){navigate('/trip');return;}
   await withWorkspaceLock(async()=>{
    if(!currentScope())throw Error('Wait for account verification before deleting the trip.');
    deleteTripWithStays(localStorage,id,ownerId);
   });
   try{localStorage.removeItem(exploreDayKey);localStorage.removeItem(cityKey);sessionStorage.removeItem(cityKey);}catch{/* Do not block removal over navigation metadata. */}
   try{removeTripLifecycle(id);}catch{/* Do not block removal over local trip status. */}
   const other=readItineraries()[0];
   navigate(other?'/trip/pip/'+encodeURIComponent(other.id):'/trip',{replace:true});
  }catch(e){setError(e instanceof Error?e.message:'Could not delete this trip.');}
 }
 function showEditor(next: Editor,trigger?:HTMLElement){
  editorTrigger.current=trigger??(document.activeElement instanceof HTMLElement?document.activeElement:null);
  stopDraft.current=null;moveDraft.current='';
  setUnfavorite(false);setEditor(next);setMessage('');setError('');
 }
 function cancelEditor(){
  const trigger=editorTrigger.current;
  editorTrigger.current=null;stopDraft.current=null;moveDraft.current='';setEditor(null);setError('');
  if(editor?.kind!=='pipCity')window.requestAnimationFrame(()=>{
   const target=trigger?.isConnected&&trigger!==document.body?trigger:actionHead.current;
   target?.focus({preventScroll:true});
  });
 }
 const selectOptions=plan.days.flatMap((d,index)=>d.id===active.id?[]:[{id:d.id,label:'Day '+(index+1)+' · '+dates[index]}]);
 const isMoving=editor?.kind==='moveDay'||editor?.kind==='moveStop';
 const datedActive=withLegacyEventDates(plan,plan.days,events)[dayIndex]??active;
 const fixedEventStops=new Set(datedActive.items.filter(stop=>stop.eventListing).map(stop=>stop.id));
 const selectedMoves=editor?.kind==='moveStop'?datedActive.items.filter(stop=>stop.id===editor.stop.id):datedActive.items;
 const eligibleMoveOptions=isMoving?selectOptions.filter(option=>{
  const targetDate=dates[plan.days.findIndex(d=>d.id===option.id)];
  return selectedMoves.every(stop=>!stop.eventListing||eventOccursOn(stop.eventListing,targetDate));
 }):selectOptions;
 const emptyTrip=!plan.days.some(day=>day.items.length);
 const fillGaps=(!preview&&!archived&&(mapCity?<PipFillTrip key={plan.destination+':'+mapCity.lat+':'+mapCity.lng+':'+stayScopeKey+':'+stayRevisionKey} plan={plan} city={mapCity} lodgingAnchor={day=>stayResult.ok?lodgingAnchorForPip(stayResult.stays,day,stayChoices[day]):{unresolved:true}}
    places={places} notBefore={today} explore={exploreLink} dayIndex={dayIndex} autoOpen={openPipAfterCity} autoDraftOnOpen={emptyTrip&&Boolean(plan.arrival&&!plan.arrival.planThatDay)} onClose={()=>setOpenPipAfterCity(false)}
    onApply={(snapshot,slots)=>changeDays((_,current)=>{
     if(readTripLifecycle(current.id).stage==='finished')throw Error('This trip was archived.');
     const freshStays=readStays();
     if(freshStays.ok!==stayResult.ok||freshStays.ok&&stayResult.ok&&freshStays.revision!==stayResult.revision)throw Error('Accommodation changed. Get a new suggestion before saving.');
     return applyTripFill(current,snapshot,slots);
    },
     slots.length===1?'1 stop added to your trip.':slots.length+' stops added to your trip.')}/>:
   <div className="ww-pip-fill"><div className="ww-pip-fill-copy"><div className="ww-pip-fill-title"><PipMascot/><strong>Add stops to this trip</strong></div>
    <p>Confirm a destination city to draft stops for this trip.</p></div>
    <button type="button" className="ww-pip-fill-primary" aria-expanded={editor?.kind==='pipCity'} onClick={()=>showEditor({kind:'pipCity'})}>Draft with Pip</button>
   </div>));
 const savedPlaces=(!preview&&!archived&&<section className="ww-trip-inline ww-trip-day-favorites" aria-label="Saved places for this city">
    <header className="ww-saved-places-heading">
     <h3>{mapCity?'Saved places near '+mapCity.name:'Find places for this itinerary'}</h3>
     {editor?.kind!=='explore'&&<div className="ww-saved-places-action">{exploreAction(mapCity?'Explore '+mapCity.name:'Choose city to explore')}</div>}
    </header>
    {places.length?<><p className="ww-small">Add a saved place to this day. You can change the time later.</p>
     <ul>{shownPlaces.slice(0,4).map(renderSavedPlace)}</ul>
     {places.length>4&&<details><summary>Show all {places.length} saved places</summary><ul>{shownPlaces.slice(4).map(renderSavedPlace)}</ul></details>}
    </>:!events.length&&<p>{mapCity?'No saved places near '+mapCity.name+'. Browse Explore and save a place to see it here.':resolvingDestination?'Finding the saved destination…':'Map location for the saved destination isn’t verified yet. You can still add stops without map pins.'}</p>}
    {events.length>0&&<><h4>Saved events</h4><p className="ww-small">Choose a day when the event is listed.</p>
     <ul>{shownEvents.slice(0,4).map(renderSavedPlace)}</ul>
     {events.length>4&&<details><summary>Show all {events.length} saved events</summary><ul>{shownEvents.slice(4).map(renderSavedPlace)}</ul></details>}</>}
   </section>);
 return <main className="ww-page ww-trip-detail-page"><div className="ww-shell">
  <nav className="ww-itinerary-backbar" aria-label="Plan navigation"><Link to="/trip#trip-plans">← All trips</Link></nav>
  {!preview&&id&&location.state?.justSavedTrip===id&&<div className="ww-trip-saved">
   <span className="ww-trip-saved-icon" aria-hidden="true">✓</span>
   <div role="status"><strong>Trip saved</strong></div>
   <Link to="/trip#trip-plans">Go to My Trip</Link>
  </div>}
  <header className="ww-heading ww-trip-detail-head"><div>
   {preview&&<span className="ww-kicker">SAMPLE PLAN</span>}
   <h1 className={preview?'ww-trip-sample-title':undefined}>{preview?demo.destination:plan.name||plan.destination}</h1>
   {plan.departureCity&&<p><strong>From:</strong> {tripCityLabel(plan.departureCity)||plan.departureCity}</p>}
   {plan.arrival?.departureDate&&<p>Depart {plan.arrival.departureDate} · Arrive {plan.arrival.date}{plan.arrival.time?' at '+plan.arrival.time+' local time':''}</p>}
   {!preview&&<p>{(mapCity&&tripCityLabel(mapCity.name,mapCity.country))||tripCityLabel(plan.destination)||plan.destination}{travelerCount>1?' · '+travelerCount+' travelers':''}</p>}
   {preview&&<p>Sample data only. Edits are not saved. Times and costs are examples.</p>}
   {!preview&&plan.budgetIntent==='free'&&<p className="ww-small">Free / no spending planned</p>}
  </div>
  </header>
  <ItineraryWorkspaceNav active={workspace}/>
  {workspace==='overview'&&<ItineraryWorkspaceOverview plan={plan} dates={dates} preview={preview} stage={lifecycle.life?.stage} travelers={travelerCount} city={mapCity}/>}
  {workspace==='plan'&&<>
  <nav className="ww-view-tabs ww-plan-bookmarks" aria-label="My Plan bookmarks">
   {([{id:'day',label:'Day'},{id:'map',label:'Map'},{id:'places',label:'Find places'},{id:'settings',label:'Settings'}] as const).filter(page=>page.id!=='places'||!preview&&!archived).map(({id,label})=>
    <Link key={id} to={planPageTo(id)} state={location.state} preventScrollReset aria-current={planPage===id?'page':undefined}>{label}</Link>)}
  </nav>
  <TripDateOverlapNotice overlaps={dateOverlaps}/>
  <section hidden={!showDay&&!showMap} id="trip-workspace-plan" className="ww-panel ww-trip-panel ww-trip-day-panel" aria-label="Itinerary">
   <header className="ww-trip-section-heading">
    <div><span className="ww-kicker">{showMap?'ROUTE MAP':'DAY PLAN'} · {plan.days.length} {plan.days.length===1?'DAY':'DAYS'}</span>
     <h2 className="ww-section-title" data-workspace-heading={showDay||showMap?true:undefined} tabIndex={-1} ref={actionHead}>Day {dayIndex+1} · {date}</h2>
    </div>
   </header>
   <div className="ww-myplan-toolbar" data-plan-map={showMap||undefined}>
   <div className="ww-trip-day-nav" aria-label="Choose itinerary day">
    <ActionButton className="ww-secondary" aria-label="Previous day" disabled={dayIndex===0} onClick={()=>selectDay(dayIndex-1)}><FiChevronLeft aria-hidden="true"/> <span>Previous</span></ActionButton>
    <select aria-label="Itinerary day" value={active.id} onChange={event=>openDay(event.target.value)}>
     {plan.days.map((d,index)=><option key={d.id} value={d.id} aria-label={compactDate?'Day '+(index+1)+' · '+dates[index]:undefined}>{compactDate?itineraryShortDate.format(new Date(dates[index]+'T12:00:00Z')):'Day '+(index+1)+' of '+plan.days.length+' · '+dates[index]}</option>)}
    </select>
    <ActionButton className="ww-secondary" aria-label="Next day" disabled={dayIndex===plan.days.length-1} onClick={()=>selectDay(dayIndex+1)}><span>Next</span> <FiChevronRight aria-hidden="true"/></ActionButton>
   </div>


   {showDay&&<div className="ww-trip-calendar-controls ww-workspace-date-tools"><ItineraryCalendar surface="calendar" dates={dates} active={dayIndex} onSelect={selectDay} accommodation={plan.accommodation} transport={plan.transport} preview={preview} onDayPicked={()=>requestAnimationFrame(()=>actionHead.current?.focus({preventScroll:true}))}/></div>}

    {showDay&&!archived&&<div className="ww-trip-actions">
     <ActionButton variant="primary" className="ww-trip-primary" onClick={event=>showEditor({kind:'add'},event.currentTarget)}><FiPlus aria-hidden="true"/> Add stop</ActionButton>
    </div>}
   </div>
   <div hidden={!showDay} className="ww-split-plan-day-tools">
   <div className="ww-trip-calendar-controls"><ItineraryCalendar surface="logistics" dates={dates} active={dayIndex} onSelect={selectDay} accommodation={plan.accommodation} transport={plan.transport} preview={preview} onDayPicked={()=>requestAnimationFrame(()=>actionHead.current?.focus({preventScroll:true}))}
    onSaveLogistics={archived?undefined:details=>{update(details,undefined,true);}}
    staySummary={usableStayScope&&(!stayResult.ok||stayResult.stays.length>0||plan.accommodation)?<StaySummary result={stayResult} date={date} legacy={plan.accommodation} first={dates[0]} last={dates[dates.length-1]}/>:undefined} openStayEditor={!archived&&!!incomingStay&&showDay} onStayClose={clearStayHandoff}
    stayEditor={!usableStayScope?<p role="status">{stayScope.unavailable?'Verify your account to open saved accommodation.':'Checking accommodation access…'}</p>:<><AccommodationEditor key={id+':'+stayScopeKey+':'+(incomingStay?.name??'saved')} result={stayResult} tripId={id} currency={plan.currency} first={dates[0]} last={dates[dates.length-1]} city={mapCity} destination={plan.destination} selectedDate={date} seed={!archived?incomingStay:undefined}
     onSave={preview||archived?undefined:saveStays}
     onExport={preview||archived?undefined:()=>{
      try{if(!currentScope())return;const result=exportTripStays(localStorage,id,ownerId);if(!result.ok){setError('Accommodation backup could not be read.');return;}
       const url=URL.createObjectURL(new Blob([result.text],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='wanderwhiz-accommodation.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }catch{setError('Accommodation backup could not be downloaded.');}
     }}/>{!archived&&hasGuestStayCopy()&&<button type="button" className="ww-secondary" onClick={copyGuestStays}>Copy accommodation from guest mode</button>}</>} /></div>
   {!preview&&!archived&&emptyTrip&&<p className="ww-small"><Link to={planPageTo('places')} state={location.state} preventScrollReset>Find suggested stops with Pip</Link></p>}
   {!preview&&mapCity?.zone&&lifecycle.life?.stage==='traveling'&&<TripAdjustment
    key={active.id+':'+date+':'+location.key} plan={plan} day={active} date={date} life={lifecycle.life}
    zone={mapCity.zone} places={places} opened={requestedDate===date&&new URLSearchParams(location.search).get('review')==='weather'}
    onApply={(review,place)=>changeDays((_,fresh)=>{
     if(fresh.destination!==plan.destination)throw Error('The destination changed. Reopen this trip day before adjusting it.');
     return verifyTripAdjustment(fresh,readTripLifecycle(fresh.id),mapCity.zone!,date,active.id,review,place);
    },'Stop replaced.')}/>}

   {editor?.kind==='add'&&<StopForm draft={stopDraft} key={editor.kind} {...placePicker} currency={plan.currency} onCancel={cancelEditor}
    onSave={stop=>changeDays(days=>addTripStop(days,active.id,stop),'Stop added.')}/>}
   {(editor?.kind==='edit'||editor?.kind==='confirmLocation'||editor?.kind==='swapPlace')&&<StopForm draft={stopDraft} key={editor.kind+editor.stop.id} stop={editor.stop} {...placePicker}
    locationOnly={editor.kind==='confirmLocation'} swapPlace={editor.kind==='swapPlace'} currency={plan.currency} onCancel={cancelEditor}
    onSave={(stop:ItineraryActivity,savedPlace?:SavedPlace)=>{
     const ok=changeDays((days,current)=>{
      if(editor.kind==='swapPlace'){
       const life=readTripLifecycle(current.id);
       if(life.stage==='finished'||fixedEventStops.has(editor.stop.id)||life.visits.some(v=>v.id===editor.stop.id))throw Error('This stop is a dated event, has been visited, or the trip is archived. It was not replaced.');
       const point=coordinate(stop.place?.latitude,stop.place?.longitude);
       const normalized=(value:string)=>value.normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g,' ');
       if(!stop.place||!point)throw Error('This place could not be confirmed. Choose a different place.');
       const selection=stop.place;
       const samePlace=(item:EditableActivity)=>item.place&&(item.place.id===selection.id||
        (normalized(item.place.name)===normalized(selection.name)&&distanceKm(point,item.place)<0.1));
       if(samePlace(editor.stop))throw Error('This is the current place. Choose a different place.');
       if(days.find(d=>d.id===active.id)?.items.some(item=>item.id!==editor.stop.id&&samePlace(item)))
        throw Error('That place is already on this day. Choose a different place.');
      }
      return editTripStop(days,active.id,editor.stop.id,stop,editor.stop);
     },editor.kind==='confirmLocation'?'Map location confirmed.':editor.kind==='swapPlace'?'Stop replaced.':'Stop updated.');
     if(ok&&editor.kind!=='swapPlace'&&!preview&&plan.source!=='manual'&&stop.place&&stop.place.id!==editor.stop.place?.id)setTrip(t=>saveConfirmedStopFavorites(t,[stop],mapCity?.name||plan.destination,savedPlace?[savedPlace]:[]));
    }}/>}
   {(editor?.kind==='moveDay'||editor?.kind==='moveStop')&&<MoveStopsForm draft={moveDraft}
    key={editor.kind==='moveDay'?'all':editor.stop.id} options={eligibleMoveOptions} limitedByEventDates={eligibleMoveOptions.length<selectOptions.length} wholeDay={editor.kind==='moveDay'} onCancel={cancelEditor}
    onMove={target=>moveTo(target,editor.kind==='moveStop'?editor.stop:undefined)}/>}
   {editor?.kind==='removeStop'&&<div className="ww-trip-inline" role="group" aria-label="Confirm stop removal">
    <h3>Remove this stop?</h3><p>“{editor.stop.title}” will be removed from the itinerary.</p>
    {removalFavorite&&!preview&&<label><input type="checkbox" checked={unfavorite} onChange={e=>setUnfavorite(e.target.checked)}/> Also remove {removalFavorite.name} from My favorites</label>}
    <div className="ww-trip-actions">
     <button type="button" className="ww-trip-danger" onClick={()=>{
      const ok=changeDays(days=>removeTripStop(days,active.id,editor.stop.id,editor.stop),'Stop removed.');
      if(ok&&unfavorite&&removalFavorite&&!preview)setTrip(t=>({...t,saved:t.saved.filter(row=>row.id!==removalFavorite.id)}));
     }}>Confirm removal</button>
     <button type="button" className="ww-secondary" onClick={cancelEditor}>Cancel</button>
    </div>
   </div>}
   {editor?.kind==='removeDay'&&<div className="ww-trip-inline" role="group" aria-label="Confirm removing day">
    <h3>Remove Day {editor.day.day}?</h3>
    <p>This removes {editor.day.items.length} {editor.day.items.length===1?'stop':'stops'} and moves later days one day earlier. Move the stops first to keep them.</p>
    <div className="ww-trip-actions">
     <button type="button" className="ww-trip-danger" onClick={()=>removeDay(editor.day)}>Confirm day removal</button>
     {selectOptions.length>0&&<button type="button" className="ww-secondary" onClick={()=>showEditor({kind:'moveDay'})}>Move stops instead</button>}
     <button type="button" className="ww-secondary" onClick={cancelEditor}>Cancel</button>
    </div>
   </div>}
   </div>
   {error&&(showDay||showMap)&&<p role="alert" className="ww-trip-feedback ww-trip-error">{error}</p>}
   {message&&(showDay||showMap)&&<p role="status" className="ww-trip-feedback">{message}</p>}
   {showMap&&stayAnchors&&(unconfirmedStayEndpoint||stayAnchors.needsChoice||stayAnchors.options.start.length>0||stayAnchors.options.return.length>0)&&<details className="ww-trip-inline" key={stayChoiceKey} open={stayAnchors.needsChoice||unconfirmedStayEndpoint||undefined}>
    <summary>Accommodation route endpoints</summary><p className="ww-small">Your choices are saved for this day.</p>
    {stayAnchors.needsChoice&&<p className="ww-small">More than one stay may match, or the chosen location has changed. Choose a hotel or turn off the endpoint.</p>}
    {unconfirmedStayEndpoint&&<p className="ww-small">A stay has no confirmed map location. Route totals do not include that endpoint. Set its location in Stay &amp; transport, or turn it off.</p>}
    <p className="ww-small">{stayAnchors.start?'Depart: '+stayAnchors.start.name:'No accommodation departure'} · {stayAnchors.return?'Return: '+stayAnchors.return.name:'No accommodation return'}</p>
    <div className="ww-trip-settings-fields">{(['start','return'] as const).map(direction=><label key={direction}>{direction==='start'?'Depart from':'Return to'}<select value={stayChoice?.[direction]===null?'off':stayChoice?.[direction]??''} onChange={e=>chooseStay(direction,e.target.value)}>
     <option value="">Automatic (one matching confirmed stay)</option><option value="off">Do not use a stay</option>
     {stayChoice?.[direction]&& !stayAnchors.options[direction].some(option=>option.id===stayChoice[direction])&&<option value={stayChoice[direction]} disabled>Previously selected stay needs review</option>}
     {stayAnchors.options[direction].map(({id,name})=><option key={id} value={id}>{name}</option>)}
    </select></label>)}</div>
   </details>}
   <div className="ww-trip-manual-focus" role={showDay?'group':undefined} aria-label={showDay?'Edit or reorder day stops':undefined}>
   <ItineraryDayMap stayAnchors={stayAnchors} routeDate={date} key={active.id} panel={showMap?'map':showDay?'day':'inactive'}
    onOpenMap={()=>navigate(planPageTo('map'),{state:location.state,preventScrollReset:true})} items={active.items} city={mapCity} destinationName={plan.destination} resolvingDestination={resolvingDestination}
    lockedStopIds={new Set(lifecycle.life?.visits.map(v=>v.id))}
    onApplyOrder={archived||preview||lifecycle.life?.stage==='traveling'?undefined:(ids)=>{
     const snapshot=JSON.stringify(active.items);
     update(current=>({days:current.days.map(day=>{
      if(day.id!==active.id)return day;
      if(JSON.stringify(day.items)!==snapshot||ids.length!==day.items.length||new Set(ids).size!==ids.length)throw Error('This day changed. Compare routes again before applying.');
      const byId=new Map(day.items.map(stop=>[stop.id,stop]));
      return {...day,items:ids.map(id=>{const stop=byId.get(id);if(!stop)throw Error('This day changed.');return stop;})};
     })}),'Suggested stop order applied.');
    }}
    onReorder={archived?undefined:(itemId,anchorId,side)=>{
    const next=update(old=>({days:reorderTripStop(old.days,active.id,itemId,anchorId,side)}));
    const reordered=next?.days.find(day=>day.id===active.id)?.items;
    const position=reordered?.findIndex(item=>item.id===itemId)??-1;
    if(reordered&&position>=0){setMessage('Moved '+reordered[position].title+' to stop '+(position+1)+' of '+reordered.length+'.');setDownloadNote('');}
   }}>
    {(stop,showOnMap)=> <>
     <div className="ww-trip-stop-copy">
      <h3>{stop.title}</h3>
      <p>{[stop.time,stop.category].filter(Boolean).join(' · ')}</p>
       {stop.eventListing&&<p className="ww-small">Listed dates: {eventDatesLabel(stop.eventListing)}{stop.eventListing.url&&<> · <a href={stop.eventListing.url} target="_blank" rel="noopener noreferrer">{stop.eventListing.source||'Original listing'}</a></>}{!stop.eventListing.url&&stop.eventListing.source&&<> · {stop.eventListing.source}</>}</p>}
      {lifecycle.life?.visits.some(visit=>visit.id===stop.id)&&<p className="ww-small">Visited</p>}
      {lifecycle.life?.visits.some(visit=>visit.id!==stop.id&&visit.placeId&&visit.placeId===stop.place?.id&&visit.date<date)&&<p className="ww-small">Previously visited · revisit allowed</p>}
      {!archived&&stop.place&&plan.days.some(day=>day.id!==active.id&&day.items.some(item=>item.place?.id===stop.place?.id))&&<p className="ww-small">Also planned on another day</p>}
      {(!stop.place||isPinOutsideTripCity(mapCity,stop.place))&&<p className="ww-itinerary-no-location">No confirmed map location</p>}
      <div className="ww-trip-stop-controls">
      {stop.place&&!isPinOutsideTripCity(mapCity,stop.place)?<button type="button" className="ww-trip-pin-link" aria-label={'Show on map: '+stop.title} onClick={showOnMap}><FiMapPin aria-hidden="true"/> <span>Show on map</span></button>:!preview&&!archived&&
       <button type="button" className="ww-trip-pin-link" aria-label={'Confirm map location for '+stop.title} onClick={()=>showEditor({kind:'confirmLocation',stop})}>{stop.place?'Recheck map location':'Confirm map location'}</button>}
      {!preview&&!archived&&mapCity&&!fixedEventStops.has(stop.id)&&!lifecycle.life?.visits.some(visit=>visit.id===stop.id)&&
       <button type="button" className="ww-trip-pin-link ww-trip-swap-link" aria-label={'Change place for '+stop.title} onClick={event=>showEditor({kind:'swapPlace',stop},event.currentTarget)}><FiRepeat aria-hidden="true"/> <span>Change place</span></button>}
      </div>
     </div>
     {!archived&&<details className="ww-trip-overflow ww-stop-options" onKeyDown={closeStopMenuOnEscape}>
      <summary aria-label={'Options for '+stop.title} title="Stop options"><FiMoreHorizontal aria-hidden="true"/></summary>
      <div>
       <button type="button" onClick={event=>{closeMenu(event);showEditor({kind:'edit',stop});}}><FiEdit2 aria-hidden="true"/> Edit stop</button>
       <button type="button" disabled={!selectOptions.length} onClick={event=>{closeMenu(event);showEditor({kind:'moveStop',stop});}}><FiArrowRight aria-hidden="true"/> Move to another day</button>
       <button className="ww-stop-remove" type="button" onClick={event=>{closeMenu(event);showEditor({kind:'removeStop',stop});}}><FiTrash2 aria-hidden="true"/> Remove stop</button>
      </div>
     </details>}
    </>}
   </ItineraryDayMap>
   </div>
   <div hidden={!showDay} className="ww-split-plan-day-tools">
   {lifecycle.life?.stage==='traveling'&&<TripDayReview key={active.id+':'+date} active={active} date={date} allowReview={date<=today}
    showEveningPrompt={date===today&&evening} life={lifecycle.life} change={lifecycle.change}/>}
   {!preview&&!archived&&isArrivalDay&&<p className="ww-small">{plan.arrival?.planThatDay?'Use Draft with Pip for arrival day so suggested stops have times after you arrive.':'Arrival day is left open.'}</p>}
   <div className="ww-trip-day-secondary">



     {mapCity&&!preview&&<div className="ww-trip-associated-guides">
      <TripWeatherDialog key={active.id+':'+date+':'+mapCity.lat+':'+mapCity.lng}
       tripId={id} dayId={active.id} city={plan.destination} date={date} risk={weatherRisk}
       forecastDay={weather?reliableCityForecastDay(mapCity,date,weather.forecast,weather.seen)??undefined:undefined}
       allowAuto={planPage==='day'&&!archived&&!editor&&location.state?.justSavedTrip!==id&&new URLSearchParams(location.search).get('review')!=='weather'}
       onClear={!archived&&!hasVisitedStops&&active.items.length?()=>changeDays((days,current)=>{
        const sameDay=days.find(day=>day.id===active.id);
        const life=readTripLifecycleForWrite(current.id);
        if(current.startDate!==plan.startDate||current.destination!==plan.destination||life.stage==='finished'||JSON.stringify(sameDay?.items)!==JSON.stringify(active.items)||
         active.items.some(item=>life.visits.some(visit=>visit.id===item.id)))throw Error('This day changed. Review it again before removing any stops.');
        return days.map(day=>day.id===active.id?{...day,items:[]}:day);
       },'This day is open. The trip dates are unchanged.'):undefined}
       onReschedule={!archived&&!hasVisitedStops&&active.items.length&&selectOptions.length?trigger=>showEditor({kind:'moveDay'},trigger):undefined}/>
      <Link to={tripDiscoveryLink('/events',mapCity,date,id)} aria-label={AGENDA_LABEL+' for this day'}><FiCalendar aria-hidden="true"/> {AGENDA_LABEL}</Link>
     </div>}

   {mapCity&&tomorrowRisk&&<TripWeatherNotice key={'tomorrow:'+tomorrow} city={plan.destination} date={tomorrow} risk={tomorrowRisk}
    soon onView={()=>{selectDay(tomorrowIndex);requestAnimationFrame(()=>actionHead.current?.focus());}}/>}

   <TripTimeConflicts items={active.items}/>
    {!archived&&<div className="ww-trip-actions">
     <button type="button" className="ww-secondary" onClick={addDay} disabled={plan.days.length>=MAX_TRIP_DAYS}><FiPlus aria-hidden="true"/> Add day</button>
     <details className="ww-trip-overflow ww-trip-day-actions">
      <summary aria-label="Day options">Day options</summary>
      <div>
       <button type="button" disabled={!active.items.length||!selectOptions.length} onClick={event=>{closeMenu(event);showEditor({kind:'moveDay'});}}>Move all stops</button>
       <button type="button" disabled={plan.days.length===1} onClick={event=>{
        closeMenu(event);
        if(active.items.length)showEditor({kind:'removeDay',day:active});
        else removeDay(active);
       }}>Remove day</button>
      </div>
     </details>

    </div>}
   </div>
   {!preview&&!archived&&(active.items.length>0||showBudget)&&<TripDecisionReview
    key={JSON.stringify([id,active.id,date,mapCity])} plan={{...plan,days:withLegacyEventDates(plan,plan.days,events)}} day={datedActive} date={date} city={mapCity} expenses={storageReadError?null:trip.expenses} budgetLink={budgetLink}
    timeRepair={mapCity?.zone&&lifecycle.life?{
     life:lifecycle.life,getClock:()=>destinationClock(mapCity.zone!),
     onApply:review=>changeDays((_,fresh)=>{
      if(fresh.destination!==plan.destination||review.scope.dayId!==active.id||review.scope.date!==date)throw Error('The destination or day changed. Reopen this trip day before adjusting it.');
      return applyTripTimeRepair({...fresh,days:withLegacyEventDates(fresh,fresh.days,events)},readTripLifecycleForWrite(fresh.id),destinationClock(mapCity.zone!),review);
     },'Time change saved.'),
    }:undefined}/>}
   {!preview&&!archived&&!weatherRisk&&!isArrivalDay&&lifecycle.life&&mapCity&&<PipDayReplan key={active.id+':'+date+':'+plan.destination+':'+JSON.stringify(active.items.map(item=>item.id))}
    plan={plan} day={active} life={lifecycle.life} city={mapCity} places={places}
    onApply={review=>changeDays((days,current)=>{
     const latest=days.find(day=>day.id===active.id);
     const freshLife=readTripLifecycle(current.id);
     if(latest&&current.arrival?.date===tripDate(current.startDate,days.indexOf(latest)))
      throw Error('Use Draft with Pip to schedule arrival day after your arrival time.');
     if(!latest||dayReplanSnapshot(current,latest,freshLife)!==review.snapshot)throw Error('This day changed. Get a new suggestion before saving.');
     if(review.added.some(old=>!places.some(place=>place.id===old.id&&place.name===old.name&&place.latitude===old.latitude&&place.longitude===old.longitude&&
      (current.budgetIntent!=='free'||place.admission==='free'))))
      throw Error('A selected favorite changed. Get a new suggestion before saving.');
     return days.map(day=>day.id===latest.id?{...day,items:review.items}:day);
    },'Day plan updated.')}/>}
   </div>
  </section>

  {!preview&&!archived&&<section hidden={planPage!=='places'} id="trip-workspace-places" className="ww-plan-bookmark-panel" aria-labelledby="trip-find-places">
   <h2 id="trip-find-places" className="ww-section-title" data-workspace-heading={planPage==='places'?true:undefined} tabIndex={-1}>Find places</h2>
   <label className="ww-plan-places-date">Add places to <select aria-label="Add places to" value={active.id} onChange={event=>openDay(event.target.value)}>
    {plan.days.map((day,index)=><option key={day.id} value={day.id}>Day {index+1} · {dates[index]}</option>)}
   </select></label>
   {message&&planPage==='places'&&<p role="status" className="ww-trip-feedback">{message}</p>}
   {error&&planPage==='places'&&<p role="alert" className="ww-trip-feedback ww-trip-error">{error}</p>}
   {savedPlaces}
   {fillGaps&&<div id="trip-pip-actions">{fillGaps}</div>}
   {editor?.kind==='explore'&&<StopForm draft={stopDraft} key="explore" exploreFirst {...placePicker} currency={plan.currency} onCancel={cancelEditor}
    onSave={stop=>changeDays(days=>addTripStop(days,active.id,stop),'Stop added.')}/>}
   {editor?.kind==='pipCity'&&<StopForm draft={stopDraft} key="pip-city" cityOnly exploreFirst {...placePicker} currency={plan.currency}
    onCity={city=>{setOpenPipAfterCity(true);placePicker.onCity(city);cancelEditor();}} onCancel={cancelEditor} onSave={()=>{}}/>}
  </section>}

  <div className="ww-trip-detail-extras ww-plan-bookmark-panel" hidden={planPage!=='settings'} aria-label="Trip details and settings">
   <h2 className="ww-section-title" data-workspace-heading={planPage==='settings'?true:undefined} tabIndex={-1}>Plan settings</h2>
   {message&&planPage==='settings'&&<p role="status" className="ww-trip-feedback">{message}</p>}
   {error&&planPage==='settings'&&<p role="alert" className="ww-trip-feedback ww-trip-error">{error}</p>}
   {!preview&&plans.length>1&&<label className="ww-mobile-trip-switch">Switch trip <select value={id} onChange={event=>navigate('/trip/pip/'+encodeURIComponent(event.target.value))}>
    {plans.map(item=><option key={item.id} value={item.id}>{item.name||item.destination}</option>)}
   </select></label>}

  {!preview&&<div className="ww-trip-utility-actions">
   <button type="button" className="ww-link-button ww-trip-utility-control" aria-label="Download trip plan" aria-describedby="trip-download-help" onClick={saveOffline}>
    <strong>Download trip plan</strong><small id="trip-download-help">Open it offline</small>
   </button>
   <Link className="ww-link-button ww-trip-utility-control" to={budgetLink} aria-label="View trip budget" aria-describedby="trip-budget-glance-amount">
    <strong>View trip budget</strong><small id="trip-budget-glance-amount">{showBudget?<><span>{travelerCount>1?'Group budget':'Planned budget'}</span>: <span>{plan.currency} {plan.budget.toLocaleString(undefined,{maximumFractionDigits:currencyDecimals(plan.currency)})}</span></>:'See or edit your budget'}</small>
   </Link>
   {downloadNote&&<p role="status" className="ww-small">{downloadNote}</p>}
  </div>}
  <section className="ww-panel ww-trip-panel ww-trip-plan-sidebar" aria-labelledby="trip-your-plans">
   <h2 id="trip-your-plans" className="ww-section-title"><span className="ww-all-trip-label">Your plans</span><span className="ww-mobile-settings-label">This trip</span></h2>
   <div className="ww-chips">{plans.map(p=><button type="button" key={p.id} aria-pressed={p.id===id} onClick={()=>navigate('/trip/pip/'+encodeURIComponent(p.id))}>{p.name||p.destination}</button>)}</div>
  <div className="ww-itinerary-plan-detail">
   <div className="ww-trip-settings-fields"><label>Plan name <input aria-label="Plan name" value={plan.name} maxLength={100} readOnly={archived} onChange={event=>update({name:event.target.value})}/><small>Display name only.</small></label>
   <label>Start date <input type="date" value={arrivalEdit?.date??plan.startDate} readOnly={archived} onChange={event=>editStartDate(event.target.value)}
    aria-invalid={Boolean(dateError)} aria-describedby={dateError?'trip-start-date-error':undefined}/></label>
   {!preview&&<TripPartyPicker count={travelerCount} label="Travelers" disabled={archived} onChange={value=>{update({travelerCount:value},'Travelers updated.');}}/>}</div>
   {!archived&&!arrivalEdit&&(plan.arrival||dateOverlaps.some(row=>!row.sameCity&&row.canShareBoundary&&!row.transfer&&row.first===plan.startDate))&&<button type="button" className="ww-secondary" onClick={()=>editStartDate(plan.startDate)}>Edit arrival details</button>}
   {!archived&&arrivalEdit&&<fieldset className="ww-trip-inline">
    <legend>Confirm arrival on {arrivalEdit.date}</legend>
    <p className="ww-small">Your current dates and arrival details stay unchanged until you confirm. Times are local to your destination.</p>
    {plan.arrival&&<p className="ww-small">Previously saved: {plan.arrival.date}{plan.arrival.time?' at '+plan.arrival.time:''}{plan.arrival.departureDate?' · Departure '+plan.arrival.departureDate:''}.</p>}
    <div className="ww-trip-settings-fields">
     <label>Departure date (optional) <input type="date" max={arrivalEdit.date} value={arrivalEdit.departureDate} onChange={e=>setArrivalEdit({...arrivalEdit,departureDate:e.target.value})}/></label>
     <label>Arrival time (local) <input type="time" value={arrivalEdit.time} onChange={e=>setArrivalEdit({...arrivalEdit,time:e.target.value})}/></label>
     <label>Arrival day <select aria-label="Arrival day" value={arrivalEdit.mode} onChange={e=>setArrivalEdit({...arrivalEdit,mode:e.target.value as typeof arrivalEdit.mode})}>
      <option value="">Choose one</option><option value="plan">Plan after arrival</option><option value="open">Leave arrival day open</option>
     </select></label>
    </div>
    <div className="ww-trip-actions"><button type="button" onClick={confirmArrivalEdit}>Confirm arrival details</button>
     <button type="button" className="ww-secondary" onClick={()=>{setArrivalEdit(null);setDateError('');}}>Cancel date change</button></div>
   </fieldset>}
   {dateError&&<p role="alert" className="ww-small ww-trip-error" id="trip-start-date-error">{dateError}</p>}
   {archived&&<p>Reopen this trip to change the plan.</p>}
   {!preview&&<div className="ww-trip-settings-actions">
    <button type="button" className="ww-secondary ww-trip-delete-link" aria-describedby="delete-trip-warning" onClick={removePlan}>Delete plan</button>
    <span id="delete-trip-warning" className="ww-trip-settings-warning">Deletes this trip’s plan, accommodation and progress from this device. Payments and favorites are kept. Can’t be undone.</span>
   </div>}
  </div>
  </section>
{!preview&&<div className="ww-itinerary-new-trip" role="group" aria-label="Start a separate trip">
   <span className="ww-itinerary-new-label">Start a new trip</span>
   <Link to="/trip#trip-starter" state={{fromPlan:id}} className="ww-link-button ww-itinerary-new-control">Make a trip</Link>
   <button type="button" className="ww-itinerary-new-control ww-itinerary-pip-control" aria-haspopup="dialog" onClick={()=>{
    newPipDialog.current?.showModal();setNewPipOpen(true);
   }}>Plan with Pip</button>
  </div>}
  {!preview&&<dialog ref={newPipDialog} className="ww-pip-fill-dialog" aria-labelledby="new-trip-pip-title" onClose={()=>setNewPipOpen(false)}>
   <header className="ww-pip-fill-head"><h2 id="new-trip-pip-title">Plan a new trip</h2>
    <button type="button" className="ww-secondary" onClick={()=>newPipDialog.current?.close()}>Close</button>
   </header>
   <div className="ww-pip-fill-body">{newPipOpen&&(()=>{
    const limit=fullDeviceTripStorage();
    return limit?<p role="alert">{pipTripLimitMessage(limit)} <Link to="/trip#trip-plans">See saved trips</Link></p>:
     <PipTripQuestions onClose={()=>newPipDialog.current?.close()} onSave={()=>newPipDialog.current?.close()}/>;
   })()}</div>
  </dialog>}
  </div>

  </>}
  {(workspace==='what-if'||whatIfOpened)&&<Suspense fallback={workspace==='what-if'?<p role="status">Opening What If…</p>:null}>
   <ItineraryWhatIf stayAnchors={stayAnchors} stayChoice={stayChoice} stayEstimates={stayResult.ok?stayResult.stays:undefined} readCurrentStaySimulation={(checkDate=date)=>{const fresh=readStays();return fresh.ok?staySimulation(checkDate,resolveStayDayAnchors(fresh.stays,checkDate,fresh.dayChoices[checkDate]),fresh.stays,fresh.dayChoices[checkDate]):{start:null,return:null,uncertain:true,structured:true,estimates:[]};}} key={plan.id} plan={plan} dayId={active.id} onDayChange={selectDay} sample={preview} visible={workspace==='what-if'} renderPin={archived?undefined:(stop,save,cancel)=>
    <StopForm key={stop.id} stop={stop} {...placePicker} locationOnly currency={plan.currency} onCancel={cancel}
     onSave={entry=>{if(entry.place)save(entry.place);}}/>}/>
  </Suspense>}
  {workspace==='spending'&&<ItinerarySpendingSummary key={stayScopeKey+':'+plan.id} stays={stayResult.ok?stayResult.stays:[]} stayRevision={stayResult.ok?stayResult.revision:null} canWriteStays={currentScope} onSaveStays={archived||preview||!stayResult.ok?undefined:(rows,revision)=>saveStays(rows,true,revision).ok} plan={plan} day={date} expenses={preview?[]:storageReadError?null:trip.expenses} sample={preview} editing={paymentEdit?.record.itineraryId===plan.id?paymentEdit:null} setEditing={setPaymentEdit}/>}
  {workspace==='memories'&&<>  <section id="trip-workspace-memories" className="ww-workspace-memories" aria-labelledby="trip-workspace-memories-heading">
   <h2 id="trip-workspace-memories-heading" data-workspace-heading tabIndex={-1}>My Memories</h2>
   {lifecycle.life&&<TripLifecyclePanel stays={stayResult.ok?stayResult.stays:[]} plan={plan} life={lifecycle.life} expenses={trip.expenses} feedback={lifecycle.feedback} error={lifecycle.error}
   onStart={()=>startWithoutDoubleTravel()}
   onFinish={()=>{
    const saved=lifecycle.change(life=>finishTrip(life.stage==='planning'?{...life,stage:'traveling'}:life,today,dates,plan.days.flatMap(day=>day.items.map(stop=>stop.id))),'Trip moved to Archived trips.');
    if(saved)cancelEditor();
    return saved;
   }}
   onReopen={()=>startWithoutDoubleTravel(true)}/>}
   {!lifecycle.life&&<p className="ww-small">{preview?'Visited places and trip reports will appear here for your saved trips.':'Trip records are unavailable on this device right now.'}</p>}
  </section>
  {startConflict&&<p role="alert" className="ww-trip-inline ww-trip-error">{startConflict}</p>}</>}
 </div></main>;
}
