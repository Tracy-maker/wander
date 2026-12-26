import {CitySearchInput} from './CitySearchInput';
import {useCallback,useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import type {FormEvent,MutableRefObject,TextareaHTMLAttributes} from 'react';
import {Link} from 'react-router-dom';
import type {EditableActivity,ItineraryActivity,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {MAX_TRANSPORT_NOTE_LENGTH} from '../../utils/pipItinerary.mjs';
import type {SavedPlace} from '../../utils/tripPlan.mjs';
import {amountError,minorUnits} from '../../utils/tripPlan.mjs';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';
import {foreignActivityEstimate} from '../../utils/activityEstimate';
import {coordinate} from '../../utils/mapData.mjs';
import {countryCodeForName,searchEventCities} from '../../utils/eventCities.mjs';
import type {EventCity} from '../../utils/eventCities.mjs';
import {destinationCountry,exactDestinationCity,isPinOutsideTripCity,isPlaceNearTripCity,isSavedTripCity,searchDestinationGuidePlaces,searchDestinationPlaces} from '../../utils/itineraryDestination';
import {publicExploreLink} from '../../utils/pipDestination.mjs';

export type StopFormDraft={
 title:string;category:string;placeId:string;error:string;lookup:string;lookupNote:string;
 cities:EventCity[];results:SavedPlace[];found:SavedPlace|null;time:string;estimate:string;detailsOpen:boolean;autoSearched:boolean;
};

export function StopForm({draft,stop,places,currency,destination,city,showLookup,exploreFirst=false,locationOnly=false,swapPlace=false,cityOnly=false,showEstimate=true,exploreLink,onExplore,onCity,onSave,onCancel}: {
 draft?: MutableRefObject<StopFormDraft|null>;
 stop?: EditableActivity;
 places: SavedPlace[];
 destination: string;
 city: EventCity|null;
 showLookup: boolean;
 exploreFirst?: boolean;
 locationOnly?: boolean;
 swapPlace?: boolean;
 cityOnly?: boolean;
 showEstimate?: boolean;
 exploreLink?: string;
 onExplore: ()=>void;
 onCity: (city: EventCity)=>void;
 currency: string;
 onSave: (stop: ItineraryActivity, savedPlace?: SavedPlace)=>void;
 onCancel: ()=>void;
}){
 const nameInput=useRef<HTMLInputElement>(null);
 const timeChoices=useId();
 const cityInput=useRef<HTMLInputElement>(null);
 const replacementSelect=useRef<HTMLSelectElement>(null),lookupSummary=useRef<HTMLElement>(null);
 const previous=draft?.current;
 const [title,setTitle]=useState(()=>previous?.title??stop?.title??'');
 const [category,setCategory]=useState(()=>previous?.category??stop?.category??'');
 const invalidOriginalPin=isPinOutsideTripCity(city,stop?.place);
 const [placeId,setPlaceId]=useState(()=>previous?.placeId??(invalidOriginalPin?'':stop?.place?.id??''));
 const [error,setError]=useState(()=>previous?.error??'');
 const [lookup,setLookup]=useState(()=>previous?.lookup??(locationOnly&&city?stop?.title??'':city||destinationCountry(destination)?'':destination));
 const [lookupNote,setLookupNote]=useState(()=>previous?.lookupNote??'');
 const [cities,setCities]=useState<EventCity[]>(()=>previous?.cities??[]),[results,setResults]=useState<SavedPlace[]>(()=>previous?.results??[]);
 const [found,setFound]=useState<SavedPlace|null>(()=>previous?.found??null),[loading,setLoading]=useState(false);
 const [time,setTime]=useState(()=>previous?.time??stop?.time??'');
 const foreign=Boolean(stop&&foreignActivityEstimate(stop,currency));
 const [estimate,setEstimate]=useState(()=>previous?.estimate??(foreign?'':String(stop?.estimate??'')));
 const [detailsOpen,setDetailsOpen]=useState(()=>previous?.detailsOpen??false);
 const request=useRef<AbortController|null>(null),autoSearched=useRef(previous?.autoSearched??false);
 // The workspace unmounts inactive panels. Keep only this current editor's unsaved draft
 // in its parent (memory only), not in local storage nor in another trip.
 useLayoutEffect(()=>{
  if(draft)draft.current={title,category,placeId,error,lookup,lookupNote,cities,results,found,time,estimate,detailsOpen,autoSearched:autoSearched.current};
 },[draft,title,category,placeId,error,lookup,lookupNote,cities,results,found,time,estimate,detailsOpen,loading]);
 useEffect(()=>()=>request.current?.abort(),[]);
 const country=destinationCountry(destination);
 const countryOnly=!destination.includes(',')&&Boolean(countryCodeForName(destination));
 const search=useCallback(async()=>{
  const q=lookup.trim();if(q.length<2){setLookupNote('Enter at least two characters.');return;}
  request.current?.abort();const controller=new AbortController();request.current=controller;
  const timer=setTimeout(()=>controller.abort('timeout'),8000);
  setLoading(true);setLookupNote('');setCities([]);setResults([]);
  try{
   if(city){
    let matches:SavedPlace[]=[];
    if(locationOnly){
     const nonEmpty=async (search:Promise<SavedPlace[]>)=>{const rows=await search;if(!rows.length)throw Error('No match');return rows;};
     matches=await Promise.any([nonEmpty(searchDestinationPlaces(q,city,controller.signal)),nonEmpty(searchDestinationGuidePlaces(q,city,controller.signal))]);
    }else matches=await searchDestinationPlaces(q,city,controller.signal);
    if(controller.signal.aborted)return;
    setResults(matches);setLookupNote(matches.length?'':swapPlace?'No nearby matches. Try another spelling or keep this stop.':'No nearby matches. Try another spelling, or save without a map pin.');
   }else{
    const cityQuery=country&&!q.includes(',')?q+', '+country:q;
    const known=exactDestinationCity(cityQuery);
    const matches=(known?[known]:await searchEventCities(cityQuery,controller.signal)).filter(c=>isSavedTripCity(destination,c,true));
    if(controller.signal.aborted)return;
    setCities(matches);setLookupNote(matches.length?'':'No matching city found for this destination.');
   }
  }catch{if(!controller.signal.aborted||controller.signal.reason==='timeout')setLookupNote(swapPlace?'Search is temporarily unavailable. Choose a favorite or keep this stop.':'Search is temporarily unavailable. You can still save without a map pin.');}
  finally{clearTimeout(timer);if(request.current===controller&&(!controller.signal.aborted||controller.signal.reason==='timeout'))setLoading(false);}
 },[city,country,destination,locationOnly,lookup,swapPlace]);
 useEffect(()=>{
  if(!locationOnly||!city||lookup.trim().length<2||autoSearched.current)return;
  autoSearched.current=true;
  void search();
 },[locationOnly,city,lookup,search]);
 useEffect(()=>{
  if(swapPlace){
   const chooser=replacementSelect.current;
   if(chooser&&Array.from(chooser.options).some(option=>!option.disabled&&option.value&&option.value!==chooser.value)){chooser.focus();return;}
   (cityInput.current?.getClientRects().length?cityInput.current:lookupSummary.current)?.focus();return;
  }
  (exploreFirst||locationOnly?cityInput:nameInput).current?.focus();
 },[exploreFirst,locationOnly,swapPlace]);
 const nearbyPlaces=places.filter(place=>isPlaceNearTripCity(city,place));
 const choices=found&&isPlaceNearTripCity(city,found)&&!nearbyPlaces.some(p=>p.id===found.id)?[...nearbyPlaces,found]:nearbyPlaces;
 function chooseDestination(item:EventCity){
  if(!isSavedTripCity(destination,item,true)){setLookupNote('Choose a match for '+destination+'. This trip’s destination won’t change.');return;}
  onCity(item);setCities([]);setLookup(locationOnly?title:'');setLookupNote('');
 }
 const pinned=invalidOriginalPin?undefined:stop?.place;
 const pinnedOutsideSaved=pinned&&!places.some(p=>p.id===pinned.id);
 const label=cityOnly?'Choose a city for Pip':locationOnly?'Confirm map location':swapPlace?'Change place':stop?'Edit stop':'Add a stop';
 const candidate=swapPlace&&placeId!==stop?.place?.id?choices.find(p=>p.id===placeId):null;
 function chooseReplacement(place:SavedPlace){
  setPlaceId(place.id);setTitle(place.name);setCategory(place.kind==='food'?'Food':'Explore');setError('');
 }
 function submit(event: FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(cityOnly)return;
  const fields=new FormData(event.currentTarget),amount=String(fields.get('estimate')??'').trim();
  if(!title.trim()){setError('Enter a name for this stop.');return;}
  if(swapPlace&&!candidate){setError('Choose a different place to replace this stop.');return;}
  const place=choices.find(p=>p.id===placeId);
  const point=coordinate(place?.latitude,place?.longitude);
  const verified=place&&point?{id:place.id,name:place.name,latitude:point.lat,longitude:point.lng}:pinned?.id===placeId?pinned:undefined;
  if(locationOnly){
   if(!stop||!verified){setError('Choose a place to confirm its map location.');return;}
   onSave({...stop,place:verified,optionalUnpaidEstimateCurrency:foreign||stop.place?.id===verified.id?stop.optionalUnpaidEstimateCurrency:undefined},place);return;
  }
  const originalEstimate=stop?.estimate??null, unchanged=!showEstimate||!foreign&&amount===String(originalEstimate??'');
  const issue=amount&&!unchanged?amountError(amount,currency,true):'';
  if(issue){setError(issue);return;}
  const sameStop=title.trim()===stop?.title&&placeId===(stop?.place?.id??'');
  const removeForeign=foreign&&showEstimate&&fields.get('removeForeignEstimate')==='on';
  const preserveForeign=foreign&&!swapPlace&&!removeForeign&&(!showEstimate||!amount)&&sameStop;
  const nextEstimate=swapPlace||removeForeign||foreign&&!amount&&!preserveForeign?null:unchanged||preserveForeign?originalEstimate:amount?minorUnits(amount,currency)!/10**currencyDecimals(currency):null;
  const estimateCurrency=preserveForeign?stop?.optionalUnpaidEstimateCurrency:showEstimate
   ?fields.get('optionalUnpaidEstimate')==='on'&&nextEstimate!==null&&nextEstimate>0
    ?currency:undefined
   :sameStop?stop?.optionalUnpaidEstimateCurrency:undefined;
  onSave({
   title:title.trim(),
   time:String(fields.get('time')??'').trim(),
   category:String(fields.get('category')??'').trim()||'Activity',
   estimate:nextEstimate,optionalUnpaidEstimateCurrency:estimateCurrency,
   priceEvidence:sameStop&&unchanged?stop?.priceEvidence:nextEstimate!==null&&!preserveForeign?{kind:'user-estimate',source:'Traveler-entered estimate',recordedAt:new Date().toISOString()}:undefined,
   place:verified||(!placeId&&invalidOriginalPin?stop?.place:undefined),
  },place);
 }
 const stopDetails=<div className="ww-trip-edit-grid">
   <label>Time (optional) <input name="time" aria-label="Time (optional)" readOnly={swapPlace} list={timeChoices} value={time} onChange={e=>setTime(e.target.value)} maxLength={30} placeholder="e.g. 19:30 or 19:30–21:00"/><datalist id={timeChoices}>{Array.from({length:24},(_,hour)=><option key={hour} value={String(hour).padStart(2,'0')+':00'}/>)}</datalist><small>Destination local time, or leave blank.</small></label>
   <label>Category (optional) <input name="category" value={category} onChange={e=>setCategory(e.target.value)} maxLength={40} placeholder="e.g. Food"/></label>
   {showEstimate&&<label>Estimated cost ({currency}, optional) <input name="estimate" inputMode="decimal" maxLength={15} value={estimate} onChange={e=>setEstimate(e.target.value)}/></label>}
   {showEstimate&&foreign&&<><small>Original estimate: {stop?.optionalUnpaidEstimateCurrency} {stop?.estimate}. Not counted in {currency} totals. Enter a replacement in {currency} or keep the original amount by leaving this blank.</small><label><span><input name="removeForeignEstimate" type="checkbox"/> Remove the original estimate</span></label></>}
   {showEstimate&&Number(estimate)>0&&<label><span><input key={title+':'+placeId} name="optionalUnpaidEstimate" type="checkbox" defaultChecked={stop?.optionalUnpaidEstimateCurrency===currency&&title.trim()===stop.title&&placeId===(stop.place?.id??'')}/> Use this price in What If (optional and unpaid)</span></label>}
  </div>;
 return <form className="ww-trip-inline ww-trip-form" aria-label={label} onSubmit={submit}>
  <h3>{label}</h3>
  {locationOnly&&<p className="ww-small">Choose a saved place or a search result for {title}. This changes the map pin, not your itinerary.</p>}
  {swapPlace&&<p className="ww-small">Replace {stop?.title} with a place from this city. The time stays the same. Nothing changes until you save.</p>}
  {(choices.length>0||pinned)&&<label>Map location <select ref={replacementSelect} aria-label="Map location" value={placeId} onChange={event=>{
   const id=event.target.value;
   const next=choices.find(p=>p.id===id);
   if(swapPlace&&next&&id!==stop?.place?.id){chooseReplacement(next);return;}
   setPlaceId(id);
   if(!title.trim())setTitle(next?.name??'');
  }}>
   <option value="">No map location</option>
   {pinnedOutsideSaved&&<option value={pinned.id}>{pinned.name} (current pin)</option>}
   {choices.map(place=><option key={place.id} value={place.id}>{place.name}{place.address?' · '+place.address:''}</option>)}
  </select></label>}
  {showLookup&&<div className="ww-trip-lookup">
   {city?<><p className="ww-small">{places.length?'Saved places near ':'No saved places near '}{city.name}{places.length?'.':'. You can search below or save a place in Explore.'}</p>
    {!locationOnly&&!swapPlace&&<p className="ww-small"><Link className="ww-trip-explore-link" to={exploreLink??publicExploreLink({...city,label:city.name})} onClick={onExplore}>Explore {city.name}</Link> · Save a place there, then return here. Save this stop first to keep any edits.</p>}</>:
    <p className="ww-small">{cityOnly?<>Choose a city for {destination} so Pip can find nearby places.</>:countryOnly?<>Choose a city in {destination} before adding a map location.</>:<>Confirm the map location for {destination} before adding a pin.</>} Your current location is not used.</p>}
   <details open={locationOnly||(swapPlace&&!places.length)||(exploreFirst&&!city)||cityOnly?true:undefined}>
    <summary ref={lookupSummary}>{city?'Search places near '+city.name:countryOnly?'Choose destination city':'Confirm saved destination'}</summary>
    {city?<label>Place name
     <input ref={cityInput} value={lookup} onChange={e=>setLookup(e.target.value)} maxLength={120} onKeyDown={e=>{
      if(e.key==='Enter'){e.preventDefault();if(!loading)void search();}
     }} placeholder="e.g. Sensō-ji Temple" />
    </label>:<CitySearchInput aria-label="City name" ref={cityInput} value={lookup} onChange={e=>setLookup(e.target.value)} maxLength={120}
     hideSuggestions={loading||cities.length>0} onCityPick={chooseDestination}
     onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(!loading)void search();}}} placeholder="e.g. Tokyo" />}
    <button type="button" className="ww-secondary" onClick={()=>void search()} disabled={loading}>{loading?'Searching…':'Search'}</button>
    {lookupNote&&<p role="status" className="ww-small">{locationOnly&&!results.length?'No confirmed match right now. Your stop is already saved in the itinerary.':cityOnly&&lookupNote.startsWith('Search is temporarily unavailable.')?'City search is temporarily unavailable. Try again or edit the trip yourself.':lookupNote}</p>}
    {locationOnly&&city&&lookupNote&&!results.length&&<Link to={exploreLink??publicExploreLink({...city,label:city.name})} onClick={onExplore}>Explore {city.name} instead</Link>}
    {cities.map((item,index)=><button type="button" className="ww-secondary" key={item.name+index} onClick={()=>chooseDestination(item)}>{item.name}{item.country?' · '+item.country:''}</button>)}
    {results.filter(item=>isPlaceNearTripCity(city,item)).map(item=><div key={item.id}>
     <button type="button" className="ww-secondary" onClick={()=>{
      setFound(item);if(swapPlace)chooseReplacement(item);else{setPlaceId(item.id);if(!title.trim())setTitle(item.name);}setLookupNote('Selected '+item.name+' for this stop.');
     }}>Use {item.name}</button>{item.address&&<span className="ww-small"> {item.address}</span>}
    </div>)}
    {city&&<p className="ww-small">Place search: <a href="https://photon.komoot.io/" target="_blank" rel="noreferrer">Photon</a> · © OpenStreetMap contributors</p>}
   </details>
  </div>}
  {!locationOnly&&!cityOnly&&<><label>Stop name <input ref={nameInput} value={title} onChange={event=>setTitle(event.target.value)} required maxLength={180} placeholder="e.g. Visit the botanic garden"/></label>
  {stop?stopDetails:<details className="ww-trip-lookup" open={detailsOpen} onToggle={event=>setDetailsOpen(event.currentTarget.open)}>
   <summary>Add time or details (optional)</summary>
   {stopDetails}
  </details>}</>}
  {error&&<p role="alert">{error}</p>}
  <div className="ww-trip-actions">{!cityOnly&&<button type="submit" disabled={(locationOnly&&!choices.some(item=>item.id===placeId))||(swapPlace&&!candidate)}>{locationOnly?'Confirm location':swapPlace?'Save replacement':'Save stop'}</button>}<button type="button" className="ww-secondary" onClick={onCancel}>{locationOnly?'Keep stop as-is':'Cancel'}</button></div>
 </form>;
}

export function MoveStopsForm({draft,options,wholeDay,limitedByEventDates=false,onMove,onCancel}: {
 draft?: MutableRefObject<string>;
 options: {id: string; label: string}[];
 limitedByEventDates?:boolean;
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
  <label>Move to <select aria-label="Move to" ref={selector} name="target" defaultValue={draft?.current??''} onChange={event=>{if(draft)draft.current=event.target.value;}} required disabled={!options.length}><option value="" disabled>Choose a day</option>
   {options.map(option=><option key={option.id} value={option.id}>{option.label}</option>)}
  </select></label>
  {limitedByEventDates&&<p className="ww-small">{options.length?'Only dates when every selected event is listed are available.':'None of the other trip days match the selected event dates. No stops were moved.'}</p>}
  <p className="ww-small">Existing stops on the destination day stay in place. Moved stops go after them.</p>
  <div className="ww-trip-actions"><button type="submit" disabled={!options.length}>Confirm move</button><button type="button" className="ww-secondary" onClick={onCancel}>Cancel</button></div>
 </form>;
}

export function BudgetForm({budget,budgetIntent,currency,onSave,preview=false}: {budget:number;budgetIntent?:SavedItinerary['budgetIntent'];currency:string;onSave:(amount:number,reviewed:{budget:number;budgetIntent?:SavedItinerary['budgetIntent']},intent:SavedItinerary['budgetIntent'])=>void;preview?:boolean}){
 const [error,setError]=useState(''),[saved,setSaved]=useState('');
 const [reviewed,setReviewed]=useState({budget,budgetIntent});
 const [draft,setDraft]=useState(budget||budgetIntent==='zero'?String(budget):'');
 const [free,setFree]=useState(budgetIntent==='free');
 const dirty=useRef(false);
 const stale=budget!==reviewed.budget||budgetIntent!==reviewed.budgetIntent;
 function reload(){dirty.current=false;setReviewed({budget,budgetIntent});setDraft(budget||budgetIntent==='zero'?String(budget):'');setFree(budgetIntent==='free');setError('');setSaved('');}
 useEffect(()=>{if(!dirty.current){setReviewed({budget,budgetIntent});setDraft(budget||budgetIntent==='zero'?String(budget):'');setFree(budgetIntent==='free');}},[budget,budgetIntent]);
 const name=useId();
 return <form className="ww-trip-inline ww-trip-form" aria-label="Edit planned budget" onSubmit={event=>{
  event.preventDefault();
  const value=String(new FormData(event.currentTarget).get('budget')??'').trim(),issue=value?amountError(value,currency,true):'';
  setSaved('');
  if(issue){setError(issue);return;}
  setError('');
  const amount=value?minorUnits(value,currency)!/10**currencyDecimals(currency):0;
  try{
   const intent=amount>0?undefined:value!==''?'zero':free?'free':'later';
   onSave(amount,reviewed,intent);
   dirty.current=false;
   setReviewed({budget:amount,budgetIntent:intent});
   setSaved(preview?'Sample budget updated (not saved).':amount?'Budget saved: '+currency+' '+amount.toLocaleString(undefined,{maximumFractionDigits:4})+'.':intent==='zero'?'Zero budget saved: '+currency+' 0.':intent==='free'?'Free activities only saved.':'Planned budget cleared.');
  }catch{setError('Could not save the planned budget. Your previous budget is unchanged.');}
 }}>
  <label>Planned budget ({currency}) <input name="budget" inputMode="decimal" maxLength={15} placeholder="Not set" value={draft} aria-invalid={Boolean(error)} aria-describedby={error?name:undefined} onChange={event=>{dirty.current=true;setDraft(event.target.value);setError('');setSaved('');}}/></label>
  <label><input type="checkbox" checked={free} disabled={draft.trim()!==''} onChange={e=>{dirty.current=true;setFree(e.target.checked);}}/> Free activities only when no amount is set</label>
  <p className="ww-small">Leave the amount blank to decide later; enter 0 for an explicit zero budget. This never changes activities or payments.</p>
  <div className="ww-trip-actions"><button type="submit">Save planned budget</button>
   {stale&&<button type="button" className="ww-secondary" onClick={reload}>Reload latest budget</button>}
   {error&&<span id={name} role="alert" className="ww-small ww-save-form-error">{error}</span>}
   <span role="status" className="ww-small ww-save-form-status">{saved}</span>
  </div>
 </form>;
}

// Shared multiline control keeps the model and manual note limits aligned.
export function TransportNoteField(props:Pick<TextareaHTMLAttributes<HTMLTextAreaElement>,'value'|'defaultValue'|'onChange'|'name'|'placeholder'>){
 const transportHint=useId();
 return <label style={{display:'grid',gap:5,minWidth:0,maxWidth:'100%',fontSize:13}}>Transport (optional)
  <textarea {...props} aria-label="Transport (optional)" aria-describedby={transportHint} rows={3} autoComplete="off" maxLength={MAX_TRANSPORT_NOTE_LENGTH} style={{display:'block',width:'100%',minWidth:0,maxWidth:'100%',boxSizing:'border-box',resize:'vertical',font:'inherit',fontSize:'1rem',lineHeight:1.4,border:'1px solid #cdd9ce',borderRadius:9,padding:8,background:'#fff',color:'#183f43'}}/>
  <small id={transportHint} className="ww-small">Up to {MAX_TRANSPORT_NOTE_LENGTH} characters.</small></label>;
}
export function StayTransportForm({accommodation,transport,onSave,preview=false}: {accommodation:string;transport:string;onSave:(notes:{accommodation:string;transport:string})=>void;preview?:boolean}){
 const [error,setError]=useState(''),[saved,setSaved]=useState('');
 return <form className="ww-trip-inline ww-trip-form" aria-label="Stay and transport" onChange={()=>{setError('');setSaved('');}} onSubmit={event=>{
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  const notes={accommodation:String(fields.get('accommodation')||'').trim(),transport:String(fields.get('transport')||'').trim()};
  setError('');setSaved('');
  try{
   onSave(notes);
   setSaved(preview?'Sample stay and transport updated (not saved).':notes.accommodation||notes.transport?'Stay and transport saved.':'Stay and transport cleared.');
  }catch{setError('Could not save stay and transport. Your previous details are unchanged.');}
 }}>
  <div className="ww-trip-settings-fields"><label>Staying near (optional) <input autoComplete="off" name="accommodation" maxLength={200} defaultValue={accommodation} placeholder="e.g. Near Tokyo Station"/></label>
  <TransportNoteField name="transport" defaultValue={transport} placeholder="e.g. Flight to Tokyo, then metro"/></div>
  <p className="ww-small">Optional details for the whole trip. Nothing is booked.</p>
  <div className="ww-trip-actions"><button type="submit">Save stay &amp; transport</button>
   {error&&<span role="alert" className="ww-small ww-save-form-error">{error}</span>}
   <span role="status" className="ww-small ww-save-form-status">{saved}</span>
  </div>
 </form>;
}
