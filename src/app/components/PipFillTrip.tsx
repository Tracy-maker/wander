import {useEffect,useId,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {FiArrowUpRight} from 'react-icons/fi';
import PipMascot from './TravelBuddy/PipMascot';
import {tripDate} from '../../utils/pipItinerary.mjs';
import {tripCityLabel} from '../../utils/itineraryDestination';
import {fetchGlobalPlaces} from '../../utils/discovery.mjs';
import {fillSnapshot,fillTripDraft,paces,pipLodgingLocalityIssue,tripCandidates} from '../../utils/pipFillTrip';
import type {TripDraftDay,TripPace,TripSlot,TripPreferences,LodgingAnchor} from '../../utils/pipFillTrip';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import type {SavedPlace} from '../../utils/tripPlan.mjs';
import type {EventCity} from '../../utils/eventCities.mjs';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {inTripForecastWindow,tripWeatherByDate} from '../../utils/tripWeather';
import type {TripWeatherByDate} from '../../utils/tripWeather';
import TripWeatherNotice from './TripWeatherNotice';
import {reliableCityForecastDay} from '../../utils/tripDecisionEvidence';

type Draft={days:TripDraftDay[];snapshot:string;lodgingSnapshot:string;settingsSnapshot:string;partial:boolean;weather:TripWeatherByDate;weatherUnavailable:boolean};

async function checkDraftWeather(city:EventCity,dates:readonly string[],signal:AbortSignal){
 if(!inTripForecastWindow(city,dates[0]??'',dates.at(-1)??''))return {weather:new Map(),weatherUnavailable:false};
 const ctrl=new AbortController(),abort=()=>ctrl.abort();
 if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,3300);
 try{
  const forecast=await fetchWeather(city,ctrl.signal);
  const now=new Date();
  const weatherUnavailable=dates.some(date=>inTripForecastWindow(city,date,date,now)&&
   typeof reliableCityForecastDay(city,date,forecast,now)?.code!=='number');
  return {weather:tripWeatherByDate(city,dates,forecast,now),weatherUnavailable};
 }catch{return {weather:new Map(),weatherUnavailable:true};}
 finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
}
export default function PipFillTrip({plan,city,places,notBefore,explore,dayIndex,onApply,autoOpen=false,onClose,draftOnly=false,autoDraftOnOpen=false,preferences,lodgingAnchor}:{
 plan:SavedItinerary;city:EventCity;places:SavedPlace[];notBefore:string;explore:string|null;dayIndex:number;
 onApply:(snapshot:string,slots:TripSlot[])=>boolean;autoOpen?:boolean;onClose?:()=>void;draftOnly?:boolean;autoDraftOnOpen?:boolean;preferences?:TripPreferences;lodgingAnchor?:(date:string)=>LodgingAnchor|null;
}){
 const titleId=useId();
 const displayCity=tripCityLabel(city.name,city.country)||city.name;
 const [pace,setPace]=useState<TripPace>(preferences?.pace??(plan.budgetAllocation?.mode==='comfort'?'relaxed':'balanced')),[night,setNight]=useState(draftOnly),[fromHere,setFromHere]=useState(false);
 const [draft,setDraft]=useState<Draft|null>(null),[omitted,setOmitted]=useState<Set<string>>(new Set());
 const [loading,setLoading]=useState(false),[applyError,setApplyError]=useState(false),[draftError,setDraftError]=useState('');
 const request=useRef<AbortController|null>(null),panel=useRef<HTMLDialogElement>(null),heading=useRef<HTMLElement|null>(null);
 const currentSnapshot=fillSnapshot(plan);
 const lodgingSnapshot=JSON.stringify(plan.days.map((_,index)=>lodgingAnchor?.(tripDate(plan.startDate,index))??null));
 const settingsSnapshot=JSON.stringify([pace,night,fromHere,preferences??null,plan.budgetAllocation?.mode]);
 const freeOnly=plan.budgetIntent==='free';
 useEffect(()=>()=>request.current?.abort(),[]);
 useEffect(()=>{if(autoOpen&&!panel.current?.open)panel.current?.showModal();},[autoOpen]);
 const hasUpcoming=plan.days.some((_,index)=>tripDate(plan.startDate,index)>=notBefore);
 const leaveArrivalOpen=Boolean(plan.arrival&&!plan.arrival.planThatDay);
 const selected=draft?.days.flatMap(day=>day.slots.filter(slot=>!slot.open&&!omitted.has(slot.id)))??[];
 function close(){request.current?.abort();request.current=null;setLoading(false);setDraft(null);setOmitted(new Set());setApplyError(false);setDraftError('');onClose?.();}
 async function build(){
  request.current?.abort();
  const ctrl=new AbortController();request.current=ctrl;
  setApplyError(false);setDraftError('');setLoading(true);
  const timeout=setTimeout(()=>ctrl.abort('timeout'),10000);
  const scope=fromHere?dayIndex:0;
  try{
   const dates=plan.days.flatMap((_,i)=>{const date=tripDate(plan.startDate,i);return i>=scope&&date>=notBefore?[date]:[];});
   const eligibleDates=dates.filter(date=>!pipLodgingLocalityIssue(city,lodgingAnchor?.(date)));
   // Do not query initial-city places or weather for a trip whose selected
   // days only have unresolved or distant accommodation endpoints.
   if(!eligibleDates.length&&dates.length){
    setDraft({days:fillTripDraft(plan,city,[],pace,night,scope,notBefore,draftOnly,preferences,undefined,lodgingAnchor),snapshot:currentSnapshot,lodgingSnapshot,settingsSnapshot,partial:false,weather:new Map(),weatherUnavailable:false});
    requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));return;
   }
   const forecast=checkDraftWeather(city,eligibleDates,ctrl.signal);
   const [sights,food]=await Promise.allSettled([
    preferences?.sight==='skip'?Promise.resolve([]):fetchGlobalPlaces('attractions',city,'',ctrl.signal,10,city.name),
    preferences?.food==='skip'?Promise.resolve([]):fetchGlobalPlaces('restaurants',city,'',ctrl.signal),
   ]);
   const weather=await forecast;
   if(request.current!==ctrl)return;
   const candidates=tripCandidates(city,places,sights.status==='fulfilled'?sights.value:[],food.status==='fulfilled'?food.value:[]);
   if(sights.status==='rejected'&&food.status==='rejected'&&!candidates.length&&![...weather.weather.values()].some(risk=>risk.level==='adverse')){
    setDraftError('Place listings are unavailable right now. Nothing was changed. Try again or close to plan manually.');
    requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
    return;
   }
   setDraft({days:fillTripDraft(plan,city,candidates,pace,night,scope,notBefore,draftOnly,preferences,weather.weather,lodgingAnchor),snapshot:currentSnapshot,lodgingSnapshot,settingsSnapshot,...weather,
    partial:sights.status==='rejected'||food.status==='rejected'});
   requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
  }catch{
   if(request.current===ctrl)setDraftError('Pip couldn’t finish the draft. Nothing was changed. Try again or close to plan manually.');
  }finally{
   clearTimeout(timeout);
   if(request.current===ctrl){request.current=null;setLoading(false);}
  }
 }
 return <div className="ww-pip-fill">
  <div className="ww-pip-fill-copy"><div className="ww-pip-fill-title"><PipMascot/><strong>{draftOnly?'Plan with Pip':'Add stops to this trip'}</strong></div>
  <p>{leaveArrivalOpen?'Pip leaves your arrival day open and looks for stops on the other days.':'Find stops around '+displayCity+'.'} Review the suggestions before adding anything.</p></div>
  <button type="button" className="ww-pip-fill-primary" aria-haspopup="dialog" onClick={()=>{
   panel.current?.showModal();
   if(autoDraftOnOpen&&hasUpcoming)void build();
  }}>Draft with Pip</button>
  <dialog ref={panel} className="ww-pip-fill-dialog" aria-labelledby={titleId} onClose={close}>
   <header className="ww-pip-fill-head"><div><p className="ww-kicker">MY TRIP · {displayCity}</p>
   <h2 id={titleId}>Plan the open time</h2></div>
   <button type="button" className="ww-secondary" aria-label="Close Pip draft" onClick={()=>panel.current?.close()}>Close</button></header>
   <div className="ww-pip-fill-body">
    {freeOnly&&<p className="ww-small">Free trip: Pip only suggests places listed as free.</p>}
    {preferences?.food==='vegan'&&<p className="ww-small">Vegan suggestions use listed cuisine information. Check ingredients with the venue.</p>}
    {preferences?.accessibility&&<p className="ww-small">Step-free access requested; listing accessibility and transport access have not been verified.</p>}
    <fieldset disabled={loading}><legend>How much do you want to fit in?</legend>
     <div className="ww-pip-fill-paces">{(Object.entries(paces) as Array<[TripPace,string]>).map(([value,label])=><label key={value}>
      <input name="pip-trip-pace" type="radio" checked={pace===value} onChange={()=>{setPace(value);}}/>{label}
     </label>)}</div>
     <label><input type="checkbox" checked={night} onChange={e=>{setNight(e.target.checked);}}/> Include an optional evening idea</label>
     {dayIndex>0&&<label><input type="checkbox" checked={fromHere} onChange={e=>{setFromHere(e.target.checked);}}/> Start from Day {dayIndex+1}</label>}
    </fieldset>
    {!hasUpcoming&&<p role="status">All dates in this trip are in the past. You can still edit the plan yourself, or change the start date in Plan settings before asking Pip for a draft.</p>}
    {draftError&&<p role="alert" tabIndex={-1} ref={el=>{heading.current=el;}}>{draftError}</p>}
    {loading&&<p role="status">Looking for places around {displayCity}…</p>}
    {draft&&<>
     <div className="ww-pip-draft-intro"><h3 tabIndex={-1} ref={el=>{heading.current=el;}}>Review your draft</h3>
     <p>Uncheck anything you don’t want. Times are suggestions; check opening hours and prices before you go. The draft doesn’t book anything or estimate your total.</p></div>
     {applyError&&<p role="alert">Couldn’t save the draft. Check your trip and try again.</p>}
     {draft.partial&&<p role="status">Some place listings couldn’t load. Unverified slots are left open.</p>}
     {draft.weatherUnavailable&&<p role="status">The forecast is unavailable for some days. Check conditions before choosing any outings.</p>}
     {draft.days.some(day=>day.slots.some(slot=>slot.mealPlaceholder))&&<p className="ww-small">Meal times without a venue can be saved. They appear on the map after you choose a place.</p>}
     {draft.days.some(day=>day.slots.some(slot=>slot.open))&&<p className="ww-pip-draft-intro">Open time is a suggestion, not a stop. Add your own places later.</p>}
     {draft.days.length>0&&!draft.days.some(day=>day.slots.some(slot=>!slot.open))&&<p role="status">No suitable places to add. Close the draft to plan your open days manually.</p>}
     {(draft.snapshot!==currentSnapshot||draft.lodgingSnapshot!==lodgingSnapshot||draft.settingsSnapshot!==settingsSnapshot)&&<p role="alert">The trip or preferences changed. Make a new draft before adding stops.</p>}
     {!draft.days.length&&<p>No upcoming days to fill.</p>}
     {draft.days.map(day=><section className="ww-pip-fill-day" key={day.id} aria-label={'Draft for Day '+day.day}>
      <h4>Day {day.day} <span>{day.date}</span></h4>
      {draft.weather.has(day.date)&&<TripWeatherNotice city={displayCity} date={day.date} risk={draft.weather.get(day.date)!} draft/>}
      {day.localityIssue?<p role="status">{day.localityIssue==='unconfirmed-stay'?'Confirm this day’s accommodation location or endpoints before drafting nearby places.':'This day’s accommodation is outside the confirmed trip-city area. Choose places for this day manually; no initial-city suggestions were added.'}</p>:day.slots.length?<ul>{day.slots.map(slot=><li key={slot.id}>{slot.open?<div className="ww-pip-fill-open-slot">
       <small>{slot.activity.time} · {slot.label}</small><strong>{slot.activity.title}</strong><small>{slot.source}</small>
      </div>:<label>
       <input type="checkbox" checked={!omitted.has(slot.id)} onChange={e=>{const checked=e.currentTarget.checked;
        setOmitted(prev=>{const next=new Set(prev);if(checked)next.delete(slot.id);else next.add(slot.id);return next;});}}/>
       <span><small>{slot.activity.time} · {slot.label}</small><strong>{slot.activity.title}</strong><small>{slot.source}</small></span>
      </label>}</li>)}</ul>:<p>{leaveArrivalOpen&&day.date===plan.arrival?.date?'Arrival day kept open.':'No extra stops suggested for this day.'}</p>}
     </section>)}
    </>}
   </div>
   <footer className="ww-pip-fill-foot">
    {explore&&<Link to={explore}>{draft?'Choose different places in Explore':'Browse Explore'} <FiArrowUpRight aria-hidden="true"/></Link>}
    {(draft?.partial||draftError&&draft)&&<button type="button" className="ww-secondary" disabled={loading} onClick={()=>void build()}>Retry place listings</button>}
    {draft&&draft.snapshot===currentSnapshot&&draft.lodgingSnapshot===lodgingSnapshot&&draft.settingsSnapshot===settingsSnapshot?
     <button type="button" className="ww-pip-fill-primary" disabled={loading||!selected.length} onClick={()=>{if(onApply(draft.snapshot,selected))panel.current?.close();else setApplyError(true);}}>Add {selected.length} selected{draftOnly?' to draft':''}</button>:
     <button type="button" className="ww-pip-fill-primary" disabled={loading||!hasUpcoming} onClick={()=>void build()}>{draftError?'Try again':'Make a draft'}</button>}
   </footer>
  </dialog>
 </div>;
}
