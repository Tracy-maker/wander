import {PIP_BROWSER_DEADLINE_MS} from '../../utils/pipTiming';
import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import type {EditableActivity,EditableDay,SavedItinerary} from '../../utils/pipItinerary';
import type {TripLifecycle} from '../../utils/tripLifecycle';
import type {SavedPlace} from '../../utils/tripPlan';
import {coordinate} from '../../utils/mapData.mjs';
import {MAX_DAY_STOPS,newItineraryItemId} from '../../utils/pipItinerary.mjs';
import {closestReplanOrder,dayReplanSnapshot,lockedForReplan,parseReplanOrder,proposedDayItems,replanningLimit} from '../../utils/pipDayReplan';
import type {ReplanChoice,ReplanStyle} from '../../utils/pipDayReplan';
import type {EventCity} from '../../utils/eventCities';
import {containsPrivatePipDetail} from '../../utils/pipPrivacy';

export type DayReplanReview={snapshot:string;items:EditableActivity[];added:SavedPlace[]};
const safeName=(value:string,n:number)=>value.replace(/[\n\r\t\[\]{}]/g,' ').trim().slice(0,n);
export default function PipDayReplan({plan,day,life,city,places,onApply}:{
 plan:SavedItinerary;day:EditableDay;life:TripLifecycle;city:EventCity;places:SavedPlace[];
 onApply:(review:DayReplanReview)=>boolean;
}){
 const flexible=day.items.filter(item=>!lockedForReplan(item,life));
 const favorites=places.filter(place=>place.kind!=='event'&&coordinate(place.latitude,place.longitude)&&
  (plan.budgetIntent!=='free'||place.kind==='food'||place.admission==='free')&&
  !day.items.some(item=>item.place?.id===place.id)).slice(0,8);
 const [selected,setSelected]=useState(()=>flexible.slice(0,replanningLimit).map(item=>'old:'+item.id));
 const [style,setStyle]=useState<ReplanStyle>('relaxed'),[review,setReview]=useState<DayReplanReview|null>(null);
 const [status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 const controller=useRef<AbortController|null>(null);
 const snapshot=dayReplanSnapshot(plan,day,life);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const validKeys=new Set([...flexible.map(item=>'old:'+item.id),...favorites.map(item=>'new:'+item.id)]);
 const effectiveSelected=selected.filter(key=>validKeys.has(key));
 const picked=(key:string)=>effectiveSelected.includes(key);
 const change=(key:string,desired:boolean)=>{
  setSelected(list=>desired?[...list.filter(v=>validKeys.has(v)&&v!==key),key]:list.filter(v=>validKeys.has(v)&&v!==key));setReview(null);setStatus('');
 };
 // For dense days, don't use a bounded draft to discard any unshown stops.
 if(flexible.length>replanningLimit)return null;
 if(!flexible.length&&!favorites.length)return null;
 async function prepare(){
  if(busy||controller.current)return;
  const keep=flexible.filter(item=>picked('old:'+item.id));
  const added=favorites.filter(item=>picked('new:'+item.id));
  const choices:ReplanChoice[]=[...keep.map(activity=>({key:activity.id,activity,external:false})),
   ...added.flatMap(place=>{
    const pin=coordinate(place.latitude,place.longitude);
    if(!pin)return [];
    const id=newItineraryItemId();
    return [{key:id,external:true,activity:{id,title:place.name,time:'',category:place.kind==='food'?'Food':'Sightseeing',estimate:null,
     place:{id:place.id,name:place.name,latitude:pin.lat,longitude:pin.lng}}}];
   })];
  if(!choices.length||choices.length>replanningLimit||day.items.length-flexible.length+choices.length>MAX_DAY_STOPS){
   setStatus('Choose at least one place and no more than '+replanningLimit+' for this draft.');return;
  }
  setBusy(true);setReview(null);setStatus('');
  const c=new AbortController();controller.current=c;
  const timer=setTimeout(()=>c.abort('deadline'),PIP_BROWSER_DEADLINE_MS);
  try{
   let order:number[]|null=null;
   if(choices.length===1)order=[0];
   else try{
    const names=choices.map(({activity})=>activity.place?.name||activity.title);
    const places=names.map(name=>safeName(name,64));
    const destination=safeName(city.name,80);
    // A user-created name can itself contain a private booking or room identifier.
    // In that case use the existing local ordering, without sending any names.
    if([city.name,...names,destination,...places].some(containsPrivatePipDetail))throw Error('Private place details');
    const response=await fetch(process.env.REACT_APP_AGENT_URL||'/api/travel-agent',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({question:'Suggest a stop order',dayReplan:{destination,style,places}}),signal:c.signal});
    if(response.ok){
     const ids:unknown=(await response.json())?.replanOrder;
     if(Array.isArray(ids)&&ids.every(id=>typeof id==='number'))order=parseReplanOrder(JSON.stringify(ids.map(id=>id+1)),choices.length);
    }
   }catch{/* A useful local alternative is available without Pip. */}
   if(controller.current!==c||c.signal.aborted&&c.signal.reason!=='deadline')return;
   const items=proposedDayItems(day,life,choices,order??closestReplanOrder(choices));
   setReview({snapshot,items,added});
   setStatus(choices.length===1?'One-place draft. Nothing is saved yet.':order?'Pip drafted a new order. Nothing is saved yet.':
    'Pip couldn’t suggest an order. This draft uses straight-line distance instead.');
  }finally{
   clearTimeout(timer);
   if(controller.current===c){controller.current=null;setBusy(false);}
  }
 }
 const stale=review&&(review.snapshot!==snapshot||review.added.some(old=>!favorites.some(place=>
  old.id===place.id&&old.name===place.name&&old.latitude===place.latitude&&old.longitude===place.longitude)));
 return <details className="ww-trip-inline ww-trip-day-favorites ww-pip-day-replan">
  <summary><span>Replan this day with Pip</span><small>Choose places, then review a new draft.</small></summary>
  <p className="ww-small">Choose what to keep and any saved places you’d like to add. Timed, visited and dated stops stay in place.</p>
  {plan.budgetIntent==='free'&&<p className="ww-small">Sightseeing favorites must have listed free admission. Meals may still cost extra.</p>}
  <p className="ww-small"><Link to="/trip#trip-favorites">Manage Favorites</Link> before requesting a new draft. Your current day stays as it is.</p>
  <fieldset disabled={busy}>
   <legend>Flexible stops</legend>
   {flexible.map(item=><label key={item.id}><input type="checkbox" checked={picked('old:'+item.id)} onChange={e=>change('old:'+item.id,e.target.checked)}/> Keep {item.title}</label>)}
   {favorites.map(place=><label key={place.id}><input type="checkbox" checked={picked('new:'+place.id)} onChange={e=>change('new:'+place.id,e.target.checked)}/> Add {place.name}</label>)}
   <label>Day preference <select value={style} onChange={e=>{setStyle(e.target.value as ReplanStyle);setReview(null);setStatus('');}}>
    <option value="relaxed">Relaxed pace</option><option value="explore">Sightseeing</option><option value="food">Food stops</option>
   </select></label>
  </fieldset>
  <p className="ww-small">Pip may receive the city, preference and selected place names only. We don’t send notes, expenses, reservations or account details. Check opening hours and travel time yourself.</p>
  <button type="button" disabled={busy||!effectiveSelected.length||effectiveSelected.length>replanningLimit} onClick={prepare}>{busy?'Getting a suggestion…':'Review new day plan'}</button>
  {busy&&<button type="button" className="ww-secondary" onClick={()=>{const c=controller.current;controller.current=null;c?.abort();setBusy(false);setStatus('Cancelled. Nothing changed.');}}>Cancel request</button>}
  {status&&<p role="status">{status}</p>}
  {review&&<section aria-label="Review replanned day">
   <h4>Before</h4><ol>{day.items.map(item=><li key={item.id}>{item.title}</li>)}</ol>
   <h4>After</h4><ol>{review.items.map(item=><li key={item.id}>{item.title}</li>)}</ol>
   {stale&&<p role="alert">This day changed. Get a new suggestion before saving.</p>}
   <p className="ww-small">Only this day’s flexible stops can change. Dates, other days, Favorites, visits and expenses stay as they are.</p>
   <div className="ww-trip-actions">
    <button type="button" disabled={Boolean(stale)} onClick={()=>{if(onApply(review)){setReview(null);setStatus('');}}}>Apply new day plan</button>
    <button type="button" className="ww-secondary" onClick={()=>{setReview(null);setStatus('Kept the current plan.');}}>Keep current plan</button>
   </div>
  </section>}
 </details>;
}
