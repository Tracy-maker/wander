import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {ComponentProps,ReactNode,MutableRefObject,RefObject} from 'react';
import {Link} from 'react-router-dom';
import type {Location,NavigateFunction} from 'react-router-dom';
import {FiPlus,FiMap,FiCheckCircle,FiEdit2} from 'react-icons/fi';
import {ActionButton} from '../design/ActionButton';
import {reliableCityForecastDay} from '../../utils/tripDecisionEvidence';
import {tripDate,MAX_TRIP_DAYS} from '../../utils/pipItinerary.mjs';
import type {EditableActivity,EditableDay,ItineraryActivity,ItineraryPatch,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {addTripStop,editTripStop,removeTripStop,reorderTripStop} from '../../utils/itineraryEditor.mjs';
import type {EventCity} from '../../utils/eventCities.mjs';
import type {SavedPlace,TripState} from '../../utils/tripPlan.mjs';
import type {StayDayAnchors,StayDayChoice} from '../../utils/stayRouting';
import {coordinate} from '../../utils/mapData.mjs';
import {distanceKm} from '../../utils/discovery.mjs';
import {saveConfirmedStopFavorites,withLegacyEventDates,favoriteTripCity} from '../../utils/itineraryFavorites';
import {destinationSavedEvents} from '../../utils/itineraryDestination';
import {parseStoredTrip,STORAGE} from '../../utils/tripPlan.mjs';
import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {missingTimeEntryIds,replannableTimeEntryIds,suggestItineraryTimeDraft,timeDraftEvidence,applyMissingTimes,undoMissingTimes,type ItineraryTimeUndo} from '../../utils/itineraryTimeEntry';
import {readTripLifecycle,readTripLifecycleForWrite} from '../../utils/tripLifecycle.mjs';
import {applyTripTimeRepair} from '../../utils/tripTimeRepair';
import {dayReplanSnapshot} from '../../utils/pipDayReplan';
import AccommodationEditor,{StaySummary} from './AccommodationEditor';
import ItineraryCalendar from './ItineraryCalendar';
import TripDayBar from './TripDayBar';
import ItineraryDayMap from './ItineraryDayMap';
import ItineraryStopRow,{closeItineraryMenu} from './ItineraryStopRow';
import {useItineraryPlacePhotos} from './useItineraryPlacePhotos';
import ItineraryUntimedForm from './ItineraryUntimedForm';
import {MoveStopsForm,StopForm,type StopFormDraft} from './ItineraryControls';
import {TripDayReview,type useTripLifecycle} from './TripLifecycle';
import TripAdjustment,{destinationClock,TripTimeConflicts,verifyTripAdjustment} from './TripAdjustment';
import TripWeatherDialog from './TripWeatherDialog';
import TripWeatherNotice,{type useTripForecast} from './TripWeatherNotice';
import TripDecisionReview from './TripDecisionReview';
import PipDayReplan from './PipDayReplan';
import type {useItineraryAccommodation} from './useItineraryAccommodation';

import './my-plan-studio.css';

export type ItineraryEditor = {kind:'add'|'explore'|'pipCity'} | {kind:'moveDay'} | {kind:'setTimes'; day: EditableDay; startDate:string; mode?:'manual'|'pip'} | {kind:'edit'|'confirmLocation'|'swapPlace'; stop: EditableActivity} | {kind:'moveStop'; stop: EditableActivity} | {kind:'removeStop'; stop: EditableActivity} | {kind:'removeDay'; day: EditableDay};

type Bookmark='day'|'map'|'places'|'settings';
type DayOption={id:string;label:string};
type ViewProps={
 trip:{id:string;plan:SavedItinerary;preview:boolean;archived:boolean;mapCity:EventCity|null;resolvingDestination:boolean;places:SavedPlace[];events:SavedPlace[];emptyTrip:boolean};
 day:{active:EditableDay;datedActive:EditableDay;dates:string[];date:string;dayIndex:number;today:string;evening:boolean;hasVisitedStops:boolean;isArrivalDay:boolean};
 navigation:{bookmarks:ReactNode;showDay:boolean;showMap:boolean;showOverview:boolean;reviewToolsHost:HTMLDivElement|null;compactDate:boolean;planPage:Bookmark;location:Location;navigate:NavigateFunction;
  planPageTo:(page:Bookmark)=>{pathname:string;search:string};requestedDate:string|null;actionHead:RefObject<HTMLHeadingElement>;
  selectDay:(index:number)=>void;openDay:(dayId:string)=>void};
 accommodation:Pick<ReturnType<typeof useItineraryAccommodation>,'stayScope'|'usableStayScope'|'stayScopeKey'|'stayResult'|'saveStays'|'hasGuestStayCopy'|'copyGuestStays'|'incomingStay'|'clearStayHandoff'|'downloadStayBackup'>&
  {stayAnchors:StayDayAnchors|undefined;stayChoice:StayDayChoice|undefined;stayChoiceKey:string;unconfirmedStayEndpoint:boolean;chooseStay:(direction:'start'|'return',value:string)=>void};
 form:{editor:ItineraryEditor|null;stopDraft:MutableRefObject<StopFormDraft|null>;moveDraft:MutableRefObject<string>;
  placePicker:Pick<ComponentProps<typeof StopForm>,'places'|'showEstimate'|'city'|'destination'|'showLookup'|'exploreLink'|'onExplore'|'onCity'>;
  fixedEventStops:Set<string>;selectOptions:DayOption[];eligibleMoveOptions:DayOption[];removalFavorite:SavedPlace|undefined;unfavorite:boolean;setUnfavorite:(value:boolean)=>void};
 updates:{changeDays:(transform:(days:EditableDay[],current:SavedItinerary)=>EditableDay[],feedback:string)=>boolean;
  update:(patch:ItineraryPatch,feedback?:string,inline?:boolean)=>SavedItinerary|undefined;
  setTrip:(next:(current:TripState)=>TripState)=>boolean;setMessage:(message:string)=>void;setDownloadNote:(message:string)=>void;
  addDay:()=>void;removeDay:(day:EditableDay)=>void;moveTo:(target:string,stop?:EditableActivity)=>void;
  showEditor:(next:ItineraryEditor,trigger?:HTMLElement)=>void;cancelEditor:()=>void;error:string;message:string};
 evidence:{lifecycle:ReturnType<typeof useTripLifecycle>;expenses:TripState['expenses']|null;showBudget:boolean;budgetLink:string;
  weather:ReturnType<typeof useTripForecast>;weatherRisk:ComponentProps<typeof TripWeatherDialog>['risk'];
  tomorrowRisk:ComponentProps<typeof TripWeatherNotice>['risk']|undefined;tomorrow:string;tomorrowIndex:number};
};

/** Render the day, calendar, map and their editors through the workspace's existing commands. */
export default function ItineraryDayWorkspace({trip,day,navigation,accommodation,form,updates,evidence}:ViewProps){
 const {id,plan,preview,archived,mapCity,resolvingDestination,places,events,emptyTrip}=trip;
 const {active,datedActive,dates,date,dayIndex,today,evening,hasVisitedStops,isArrivalDay}=day;
 const {showDay,showMap,showOverview,reviewToolsHost,planPage,location,navigate,planPageTo,requestedDate,actionHead,selectDay,openDay}=navigation;
 const stopPhotos=useItineraryPlacePhotos(active.items,mapCity,showDay&&!preview&&!archived);
 const {stayScope,usableStayScope,stayScopeKey,stayResult,saveStays,hasGuestStayCopy,copyGuestStays,incomingStay,clearStayHandoff,downloadStayBackup,
  stayAnchors,stayChoice,stayChoiceKey,unconfirmedStayEndpoint,chooseStay}=accommodation;
 const {editor,stopDraft,moveDraft,placePicker,fixedEventStops,selectOptions,eligibleMoveOptions,removalFavorite,unfavorite,setUnfavorite}=form;
 const {changeDays,update,setTrip,setMessage,setDownloadNote,addDay,removeDay,moveTo,showEditor,cancelEditor,error,message}=updates;
 const {lifecycle,expenses,showBudget,budgetLink,weather,weatherRisk,tomorrowRisk,tomorrow,tomorrowIndex}=evidence;
 const editorDialog=useRef<HTMLDialogElement>(null);
 const addMenu=useRef<HTMLDetailsElement>(null);
 const [editingDay,setEditingDay]=useState(false);
 const editButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!showDay||archived)setEditingDay(false);else if(incomingStay||new URLSearchParams(location.search).get("edit")==="1")setEditingDay(true);},[showDay,archived,incomingStay,location.key,location.search]);
 const editing=showDay&&!archived&&editingDay;
 const untimed=active.items.filter(stop=>!stop.time.trim());
 const [timeUndo,setTimeUndo]=useState<ItineraryTimeUndo|null>(null);
 const [timeReminder,setTimeReminder]=useState<{tripId:string;dayId:string;stops:ReturnType<typeof suggestItineraryTimeDraft>['unplaced']}|null>(null);
 const reminders=timeReminder?.tripId===id&&timeReminder.dayId===active.id?timeReminder.stops.filter(row=>active.items.some(item=>item.id===row.id&&!item.time.trim())):[];
 function timeEntryScope(current:SavedItinerary,dayId:string,fresh=false){
  const life=preview?{stage:'planning' as const,visits:[],reviewedDates:[]}:fresh?readTripLifecycleForWrite(current.id):lifecycle.life??{stage:'planning' as const,visits:[],reviewedDates:[]};
  const city=fresh&&!preview?favoriteTripCity(current):mapCity;
  const clock=city?.zone?destinationClock(city.zone):{date:today,minute:undefined};
  const ledger=fresh&&!preview?parseStoredTrip(workspaceLocalStorage().getItem(STORAGE)).trip:null;
  const protectedEvents=ledger?withLegacyEventDates(current,current.days,destinationSavedEvents(city,ledger.saved)).find(d=>d.id===dayId)?.items.filter(stop=>stop.eventListing).map(stop=>stop.id)??[]:[...fixedEventStops];
  return {life,context:{dayId,localToday:clock.date,localMinute:clock.minute,movableIds:current.days.find(d=>d.id===dayId)?.items.map(stop=>stop.id)??[],lockedIds:protectedEvents},expenses:ledger?.expenses??expenses??[]};
 }

 const replannableIds=showDay&&!archived?replannableTimeEntryIds(plan,timeEntryScope(plan,active.id)):[];
 const planToolsDialog=useRef<HTMLDialogElement>(null);
 const [routeToggleHost,setRouteToggleHost]=useState<HTMLDivElement|null>(null);
 const [routeControlsHost,setRouteControlsHost]=useState<HTMLDivElement|null>(null);
 const hasPlanTools=!preview&&!archived&&((active.items.length>0||showBudget)||(!weatherRisk&&!isArrivalDay&&lifecycle.life&&mapCity));
 useEffect(()=>{
  const closeMenus=()=>{
   for(const menu of [addMenu.current])if(menu?.open&&!menu.querySelector('dialog[open]'))menu.open=false;
  };
  if(!showDay&&!showMap)closeMenus();
  const onOutside=(event:PointerEvent)=>{
   for(const menu of [addMenu.current])if(menu?.open&&event.target instanceof Node&&!menu.contains(event.target)&&!menu.querySelector('dialog[open]'))menu.open=false;
  };
  document.addEventListener('pointerdown',onOutside);
  return()=>document.removeEventListener('pointerdown',onOutside);
 },[showDay,showMap,location.key]);
 const hasDayEditor=!!editor&&editor.kind!=='explore'&&editor.kind!=='pipCity';
 useEffect(()=>{
  const dialog=editorDialog.current;
  if(!dialog)return;
  if(hasDayEditor&&(showDay||showMap||showOverview)){if(!dialog.open)dialog.showModal();}
  else if(dialog.open)dialog.close();
 },[hasDayEditor,showDay,showMap,showOverview]);
 const logistics=<div className="ww-trip-calendar-controls ww-plan-logistics"><ItineraryCalendar surface="logistics" dates={dates} active={dayIndex} onSelect={selectDay} accommodation={plan.accommodation} transport={plan.transport} preview={preview} onDayPicked={()=>requestAnimationFrame(()=>actionHead.current?.focus({preventScroll:true}))}
    onSaveLogistics={archived?undefined:details=>{update(details,undefined,true);}}
    openStayEditor={!archived&&!!incomingStay&&showOverview} onStayClose={clearStayHandoff}
    stayEditor={!usableStayScope?<p role="status">{stayScope.unavailable?'Verify your account to open saved accommodation.':'Checking accommodation access…'}</p>:<><AccommodationEditor key={id+':'+stayScopeKey+':'+(incomingStay?.name??'saved')} result={stayResult} tripId={id} currency={plan.currency} first={dates[0]} last={dates[dates.length-1]} city={mapCity} destination={plan.destination} selectedDate={date} seed={!archived?incomingStay:undefined}
     onSave={preview||archived?undefined:saveStays}
     onExport={preview||archived?undefined:downloadStayBackup}/>{!archived&&hasGuestStayCopy()&&<button type="button" className="ww-secondary" onClick={copyGuestStays}>Copy accommodation from guest mode</button>}</>} /></div>;
 useEffect(()=>{if(incomingStay&&!archived&&!showOverview)navigate(planPageTo('settings'),{state:location.state,preventScrollReset:true});},[incomingStay,archived,showOverview]);
 const weatherIsWarning=Boolean(showDay&&weatherRisk);
 const weatherDialog=showDay&&mapCity&&!preview?<div className="ww-trip-associated-guides"><TripWeatherDialog key={active.id+':'+date+':'+mapCity.lat+':'+mapCity.lng}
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
       onReschedule={!archived&&!hasVisitedStops&&active.items.length&&selectOptions.length?trigger=>showEditor({kind:'moveDay'},trigger):undefined}/></div>:null;
 return <>{showOverview&&<>
  <section className="ww-panel ww-workspace-card ww-trip-day-management" aria-label="Manage trip days"><h2>Trip dates</h2><TripDayBar dates={dates} dayIds={plan.days.map(d=>d.id)} active={dayIndex} onSelect={selectDay} preview={preview}/>
   {!archived&&<div className="ww-calendar-actions">
    <ActionButton type="button" disabled={plan.days.length>=MAX_TRIP_DAYS} onClick={addDay}>Add day</ActionButton>
    <ActionButton type="button" disabled={!active.items.length||!selectOptions.length} onClick={event=>showEditor({kind:'moveDay'},event.currentTarget)}>Move all stops</ActionButton>
    <ActionButton type="button" variant="danger" disabled={plan.days.length===1} onClick={event=>showEditor({kind:'removeDay',day:active},event.currentTarget)}>Remove day</ActionButton>
   </div>}
   <Link to={planPageTo('day')} state={location.state}>View selected day</Link>
   {error&&!hasDayEditor&&<p role="alert" className="ww-trip-feedback ww-trip-error">{error}</p>}{message&&<p role="status" className="ww-trip-feedback">{message}</p>}
  </section>
  <section className="ww-panel ww-workspace-card" aria-label="Manage stay and transport"><h2>Stay &amp; transport</h2>{logistics}</section>
 </>}
 <section hidden={!showDay&&!showMap} id="trip-workspace-plan" className="ww-panel ww-trip-panel ww-trip-day-panel" aria-label={showMap?"Map of this day's confirmed stops":"Itinerary"}>
   <h2 className="ww-plan-sr" data-workspace-heading={showDay||showMap?true:undefined} tabIndex={-1} ref={actionHead}>Day {dayIndex+1} · {date}</h2>
   <div className="ww-studio-bar">
    <div className="ww-studio-date"><TripDayBar dates={dates} dayIds={plan.days.map(d=>d.id)} active={dayIndex} onSelect={selectDay} preview={preview} weekRail={showDay} calendarActions={!weatherIsWarning&&weatherDialog}/></div>
    <div className="ww-route-controls-host" hidden={!showMap} ref={setRouteControlsHost}/>
    <div className="ww-studio-actions" data-day={showDay||undefined}>
    {showDay&&<div className="ww-itinerary-pane-title"><h3>Itinerary</h3><span>{active.items.length} {active.items.length===1?'stop':'stops'}</span></div>}
    {showMap&&<div className="ww-route-toggle-host" ref={setRouteToggleHost}/>}
    {showDay&&<div className="ww-studio-actions ww-day-secondary">
    {!archived&&(untimed.length>0||replannableIds.length>0)&&<div className="ww-studio-actions ww-day-time-actions">
     {untimed.length>0&&<ActionButton variant="secondary" onClick={event=>showEditor({kind:'setTimes',day:active,startDate:plan.startDate,mode:'manual'},event.currentTarget)}>Set times ({untimed.length})</ActionButton>}
     <ActionButton variant="secondary" onClick={event=>showEditor({kind:'setTimes',day:active,startDate:plan.startDate,mode:'pip'},event.currentTarget)}>Let Pip suggest times</ActionButton>
    </div>}
    {archived&&untimed.length>0&&<span className="ww-small">{untimed.length} untimed</span>}
    {weatherIsWarning&&weatherDialog}
    {<Link className="ww-control ww-day-route-link" data-variant="secondary" aria-label="View day’s route" to={planPageTo('map')} state={location.state} preventScrollReset><FiMap aria-hidden="true"/> View route</Link>}
    {!archived&&<ActionButton ref={editButton} variant="secondary" aria-label={editing?"Done editing":"Edit itinerary"} aria-pressed={editing} onClick={()=>{setEditingDay(!editing);if(editing){cancelEditor();if(addMenu.current)addMenu.current.open=false;const params=new URLSearchParams(location.search);if(params.has("edit")){params.delete("edit");navigate({pathname:location.pathname,search:params.toString()},{replace:true,state:location.state,preventScrollReset:true});}}else requestAnimationFrame(()=>editButton.current?.focus({preventScroll:true}));}}><FiEdit2 aria-hidden="true"/>{editing?"Done":"Edit"}</ActionButton>}
    </div>}
    {showDay&&!archived&&<details className="ww-studio-menu ww-studio-add" ref={addMenu} onKeyDown={event=>{if(event.key==='Escape'&&!event.currentTarget.querySelector('dialog[open]')){event.currentTarget.open=false;event.currentTarget.querySelector('summary')?.focus();}}}>
     <summary className="ww-control" data-variant="primary" role="button" aria-label="Add stop"><FiPlus aria-hidden="true"/> Add stop</summary>
     <div className="ww-studio-menu-items ww-panel">
      <button type="button" onClick={event=>{closeItineraryMenu(event);showEditor({kind:'add'});}}>Enter a place manually</button>
      {!preview&&placePicker.exploreLink&&<Link to={placePicker.exploreLink} onClick={placePicker.onExplore}>Add from Explore</Link>}
      {!preview&&<Link to={planPageTo('places')} state={location.state} preventScrollReset onClick={()=>{if(addMenu.current)addMenu.current.open=false;}}>Favorites &amp; Pip</Link>}
     </div>
    </details>}

    </div>
   </div>
   {showDay&&!archived&&reminders.length>0&&<details className="ww-trip-inline" aria-label="Needs another time or day"><summary><strong>Needs another time or day · {reminders.length} {reminders.length===1?'stop':'stops'}</strong></summary><p className="ww-small">These visits are still in your itinerary; no stop was removed.</p>{reminders.map(row=>{const stop=active.items.find(item=>item.id===row.id)!;return <div key={row.id} className="ww-trip-actions"><span className="ww-small"><strong>{row.title}</strong>: {row.reason}</span>{selectOptions.length>0&&missingTimeEntryIds(plan,timeEntryScope(plan,active.id)).includes(row.id)&&<ActionButton aria-label={'Move '+row.title+' to another day'} onClick={event=>showEditor({kind:'moveStop',stop},event.currentTarget)}>Move to another day</ActionButton>}</div>})}</details>}
   <div className="ww-trip-manual-focus" role={(showDay||showMap)?'group':undefined} aria-label={showMap?'Map and route details':showDay?editing?'Edit or reorder day stops':'Browse day stops':undefined}>
   <ItineraryDayMap routeToggleHost={routeToggleHost} routeControlsHost={routeControlsHost} onOpenItinerary={()=>{const next=planPageTo('day');navigate({...next,search:next.search+'&edit=1'},{state:location.state,preventScrollReset:true});}} stayAnchors={stayAnchors} routeDate={date} key={active.id} panel={showMap?'map':showDay?'day':'inactive'}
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
    onReorder={!editing?undefined:(itemId,anchorId,side)=>{
    const next=update(old=>({days:reorderTripStop(old.days,active.id,itemId,anchorId,side)}));
    const reordered=next?.days.find(day=>day.id===active.id)?.items;
    const position=reordered?.findIndex(item=>item.id===itemId)??-1;
    if(reordered&&position>=0){setMessage('Moved '+reordered[position].title+' to stop '+(position+1)+' of '+reordered.length+'.');setDownloadNote('');}
   }}>
    {(stop,showOnMap)=><ItineraryStopRow stop={stop} showOnMap={showOnMap} visits={lifecycle.life?.visits}
     date={date} days={plan.days} dayId={active.id} mapCity={mapCity} archived={archived} preview={preview}
     fixedEvent={fixedEventStops.has(stop.id)} canMove={selectOptions.length>0} editing={showDay} photo={stopPhotos.get(stop.id)}
     onEdit={(kind,trigger)=>showEditor({kind,stop},trigger)}/>}
   </ItineraryDayMap>
   </div>
   {showDay&&usableStayScope&&(!stayResult.ok||stayResult.stays.length>0||plan.accommodation||plan.transport)&&<div className="ww-stay-card"><StaySummary result={stayResult} date={date} legacy={plan.accommodation} first={dates[0]} last={dates[dates.length-1]}/>{plan.transport&&<p className="ww-small"><strong>Transport</strong> · {plan.transport}</p>}</div>}
   <div hidden={!showDay&&!showMap} className="ww-split-plan-day-tools">

   {showDay&&!preview&&!archived&&emptyTrip&&<p className="ww-small"><Link to={planPageTo('places')} state={location.state} preventScrollReset>Find suggested stops with Pip</Link></p>}
   {showDay&&!preview&&mapCity?.zone&&lifecycle.life?.stage==='traveling'&&<TripAdjustment
    key={active.id+':'+date+':'+location.key} plan={plan} day={active} date={date} life={lifecycle.life}
    zone={mapCity.zone} places={places} opened={requestedDate===date&&new URLSearchParams(location.search).get('review')==='weather'}
    onApply={(review,place)=>changeDays((_,fresh)=>{
     if(fresh.destination!==plan.destination)throw Error('The destination changed. Reopen this trip day before adjusting it.');
     return verifyTripAdjustment(fresh,readTripLifecycle(fresh.id),mapCity.zone!,date,active.id,review,place);
    },'Stop replaced.')}/>}


   </div>
   {error&&!hasDayEditor&&(showDay||showMap)&&<p role="alert" className="ww-trip-feedback ww-trip-error">{error}</p>}
   {message&&(showDay||showMap)&&<p role="status" className="ww-trip-feedback">{message}</p>}
   {showDay&&!archived&&timeUndo?.tripId===id&&timeUndo.before.id===active.id&&<div className="ww-trip-actions"><ActionButton onClick={()=>{
    const undo=timeUndo;
    const ok=changeDays((_,current)=>undoMissingTimes(current,timeEntryScope(current,undo.before.id,true),undo),'Previous stop times restored.');
    if(ok){setTimeUndo(null);setTimeReminder(null);}
   }}>Undo time changes</ActionButton></div>}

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
   <div hidden={!showDay&&!showMap} className="ww-split-plan-day-tools ww-day-utility">
   {showDay&&mapCity&&tomorrowRisk&&<TripWeatherNotice key={'tomorrow:'+tomorrow} city={plan.destination} date={tomorrow} risk={tomorrowRisk}
    soon onView={()=>{selectDay(tomorrowIndex);requestAnimationFrame(()=>actionHead.current?.focus());}}/>}


   </div>
   <div hidden={!showDay} className="ww-split-plan-day-tools">
   <TripTimeConflicts items={active.items}/>
   {lifecycle.life?.stage==='traveling'&&<TripDayReview key={active.id+':'+date} active={active} date={date} allowReview={date<=today}
    showEveningPrompt={date===today&&evening} life={lifecycle.life} change={lifecycle.change}/>}
   {!preview&&!archived&&isArrivalDay&&<p className="ww-small">{plan.arrival?.planThatDay?'Use Draft with Pip for arrival day so suggested stops have times after you arrive.':'Arrival day is left open.'}</p>}
   </div>
  </section>
   <dialog ref={editorDialog} className="ww-studio-editor" aria-label="Edit itinerary" onCancel={event=>{event.preventDefault();cancelEditor();}}>
   {editor?.kind==='setTimes'&&<ItineraryUntimedForm key={editor.day.id+':'+(editor.mode??'manual')} initialMode={editor.mode??'manual'} items={editor.day.items.filter(stop=>!stop.time.trim())} allItems={editor.day.items} onCancel={cancelEditor}
    onMove={selectOptions.length>0?stop=>showEditor({kind:'moveStop',stop}):undefined}
    editableIds={missingTimeEntryIds(plan,timeEntryScope(plan,editor.day.id))}
    replannableIds={replannableTimeEntryIds(plan,timeEntryScope(plan,editor.day.id))}
    suggest={(start,manual,selected)=>{const scope=timeEntryScope(plan,editor.day.id);return suggestItineraryTimeDraft(plan,scope,start,manual,timeDraftEvidence(plan,scope,mapCity),selected);}}
    onSave={(rows,order,unplaced,selected,clearIds)=>{let undo:ItineraryTimeUndo|undefined;
     const ok=changeDays((_,current)=>{
      if(current.destination!==plan.destination)throw Error('The destination changed. Reopen the time editor before saving.');
      const result=applyMissingTimes(current,timeEntryScope(current,editor.day.id,true),editor.day,editor.startDate,rows,order,selected,clearIds);
      undo=result.undo;return result.days;
     },clearIds?.length?'Reviewed schedule saved; unscheduled visits are kept.':rows.length===1?'Stop time saved.':rows.length+' stop times saved.');
     if(ok&&undo){setTimeUndo(undo);setTimeReminder(unplaced?.length?{tripId:id,dayId:editor.day.id,stops:unplaced}:null);}
    }}/>}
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
   {error&&hasDayEditor&&<p role="alert" className="ww-trip-feedback ww-trip-error">{error}</p>}
   </dialog>
{reviewToolsHost&&hasPlanTools&&createPortal(<section className="ww-panel ww-workspace-card" aria-label="Check day’s plan"><h3>Check day’s plan</h3>{message&&<p role="status" className="ww-trip-feedback">{message}</p>}{error&&<p role="alert" className="ww-trip-feedback ww-trip-error">{error}</p>}<p className="ww-small">Review this day’s timing and plan possible changes with Pip.</p><ActionButton onClick={()=>planToolsDialog.current?.showModal()}><FiCheckCircle aria-hidden="true"/> Check &amp; replan</ActionButton>
<dialog ref={planToolsDialog} className="ww-studio-editor" aria-label="Review or replan this day"><header className="ww-studio-dialog-head"><h3>Review or replan this day</h3><button className="ww-secondary" type="button" onClick={()=>planToolsDialog.current?.close()}>Close</button></header><section aria-label="Plan tools" className="ww-day-plan-tools">
   {!preview&&!archived&&(active.items.length>0||showBudget)&&<TripDecisionReview
    key={JSON.stringify([id,active.id,date,mapCity])} plan={{...plan,days:withLegacyEventDates(plan,plan.days,events)}} day={datedActive} date={date} city={mapCity} expenses={expenses} budgetLink={budgetLink}
    timeRepair={mapCity?.zone&&lifecycle.life?{
     life:lifecycle.life,getClock:()=>destinationClock(mapCity.zone!),
     onApply:review=>{const ok=changeDays((_,fresh)=>{
      if(fresh.destination!==plan.destination||review.scope.dayId!==active.id||review.scope.date!==date)throw Error('The destination or day changed. Reopen this trip day before adjusting it.');
      return applyTripTimeRepair({...fresh,days:withLegacyEventDates(fresh,fresh.days,events)},readTripLifecycleForWrite(fresh.id),destinationClock(mapCity.zone!),review);
     },'Time change saved.');if(ok)planToolsDialog.current?.close();return ok;},
    }:undefined}/>}
   {!preview&&!archived&&!weatherRisk&&!isArrivalDay&&lifecycle.life&&mapCity&&<PipDayReplan key={active.id+':'+date+':'+plan.destination+':'+JSON.stringify(active.items.map(item=>item.id))}
    plan={plan} day={active} life={lifecycle.life} city={mapCity} places={places}
    onApply={review=>{const ok=changeDays((days,current)=>{
     const latest=days.find(day=>day.id===active.id);
     const freshLife=readTripLifecycle(current.id);
     if(latest&&current.arrival?.date===tripDate(current.startDate,days.indexOf(latest)))
      throw Error('Use Draft with Pip to schedule arrival day after your arrival time.');
     if(!latest||dayReplanSnapshot(current,latest,freshLife)!==review.snapshot)throw Error('This day changed. Get a new suggestion before saving.');
     if(review.added.some(old=>!places.some(place=>place.id===old.id&&place.name===old.name&&place.latitude===old.latitude&&place.longitude===old.longitude&&
      (current.budgetIntent!=='free'||place.kind==='food'||place.admission==='free'))))
      throw Error('A selected favorite changed. Get a new suggestion before saving.');
     return days.map(day=>day.id===latest.id?{...day,items:review.items}:day);
    },'Day plan updated.');if(ok)planToolsDialog.current?.close();return ok;}}/>}
   </section></dialog>
 </section>,reviewToolsHost)}</>;
}
