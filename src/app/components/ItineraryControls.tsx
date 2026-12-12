import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import type {EditableActivity,ItineraryActivity} from '../../utils/pipItinerary.mjs';
import type {SavedPlace} from '../../utils/tripPlan.mjs';
import {amountError,minorUnits} from '../../utils/tripPlan.mjs';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';
import {coordinate} from '../../utils/mapData.mjs';

export function StopForm({stop,places,currency,onSave,onCancel}: {
 stop?: EditableActivity;
 places: SavedPlace[];
 currency: string;
 onSave: (stop: ItineraryActivity)=>void;
 onCancel: ()=>void;
}){
 const nameInput=useRef<HTMLInputElement>(null);
 const [title,setTitle]=useState(stop?.title??'');
 const [placeId,setPlaceId]=useState(stop?.place?.id??'');
 const [error,setError]=useState('');
 useEffect(()=>{nameInput.current?.focus();},[]);
 const pinned=stop?.place;
 const pinnedOutsideSaved=pinned&&!places.some(p=>p.id===pinned.id);
 const label=stop?'Edit stop':'Add a stop';
 function submit(event: FormEvent<HTMLFormElement>){
  event.preventDefault();
  const fields=new FormData(event.currentTarget),amount=String(fields.get('estimate')??'').trim();
  if(!title.trim()){setError('Enter a name for this stop.');return;}
  const originalEstimate=stop?.estimate??null, unchanged=amount===String(originalEstimate??'');
  const issue=amount&&!unchanged?amountError(amount,currency,true):'';
  if(issue){setError(issue);return;}
  const place=places.find(p=>p.id===placeId);
  const point=coordinate(place?.latitude,place?.longitude);
  onSave({
   title:title.trim(),
   time:String(fields.get('time')??'').trim(),
   category:String(fields.get('category')??'').trim()||'Activity',
   estimate:unchanged?originalEstimate:amount?minorUnits(amount,currency)!/10**currencyDecimals(currency):null,
   place:place&&point?{id:place.id,name:place.name,latitude:point.lat,longitude:point.lng}:pinned?.id===placeId?pinned:undefined,
  });
 }
 return <form className="ww-trip-inline ww-trip-form" aria-label={label} onSubmit={submit}>
  <h3>{label}</h3>
  <label>Stop name <input ref={nameInput} value={title} onChange={event=>setTitle(event.target.value)} required maxLength={180} placeholder="e.g. Visit the botanic garden"/></label>
  <div className="ww-trip-edit-grid">
   <label>Time (optional) <input name="time" defaultValue={stop?.time??''} maxLength={30} placeholder="e.g. 09:00 or Afternoon"/></label>
   <label>Category (optional) <input name="category" defaultValue={stop?.category??''} maxLength={40} placeholder="e.g. Food"/></label>
   <label>Estimated cost ({currency}, optional) <input name="estimate" inputMode="decimal" maxLength={15} defaultValue={stop?.estimate??''}/></label>
  </div>
  {(places.length>0||pinned)&&<label>Map location <select aria-label="Map location" value={placeId} onChange={event=>{
   const id=event.target.value;
   setPlaceId(id);
   if(!title.trim())setTitle(places.find(p=>p.id===id)?.name??'');
  }}>
   <option value="">No map location</option>
   {pinnedOutsideSaved&&<option value={pinned.id}>{pinned.name} (current pin)</option>}
   {places.map(place=><option key={place.id} value={place.id}>{place.name}{place.address?' · '+place.address:''}</option>)}
  </select></label>}
  {error&&<p role="alert">{error}</p>}
  <div className="ww-trip-actions"><button type="submit">Save stop</button><button type="button" className="ww-secondary" onClick={onCancel}>Cancel</button></div>
 </form>;
}

export function MoveStopsForm({options,wholeDay,onMove,onCancel}: {
 options: {id: string; label: string}[];
 wholeDay: boolean;
 onMove: (id: string)=>void;
 onCancel: ()=>void;
}){
 const selector=useRef<HTMLSelectElement>(null);
 useEffect(()=>{selector.current?.focus();},[]);
 return <form className="ww-trip-inline ww-trip-form" aria-label={wholeDay?'Move all stops':'Move stop'} onSubmit={event=>{
  event.preventDefault();
  const target=String(new FormData(event.currentTarget).get('target')??'');
  if(target)onMove(target);
 }}>
  <h3>{wholeDay?'Move all stops':'Move stop'}</h3>
  <label>Move to <select aria-label="Move to" ref={selector} name="target" defaultValue="" required><option value="" disabled>Choose a day</option>
   {options.map(option=><option key={option.id} value={option.id}>{option.label}</option>)}
  </select></label>
  <p className="ww-small">Existing stops on the destination day stay in place. Moved stops go after them.</p>
  <div className="ww-trip-actions"><button type="submit">Confirm move</button><button type="button" className="ww-secondary" onClick={onCancel}>Cancel</button></div>
 </form>;
}

export function BudgetForm({budget,currency,onSave}: {budget: number; currency: string; onSave: (amount: number)=>void}){
 const [error,setError]=useState('');
 return <form className="ww-trip-inline ww-trip-form" aria-label="Edit planned budget" onSubmit={event=>{
  event.preventDefault();
  const value=String(new FormData(event.currentTarget).get('budget')??'').trim(),issue=amountError(value,currency);
  if(issue){setError(issue);return;}
  setError('');
  onSave(minorUnits(value,currency)!/10**currencyDecimals(currency));
 }}>
  <label>Planned budget ({currency}) <input name="budget" inputMode="decimal" maxLength={15} required defaultValue={budget} onChange={()=>setError('')}/></label>
  <p className="ww-small">Changing the plan budget does not change actual spending recorded in My Trip.</p>
  {error&&<p role="alert">{error}</p>}
  <div className="ww-trip-actions"><button type="submit">Save planned budget</button></div>
 </form>;
}
