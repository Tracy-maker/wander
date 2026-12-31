import {workspaceStorageEventKey} from '../../utils/deviceWorkspaceScope';
import {workspaceLocalStorage,workspaceSessionStorage} from '../../utils/deviceWorkspaceScope';
import FieldnotesPins from '../components/FieldnotesPins';
import {useTripDateNow} from '../components/useTripDateNow';
import {activeJourneysFull,activeJourneyLimitMessage,journeyDatesPassed} from '../../utils/journeyCapacity';
import {useTripForecast} from '../components/TripWeatherNotice';
import {tripWeatherForDate} from '../../utils/tripWeather';
import {tripDateOverlaps,validArrivalTime} from '../../utils/tripArrival';
import TripDateOverlapNotice from '../components/TripDateOverlapNotice';
import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {Link,useLocation,useParams,Navigate,useNavigate} from 'react-router-dom';
import {readItineraries,tripDate,validDate,scheduledEvent,updateItinerary,validateEditableItinerary,newItineraryItemId,itineraryKey,itinerariesChanged} from '../../utils/pipItinerary.mjs';
import type {EditableActivity,EditableDay,ItineraryPatch,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {addTripDay,removeTripDay,addTripStop,moveTripStops} from '../../utils/itineraryEditor.mjs';
import {useTrip} from '../components/TripContext';
import {saveTripStayChoice,tripStaysChanged} from '../../utils/stayStorage';
import {useItineraryAccommodation} from '../components/useItineraryAccommodation';
import {deleteTripWithStays,snapshotTripDeletion} from '../../utils/deviceTripDeletion';
import {withWorkspaceLock} from '../../utils/workspaceSyncPolicy';
import {resolveStayDayAnchors} from '../../utils/stayRouting';
import {staySimulation} from '../../utils/whatIfStayEvidence';
import {itineraryWorkspaceView,TripOverviewLink,ItineraryWorkspaceOverview,ItinerarySpendingSummary,type WorkspacePaymentEdit} from '../components/ItineraryWorkspaceSections';
import {StopForm,type StopFormDraft} from '../components/ItineraryControls';
import {destinationSavedEvents,destinationSavedPlaces,exactDestinationCity,isPinOutsideTripCity,isSavedTripCity,readRememberedTripCity,resolveSavedTripCity,savedTripCityKey,tripCityLabel} from '../../utils/itineraryDestination';
import type {EventCity} from '../../utils/eventCities.mjs';
import {canPlan,eventDatesLabel,eventOccursOn} from '../../utils/tripPlan.mjs';
import type {SavedPlace} from '../../utils/tripPlan.mjs';
import {favoriteMatchesPlace,stopMatchesFavorite,withLegacyEventDates} from '../../utils/itineraryFavorites';
import {coordinate} from '../../utils/mapData.mjs';
import {distanceKm} from '../../utils/discovery.mjs';
import {tripDiscoveryLink,discoveryTripActivity,addDiscoveryActivity} from '../../utils/discoveryTrip';
import {downloadOfflineTrip} from '../../utils/offlineItinerary.mjs';
import {finishTrip,readTripLifecycle,startOrReopenTrip,tripReviewClock} from '../../utils/tripLifecycle.mjs';
import {TripLifecyclePanel,useTripLifecycle} from '../components/TripLifecycle';
import PipFillTrip from '../components/PipFillTrip';
import {tripTravelerCount} from '../../utils/tripParty';
import PipMascot from '../components/TravelBuddy/PipMascot';
import {applyTripFill,lodgingAnchorForPip} from '../../utils/pipFillTrip';
import TripWorkspaceFrame from '../components/TripWorkspaceFrame';
import ItineraryDayWorkspace,{type ItineraryEditor} from '../components/ItineraryDayWorkspace';
import ItineraryPlanSettings,{type ArrivalEdit} from '../components/ItineraryPlanSettings';
import './trip-itinerary.css';
import './my-trip-clarity.css';

import {makeMelbourneSample,sampleMelbourneDestination} from '../../utils/sampleMelbourneTrip';
import {SampleRoute,SampleWhatIf,SampleSpending,SampleMemories,SampleOverview} from '../components/SampleTripWorkbench';

const ItineraryWhatIf=lazy(()=>import('../components/ItineraryWhatIf'));

export default function PipItinerary(){
 const {id}=useParams();
 return id?<ItineraryWorkspace key={id} id={id}/>:<Navigate to="/trip" replace/>;
}

function ItineraryWorkspace({id}: {id: string}){
 const localStorage=workspaceLocalStorage(),sessionStorage=workspaceSessionStorage();
 const preview=id==='preview',navigate=useNavigate(),location=useLocation();
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[dateError,setDateError]=useState('');
 const {stayScope,usableStayScope,stayScopeKey,ownerId,currentScope,readStays,stayResult,stayChoices,stayRevisionKey,saveStays,
  hasGuestStayCopy,copyGuestStays,incomingStay,clearStayHandoff,downloadStayBackup}=
  useItineraryAccommodation({id,preview,onError:setError});
 const now=useTripDateNow();
 const requestedWorkspace=itineraryWorkspaceView(location.search,location.hash);
 const requestedParams=new URLSearchParams(location.search);
 const workspace=requestedWorkspace==='plan'&&!requestedParams.has('page')&&location.state?.openDiscoveryMapDate===requestedParams.get('date')&&location.state?.openDiscoveryMapDate?'routes':requestedWorkspace;
 const [whatIfOpened,setWhatIfOpened]=useState(workspace==='what-if');
 const [reviewToolsHost,setReviewToolsHost]=useState<HTMLDivElement|null>(null);
 useEffect(()=>{if(workspace==='what-if')setWhatIfOpened(true);},[workspace]);
 const bookmarkParams=new URLSearchParams(location.search);
 const bookmarkKey=bookmarkParams.get('page');
 const requestedBookmark=bookmarkKey==='day'||bookmarkKey==='map'||bookmarkKey==='places'||bookmarkKey==='settings'?bookmarkKey:
  location.state?.openDiscoveryMapDate&&location.state.openDiscoveryMapDate===bookmarkParams.get('date')?'map':
  location.state?.favoriteId||location.hash==='#trip-pip-actions'?'places':'day';
 const planPageTo=(page:'day'|'map'|'places'|'settings')=>{
  const params=new URLSearchParams(location.search);
  params.set('view',page==='map'?'routes':page==='settings'?'overview':'plan');
  if(page==='map')params.delete('page');else params.set('page',page);
  params.delete('review');params.delete('edit');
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
 const planPage=workspace==='routes'?'map':workspace==='overview'&&requestedBookmark==='settings'?'settings':workspace==='plan'&&requestedBookmark==='places'&&!archived&&!preview?'places':'day';
 const showDay=workspace==='plan'&&planPage==='day',showMap=workspace==='routes'&&!preview;
 const {trip,setTrip,storageReadError}=useTrip();
 const [plans,setPlans]=useState<SavedItinerary[]>(()=>preview?[makeMelbourneSample(requestedParams.get('example')==='week')]:readItineraries());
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
 const [pendingArrivalEdit,setArrivalEdit]=useState<ArrivalEdit|null>(null);
 const arrivalEdit=pendingArrivalEdit?.tripId===id?pendingArrivalEdit:null;
 useEffect(()=>{setArrivalEdit(null);setDateError('');},[id]);
 const [downloadNote,setDownloadNote]=useState('');
 const [startConflict,setStartConflict]=useState('');
 const [editor,setEditor]=useState<ItineraryEditor|null>(null);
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
   if(!(event instanceof StorageEvent)||workspaceStorageEventKey(event)===null||workspaceStorageEventKey(event)===itineraryKey) setPlans(readItineraries());
  };
  window.addEventListener('storage',refresh);
  window.addEventListener(itinerariesChanged,refresh);
  return()=>{window.removeEventListener('storage',refresh);window.removeEventListener(itinerariesChanged,refresh);};
 },[preview]);

 const plan=requestedPlan;
 const destination=plan?.destination??'';
 const knownCity=exactDestinationCity(destination);
 const cachedCity=choice?.destination===destination?choice.city:null;
 const persistedCity=plan?.destinationCity;
 const mapCity=persistedCity&&isSavedTripCity(destination,persistedCity)?persistedCity:
  cachedCity&&isSavedTripCity(destination,cachedCity,true)?cachedCity:
  knownCity&&isSavedTripCity(destination,knownCity)?knownCity:null;
 const [lookupFinished,setLookupFinished]=useState<string|null>(null);
 useEffect(()=>{
  if(preview||workspace!=='plan'||!destination||mapCity)return;
  setLookupFinished(null);
  const controller=new AbortController();
  const timeout=setTimeout(()=>{controller.abort();setLookupFinished(destination);},8000);
  void resolveSavedTripCity(destination,controller.signal).then(city=>{
   if(!city||controller.signal.aborted)return;
   const selected={destination,city};
   setChoice(selected);
   if(!preview&&!archived)try{
    localStorage.setItem(cityKey,JSON.stringify(selected));
    updateItinerary(localStorage,id,current=>{
     if(current.destination!==destination||current.destinationCity)throw Error('Trip destination changed.');
     return {destinationCity:city};
    });
   }catch{/* Resolved city is still available for this visit; do not overwrite a newer plan. */}
  }).catch(()=>{}).finally(()=>{
   clearTimeout(timeout);
   if(!controller.signal.aborted)setLookupFinished(destination);
  });
  return()=>{clearTimeout(timeout);controller.abort();};
 },[cityKey,destination,mapCity,preview,workspace,archived,id]);
 // Promote a valid previously confirmed legacy city into the portable trip.
 useEffect(()=>{
  if(preview||archived||!plan||plan.destinationCity||!cachedCity||!isSavedTripCity(destination,cachedCity))return;
  try{updateItinerary(localStorage,id,current=>{
   if(current.destination!==destination||current.destinationCity)throw Error('Trip destination changed.');
   return {destinationCity:cachedCity};
  });}catch{/* Preserve the old trip and retry only on a subsequent visit. */}
 },[id,destination,persistedCity,cachedCity,preview,archived]);
 const resolvingDestination=Boolean(destination&&!mapCity&&lookupFinished!==destination);
 // Keep an already-open trip's forecast subscription alive while crossing peer
 // workspaces, without starting a request on an Overview-only visit.
 const weatherRequested=useRef<string|undefined>(undefined);
 if(workspace==='plan'||workspace==='what-if')weatherRequested.current=id;
 const weather=useTripForecast(weatherRequested.current!==id||preview||archived?null:mapCity,plan?.startDate??'',plan?tripDate(plan.startDate,plan.days.length-1):'');
 if(!plan)return <Navigate to="/trip" replace/>;
 const dateOverlaps=preview?[]:tripDateOverlaps(plan,plans,true);
 function startWithoutDoubleTravel(reopening=false){
  const fresh=readItineraries(),current=fresh.find(plan=>plan.id===id);
  if(!current)return false;
  if(reopening&&!journeyDatesPassed(current)&&activeJourneysFull()){setStartConflict(activeJourneyLimitMessage());return false;}
  const unresolved=tripDateOverlaps(current,fresh).filter(({canShareBoundary})=>!canShareBoundary);
  if(unresolved.length){setStartConflict('Change the dates in Plan settings before starting. This plan overlaps '+unresolved.map(({plan})=>plan.destination).join(', ')+'.');return false;}
  const pendingTransfer=tripDateOverlaps(current,fresh).some(({first,canShareBoundary,transfer})=>canShareBoundary&&!transfer&&first===current.startDate);
  if(pendingTransfer){setStartConflict('Confirm your arrival details in Plan settings before starting this trip. Its start date is shared with another city.');return false;}
  const conflicts=tripDateOverlaps(current,fresh,true).filter(({plan:other})=>readTripLifecycle(other.id).stage==='traveling');
  if(conflicts.length){setStartConflict('Another trip is already in progress on overlapping dates: '+conflicts.map(({plan:other})=>other.destination).join(', ')+'. End that trip or change the dates first.');return false;}
  setStartConflict('');
  return lifecycle.change(life=>{
   if(reopening?life.stage!=='finished':life.stage!=='planning')throw Error('This trip changed. Review the latest status before continuing.');
   return startOrReopenTrip(life);
  },reopening?(journeyDatesPassed(current)?'Trip reopened. Visits kept. Change the dates in Plan settings to return it to active trips.':'Trip reopened. Visits kept.'):'Trip started.');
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
 const exploreLink=mapCity?tripDiscoveryLink('/attractions',mapCity,date,id):null;
 const exploreAction=(label:string)=>preview?null:exploreLink?
  <Link to={exploreLink} onClick={rememberExploreDay} className="ww-trip-explore-link">{label}</Link>:
  <button type="button" onClick={()=>showEditor({kind:'explore'})}>{label}</button>;
 const placePicker={places,showEstimate:false,city:mapCity,destination:plan.destination,showLookup:!preview,exploreLink:exploreLink||undefined,onExplore:rememberExploreDay,onCity:(city:EventCity)=>{
  if(!isSavedTripCity(plan.destination,city,true))return;
  const selected={destination:plan.destination,city};setChoice(selected);
  if(!preview&&!archived&&isSavedTripCity(plan.destination,city))update(current=>{
   if(current.destination!==plan.destination)throw Error('Trip destination changed. Reopen the latest plan.');
   return {destinationCity:city};
  });
  else try{if(!preview)localStorage.setItem(cityKey,JSON.stringify(selected));}catch{/* In-memory selection remains usable. */}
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
    :updateItinerary(localStorage,plan.id,current=>{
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
  return <li key={place.id} ref={highlighted?favoriteFocus:undefined} tabIndex={highlighted?-1:undefined} className={highlighted?'ww-favorite-handoff':''}><div><strong>{place.name}</strong>{place.address&&<small>{place.address}</small>}{eventListing&&<small>Listed dates: {eventDatesLabel(eventListing)}{eventListing.listedTime?' · '+discoveryTripActivity(place).time+' local time · check travel in Routes':''}</small>}</div>
   <button type="button" className="ww-secondary" disabled={alreadyAdded||!eligible||(!isEvent&&!pin)}
     aria-label={alreadyAdded?place.name+' already on this day':!eligible?place.name+' is not listed for this day':'Add '+place.name+' to this day'}
     onClick={()=>changeDays((days,current)=>{
      const index=days.findIndex(day=>day.id===active.id);
      if(index<0||current.destination!==destinationBeforeEdit)throw Error('This trip changed. Choose a day again.');
      if(!canPlan(place,tripDate(current.startDate,index)))throw Error('This event is not listed for this day.');
      if(duplicate(days[index]))throw Error('This place is already on this day.');
      return addDiscoveryActivity(days,active.id,{...discoveryTripActivity(place),place:pin});
     },place.name+' added to this day.')}>{reason}</button>
  </li>;
 }
 function addDay(){
  const dayId=newItineraryItemId();
  const ok=changeDays(days=>addTripDay(days,dayId),'Day added.',()=>dayId);
  if(ok&&workspace==='overview'&&plan){const url=planPageTo('day');const params=new URLSearchParams(url.search);params.set('date',tripDate(plan.startDate,plan.days.length));navigate({...url,search:params.toString()},{state:location.state,preventScrollReset:true,replace:true});}
 }
 function removeDay(day: EditableDay){
  const ok=changeDays(days=>removeTripDay(days,day.id,day.items.map(stop=>stop.id)),
   dayIndex<(plan?.days.length??1)-1?'Day removed. Later dates moved one day earlier.':'Day removed.',
   next=>next.days[Math.min(dayIndex,next.days.length-1)].id);
  if(ok&&workspace==='overview'&&plan){const url=planPageTo('day'),params=new URLSearchParams(url.search);params.set('date',tripDate(plan.startDate,Math.min(dayIndex,plan.days.length-2)));navigate({...url,search:params.toString()},{state:location.state,preventScrollReset:true,replace:true});}
 }
 function moveTo(target: string,stop?: EditableActivity){
  const targetIndex=plan?.days.findIndex(d=>d.id===target)??-1;
  const count=stop?1:active.items.length;
  const ok=changeDays(days=>moveTripStops(days,active.id,target,stop?.id),targetIndex<0?'Stops moved.':(count===1?'Stop moved':'Stops moved')+' to Day '+(targetIndex+1)+'.',()=>target);
  if(ok&&workspace==='overview'&&plan&&targetIndex>=0){const url=planPageTo('day'),params=new URLSearchParams(url.search);params.set('date',tripDate(plan.startDate,targetIndex));navigate({...url,search:params.toString()},{state:location.state,preventScrollReset:true,replace:true});}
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
  try{
   const reviewed=preview?undefined:snapshotTripDeletion(localStorage,id,ownerId);
   if(reviewed&&JSON.stringify(readItineraries({getItem:()=>reviewed.trip}).find(item=>item.id===id))!==JSON.stringify(plan))
    throw Error('This trip changed before review. Nothing was deleted. Reopen the trip and review it before trying again.');
   if(!window.confirm('Permanently delete '+(plan?.name||'this trip')+' from this device? This cannot be undone. The plan, its accommodation and recorded trip progress are removed; separate payments, favorites and backups are kept.'))return;
   if(preview){navigate('/trip');return;}
   await withWorkspaceLock(async()=>{
    if(!currentScope())throw Error('Wait for account verification before deleting the trip.');
    deleteTripWithStays(localStorage,id,ownerId,reviewed);
   });
   try{localStorage.removeItem(exploreDayKey);localStorage.removeItem(cityKey);sessionStorage.removeItem(cityKey);}catch{/* Do not block removal over navigation metadata. */}
   const other=readItineraries()[0];
   navigate(other?'/trip/pip/'+encodeURIComponent(other.id):'/trip',{replace:true});
  }catch(e){setError(e instanceof Error?e.message:'Could not delete this trip.');}
 }
 function showEditor(next: ItineraryEditor,trigger?:HTMLElement){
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
    places={places} preferences={plan.planningPreferences} notBefore={today} explore={exploreLink} dayIndex={dayIndex} autoOpen={openPipAfterCity} autoDraftOnOpen={emptyTrip&&Boolean(plan.arrival&&!plan.arrival.planThatDay)} onClose={()=>setOpenPipAfterCity(false)}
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
    </header>
    {places.length?<><p className="ww-small">Add a saved place to this day. You can change the time later.</p>
     <ul>{shownPlaces.slice(0,4).map(renderSavedPlace)}</ul>
     {places.length>4&&<details><summary>Show all {places.length} saved places</summary><ul>{shownPlaces.slice(4).map(renderSavedPlace)}</ul></details>}
    </>:!events.length&&<p>{mapCity?'No saved places near '+mapCity.name+'. Explore places and choose Add to trip to plan a stop, or Save to keep it here.':resolvingDestination?'Finding the saved destination…':'Map location for the saved destination isn’t verified yet. You can still add stops without map pins.'}</p>}
    {events.length>0&&<><h4>Saved events</h4><p className="ww-small">Choose a day when the event is listed.</p>
     <ul>{shownEvents.slice(0,4).map(renderSavedPlace)}</ul>
     {events.length>4&&<details><summary>Show all {events.length} saved events</summary><ul>{shownEvents.slice(4).map(renderSavedPlace)}</ul></details>}</>}
   </section>);
 const bookmarks=<nav className="ww-plan-bookmarks ww-plan-actions" aria-label="Itinerary actions">
   <Link to={planPageTo('day')} state={location.state} preventScrollReset>← Back to itinerary</Link>
  </nav>;
 return <TripWorkspaceFrame workspace={workspace} page={planPage} title={preview?sampleMelbourneDestination:plan.name||plan.destination} sample={preview} metadata={<>
   {workspace==='overview'&&plan.departureCity&&<p><strong>From:</strong> {tripCityLabel(plan.departureCity)||plan.departureCity}</p>}
   {workspace==='overview'&&plan.arrival?.departureDate&&<p>Depart {plan.arrival.departureDate} · Arrive {plan.arrival.date}{plan.arrival.time?' at '+plan.arrival.time+' local time':''}</p>}
   {!preview&&workspace==='overview'&&<p>{(mapCity&&tripCityLabel(mapCity.name,mapCity.country))||tripCityLabel(plan.destination)||plan.destination}{' · '+travelerCount+(travelerCount===1?' traveler':' travelers')} · {dates[0]}{dates.length>1?' to '+dates[dates.length-1]:''}</p>}
   {preview&&<p>Sample data only. Edits are not saved. Times, costs and journal notes are examples.</p>}
   {!preview&&workspace==='overview'&&plan.budgetIntent==='free'&&<p className="ww-small">Free activities only</p>}
 </>} notice={<>
  {!preview&&id&&location.state?.justSavedTrip===id&&<div className="ww-trip-saved">
   <span className="ww-trip-saved-icon" aria-hidden="true">✓</span>
   <div role="status"><strong>Trip saved</strong></div>
   <Link to="/trip#trip-plans">Go to My Trip</Link>
  </div>}
 </>}>
  {!preview&&!archived&&workspace!=='memories'&&journeyDatesPassed(plan,localStorage,now)&&
   <p className="ww-trip-inline"><strong>Your travel dates have passed.</strong> Your itinerary is still here. <Link to="?view=memories" style={{textDecoration:"underline"}}>Review your memories</Link> whenever you’re ready.</p>}
  {preview&&workspace==='overview'&&<SampleOverview plan={plan}/>}
  {!preview&&workspace==='overview'&&<ItineraryWorkspaceOverview plan={plan} dates={dates} preview={preview} stage={lifecycle.life?.stage} travelers={travelerCount} city={mapCity}/>}
  {(workspace==='plan'||workspace==='routes')&&<>
  {!showDay&&!showMap&&!preview&&bookmarks}
  <TripDateOverlapNotice overlaps={dateOverlaps}/></>}
  <ItineraryDayWorkspace
   trip={{id,plan,preview,archived,mapCity,resolvingDestination,places,events,emptyTrip}}
   day={{active,datedActive,dates,date,dayIndex,today,evening,hasVisitedStops,isArrivalDay}}
   navigation={{bookmarks,showDay,showMap,showOverview:workspace==='overview'&&!preview,reviewToolsHost,compactDate,planPage,location,navigate,planPageTo,requestedDate,actionHead,selectDay,openDay}}
   accommodation={{stayScope,usableStayScope,stayScopeKey,stayResult,saveStays,hasGuestStayCopy,copyGuestStays,incomingStay,clearStayHandoff,
    downloadStayBackup,stayAnchors,stayChoice,stayChoiceKey,unconfirmedStayEndpoint,chooseStay}}
   form={{editor,stopDraft,moveDraft,placePicker,fixedEventStops,selectOptions,eligibleMoveOptions,removalFavorite,unfavorite,setUnfavorite}}
   updates={{changeDays,update,setTrip,setMessage,setDownloadNote,addDay,removeDay,moveTo,showEditor,cancelEditor,error,message}}
   evidence={{lifecycle,expenses:storageReadError?null:trip.expenses,showBudget,budgetLink,weather,weatherRisk,tomorrowRisk,tomorrow,tomorrowIndex}}/>

  {(workspace==='plan'||workspace==='routes')&&!preview&&!archived&&<section hidden={planPage!=='places'} id="trip-workspace-places" className="ww-plan-bookmark-panel" aria-labelledby="trip-find-places">
   <h2 id="trip-find-places" className="ww-section-title" data-workspace-heading={planPage==='places'?true:undefined} tabIndex={-1}>Find places</h2>
   <label className="ww-plan-places-date">Add places to <select aria-label="Add places to" value={active.id} onChange={event=>openDay(event.target.value)}>
    {plan.days.map((day,index)=><option key={day.id} value={day.id}>Day {index+1} · {dates[index]}</option>)}
   </select></label>
     {editor?.kind!=='explore'&&<div className="ww-saved-places-action">{exploreAction(mapCity?'Explore '+mapCity.name:'Choose city to explore')}</div>}
   {message&&planPage==='places'&&<p role="status" className="ww-trip-feedback">{message}</p>}
   {error&&planPage==='places'&&<p role="alert" className="ww-trip-feedback ww-trip-error">{error}</p>}
   {fillGaps&&<div id="trip-pip-actions">{fillGaps}</div>}
   <div className="ww-fieldnotes-map-index">{planPage==='places'&&<FieldnotesPins city={mapCity} places={[...places,...events]} label="Places for this trip"/>}{savedPlaces}</div>
   {editor?.kind==='explore'&&<StopForm draft={stopDraft} key="explore" exploreFirst {...placePicker} currency={plan.currency} onCancel={cancelEditor}
    onSave={stop=>changeDays(days=>addTripStop(days,active.id,stop),'Stop added.')}/>}
   {editor?.kind==='pipCity'&&<StopForm draft={stopDraft} key="pip-city" cityOnly exploreFirst {...placePicker} currency={plan.currency}
    onCity={city=>{setOpenPipAfterCity(true);placePicker.onCity(city);cancelEditor();}} onCancel={cancelEditor} onSave={()=>{}}/>}
  </section>}

  {!preview&&workspace==='overview'&&<details className="ww-panel ww-workspace-card ww-overview-settings" open={planPage==='settings'||undefined}><summary className="ww-control" data-variant="secondary" role="button">Trip settings</summary>
  <ItineraryPlanSettings visible
   trip={{id,plan,plans,preview,archived,travelerCount,dateOverlaps}}
   editor={{arrivalEdit,setArrivalEdit,dateError,setDateError,editStartDate,confirmArrivalEdit,update}}
   actions={{navigate,saveOffline,removePlan,budgetLink:"?view=spending&date="+encodeURIComponent(date),showBudget,newPipDialog,newPipOpen,setNewPipOpen}}
   feedback={{downloadNote}}/>

  </details>}
  {preview&&workspace==='routes'&&<SampleRoute plan={plan} dayIndex={dayIndex} onDayChange={selectDay}/>}
  {preview&&workspace==='what-if'&&<SampleWhatIf key={active.id} plan={plan} dayIndex={dayIndex} onDayChange={selectDay} onApply={items=>update({days:plan.days.map(day=>day.id===active.id?{...day,items}:day)})}/>}
  {preview&&workspace==='spending'&&<SampleSpending plan={plan}/>}
  {preview&&workspace==='memories'&&<SampleMemories/>}
  {!preview&&(workspace==='what-if'||whatIfOpened)&&<Suspense fallback={workspace==='what-if'?<p role="status">Opening What If…</p>:null}>
   <ItineraryWhatIf stayAnchors={stayAnchors} stayChoice={stayChoice} stayEstimates={stayResult.ok?stayResult.stays:undefined} readCurrentStaySimulation={(checkDate=date)=>{const fresh=readStays();return fresh.ok?staySimulation(checkDate,resolveStayDayAnchors(fresh.stays,checkDate,fresh.dayChoices[checkDate]),fresh.stays,fresh.dayChoices[checkDate]):{start:null,return:null,uncertain:true,structured:true,estimates:[]};}} key={plan.id} plan={plan} dayId={active.id} onDayChange={selectDay} sample={preview} visible={workspace==='what-if'} renderPin={archived?undefined:(stop,save,cancel)=>
    <StopForm key={stop.id} stop={stop} {...placePicker} locationOnly currency={plan.currency} onCancel={cancel}
     onSave={entry=>{if(entry.place)save(entry.place);}}/>}/>
  </Suspense>}
  {!preview&&workspace==='what-if'&&<div ref={setReviewToolsHost}/>}
  {!preview&&workspace==='spending'&&<ItinerarySpendingSummary key={stayScopeKey+':'+plan.id} stays={stayResult.ok?stayResult.stays:null} stayRevision={stayResult.ok?stayResult.revision:null} canWriteStays={currentScope} onSaveStays={archived||preview||!stayResult.ok?undefined:(rows,revision)=>saveStays(rows,true,revision).ok} plan={plan} day={date} expenses={preview?[]:storageReadError?null:trip.expenses} sample={preview} editing={paymentEdit?.record.itineraryId===plan.id?paymentEdit:null} setEditing={setPaymentEdit}/>}
  {!preview&&(workspace==='memories'||workspace==='overview')&&<>  <section id={workspace==='memories'?'trip-workspace-memories':'trip-workspace-status'} className="ww-workspace-memories" aria-label={workspace==='memories'?'My Memories':'Manage trip status'}>
   {workspace==='memories'&&<h2 id="trip-workspace-memories-heading" data-workspace-heading tabIndex={-1}>My Memories</h2>}
   {lifecycle.life&&<TripLifecyclePanel surface={workspace==='memories'?'memories':'management'} stays={stayResult.ok?stayResult.stays:[]} plan={plan} life={lifecycle.life} expenses={trip.expenses} feedback={lifecycle.feedback} error={lifecycle.error}
   onStart={()=>startWithoutDoubleTravel()}
   onFinish={()=>{
    const saved=lifecycle.change(life=>{
     const fresh=readItineraries().find(row=>row.id===id);
     const signature=(row:SavedItinerary)=>JSON.stringify([row.startDate,row.days.map(day=>[day.id,day.items.map(stop=>stop.id)])]);
     if(!fresh||signature(fresh)!==signature(plan)||life.stage!==lifecycle.life?.stage||life.stage==='finished')throw Error('This trip changed. Review the latest status before continuing.');
     const archived=finishTrip(life.stage==='planning'?{...life,stage:'traveling'}:life,tripReviewClock(mapCity?.zone).today,dates,fresh.days.flatMap(day=>day.items.map(stop=>stop.id)));
     if(archived.stage!=='finished')throw Error('This trip changed. Review the latest status before continuing.');
     return archived;
    },'Trip moved to Archived trips.');
    if(saved)cancelEditor();
    return saved;
   }}
   onReopen={()=>startWithoutDoubleTravel(true)}/>}
   {!lifecycle.life&&<p className="ww-small">{preview?'Visited places and trip reports will appear here for your saved trips.':'Trip records are unavailable on this device right now.'}</p>}
  </section>
  {startConflict&&<p role="alert" className="ww-trip-inline ww-trip-error">{startConflict}</p>}</>}
 </TripWorkspaceFrame>;
}
