import {lazy,Suspense,useEffect,useId,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {FiMapPin} from 'react-icons/fi';
import {minorUnits} from '../../utils/tripPlan.mjs';
import {LOCAL_CURRENCIES,currencyDecimals,currencyForCountry} from '../../utils/tripCurrency.mjs';
import {validateStayDrafts,type StayDraft} from '../../utils/stayDraft';
import {reviewTripStaysImport,type readTripStays,type saveTripStays,stayCostEstimate} from '../../utils/stayStorage';
import {coordinate} from '../../utils/mapData.mjs';
import {exactDestinationCity,destinationCountry} from '../../utils/itineraryDestination';
import {cityNearPoint,normalizeEventCity} from '../../utils/eventCities.mjs';
import {distanceKm} from '../../utils/discovery.mjs';
import {CitySearchInput} from './CitySearchInput';
import {searchStayLocations,validatedStaySearchScope,staySearchScopeLabel,staySearchRadiusKm,type StayLocationCandidate,type StayLocationMode,type StaySearchScope} from '../../utils/stayLocation';
import type {EventCity} from '../../utils/eventCities.mjs';
import type {MapPoint} from '../../utils/discovery.mjs';
import './accommodation-editor.css';
const AccommodationMapPicker=lazy(()=>import('./AccommodationMapPicker'));


export type AccommodationSeed={name:string;address?:string;latitude?:number;longitude?:number;searchScope?:StaySearchScope};
export function accommodationSeed(value:unknown):AccommodationSeed|undefined{
 if(!value||typeof value!=='object')return;
 const {name,address,latitude,longitude,searchScope}=value as Partial<AccommodationSeed>;
 if(typeof name!=='string'||!name.trim()||name.length>160)return;
 return {name,address:typeof address==='string'?address.slice(0,320):undefined,latitude:typeof latitude==='number'&&Number.isFinite(latitude)&&Math.abs(latitude)<=90?latitude:undefined,longitude:typeof longitude==='number'&&Number.isFinite(longitude)&&Math.abs(longitude)<=180?longitude:undefined,searchScope:validatedStaySearchScope(searchScope)??undefined};
}
export type StayRead=ReturnType<typeof readTripStays>;
type Save=(rows:StayDraft[],allowOverlap:boolean,revision:string|null)=>ReturnType<typeof saveTripStays>;
const departure=(s:StayDraft,date:string)=>!!s.checkIn&&!!s.checkOut&&s.checkIn<date&&date<=s.checkOut;
const overnight=(s:StayDraft,date:string)=>!!s.checkIn&&!!s.checkOut&&s.checkIn<=date&&date<s.checkOut;
// A final overnight stay may legitimately end on the day after the itinerary.
const outsideDates=(stay:StayDraft,first:string,last:string)=>Boolean(stay.checkIn&&(stay.checkIn<first||stay.checkIn>last)||stay.checkOut&&(stay.checkOut<first||stay.checkOut>nextDate(last)));
export function StaySummary({result,date,legacy,first,last}:{result:StayRead;date:string;legacy:string;first?:string;last?:string}){
 if(!result.ok)return <div><strong>Accommodation</strong><p className="ww-small">Saved stays could not be read.</p></div>;
 const stays=result.stays.filter(s=>departure(s,date)||overnight(s,date));
 const description=stays.length===0?(legacy||'No stay set for this day'):stays.length>2?`${stays.length} stays match this day. Check the dates.`:stays.map(s=>s.name+(s.checkIn===date?' · Check-in':s.checkOut===date?' · Checkout':'')).join(' / ');
 return <div><strong><FiMapPin aria-hidden="true"/> Accommodation</strong><p className="ww-small">{description}</p>{first&&last&&result.stays.some(s=>outsideDates(s,first,last))&&<p className="ww-small">Review accommodation dates outside your current trip.</p>}</div>;
}
export default function AccommodationEditor({result,tripId,currency,first,last,seed,onSave,onExport,city,destination,selectedDate}:{result:StayRead;tripId:string;currency:string;first:string;last:string;seed?:AccommodationSeed;onSave?:Save;onExport?:()=>void;city?:EventCity|null;destination?:string;selectedDate?:string}){
 const [editing,setEditing]=useState<{row:StayDraft|null;revision:string|null}|null>(()=>seed&&result.ok?{row:null,revision:result.revision}:null);
 const [seedAvailable,setSeedAvailable]=useState(Boolean(seed));
 const [pending,setPending]=useState<{rows:StayDraft[];revision:string|null;kind:'overlap'|'remove'|'import'}|null>(null);
 const [status,setStatus]=useState('');const [backup,setBackup]=useState('');
 if(!result.ok)return <p className="ww-save-form-error" role="alert">Accommodation data could not be read. Nothing was changed.</p>;
 const {stays,revision}=result;
 const save=(rows:StayDraft[],baseRevision:string|null,allowOverlap=false)=>{
  if(!onSave)return;
  const saved=onSave(rows,allowOverlap,baseRevision);
  if(saved.ok){setPending(null);setEditing(null);setSeedAvailable(false);setBackup('');setStatus('Accommodation saved.');return;}
  if(saved.reason==='overlap'){setPending({rows,revision:baseRevision,kind:'overlap'});setStatus('These dates overlap with another stay. Check them before keeping both.');return;}
  setPending(null);
  setStatus(saved.reason==='conflict'?'Another tab changed these stays. Cancel this edit and re-open it to review the latest details.':saved.reason==='invalid'?'Check the dates, location and amount. Nothing was changed.':'Accommodation could not be saved. Nothing was changed.');
 };
 const row=editing?.row;
 const seedForNew=editing&&row===null&&seedAvailable?seed:undefined;
 const tripCity=city??(destination?exactDestinationCity(destination):null);
 const tripCurrency=LOCAL_CURRENCIES.includes(currency)?currency:'AUD';
 return <section className="ww-stay-editor" aria-label="Manage accommodation">
  <h3>Accommodation</h3>
  <p className="ww-small">Optional. Confirm a map location only if you want to include the stay in routes. Stays are saved in this browser; use your device copy for backup until compatible account sync is available.</p>
  {onExport&&<p className="ww-small">Legacy accommodation backup is available if you previously used the older format.</p>}
  {stays.length===0&&!editing&&<p className="ww-small">No accommodation added.</p>}
  {stays.length>0&&!editing&&<ul>{stays.map(s=>{
   const {nights,totalMinor:total}=stayCostEstimate(s);
   const estimate=s.estimate;
   const format=(v:number)=>new Intl.NumberFormat(undefined,{style:'currency',currency:estimate!.currency,currencyDisplay:'code'}).format(v/10**currencyDecimals(estimate!.currency));
   return <li key={s.id}><details><summary>{s.name}{s.checkIn&&s.checkOut?` · ${s.checkIn} to ${s.checkOut}`:' · Dates incomplete'}</summary>
    {outsideDates(s,first,last)&&<p className="ww-small">Outside current trip dates. Check the booking before changing it.</p>}{s.address&&<p>{s.address}</p>}{(s.checkInTime||s.checkOutTime)&&<p className="ww-small">{s.checkInTime&&`Check-in ${s.checkInTime} `}{s.checkOutTime&&`Checkout ${s.checkOutTime}`}</p>}
    <p className="ww-small">{s.point?'Map location confirmed':'No confirmed map location'}</p>
    {estimate&&<p className="ww-small">Estimate only: {format(estimate.amountMinor)}{estimate.basis==='night'?` per night${total!=null?` · ${nights} nights · ${format(total)} total`:''}`:''}. Record actual payments separately in Spending under Accommodation.</p>}
    {s.notes&&<p>{s.notes}</p>}
    {onSave&&<div className="ww-trip-actions"><button className="ww-secondary" type="button" onClick={()=>{setEditing({row:s,revision});setPending(null);setStatus('');}}>Edit stay</button><button className="ww-secondary" type="button" onClick={()=>{setPending({rows:stays.filter(x=>x.id!==s.id),revision,kind:'remove'});setStatus('Remove this stay? Any actual expenses are kept.');}}>Remove stay</button></div>}
   </details></li>;
  })}</ul>}
  {onSave&&!editing&&!pending&&<button className="ww-secondary" type="button" onClick={()=>{setEditing({row:null,revision});setStatus('');}}>Add accommodation</button>}
  {onSave&&editing&&<AccommodationForm key={row?.id??'new'} row={row??null} seed={seedForNew} city={tripCity} destination={destination} first={first} last={last} selectedDate={selectedDate} tripCurrency={tripCurrency} onError={setStatus} onSave={saved=>save(row?stays.map(s=>s.id===saved.id?saved:s):[...stays,saved],editing.revision)} onCancel={()=>{setEditing(null);setSeedAvailable(false);setPending(null);setStatus('');}}/>}
  {!editing&&onSave&&onExport&&<details><summary>Legacy accommodation backup (advanced)</summary><div className="ww-trip-actions"><button className="ww-secondary" type="button" onClick={onExport}>Download legacy accommodation backup</button></div>
   <label>Paste legacy accommodation backup<textarea value={backup} onChange={e=>{setBackup(e.target.value);setPending(null);}} rows={3} maxLength={160000}/></label>
   <button className="ww-secondary" type="button" disabled={!backup.trim()} onClick={()=>{const parsed=reviewTripStaysImport(backup,tripId);if(!parsed.ok){setPending(null);setStatus('This is not a valid accommodation backup for this trip.');return;}setPending({rows:parsed.stays,revision,kind:'import'});setStatus(`Replace the ${stays.length} stays on this device with ${parsed.stays.length} stays from this backup? Other trip details are not changed.`);}}>Review backup</button>
  </details>}
  {status&&<p className="ww-small" role="status">{status}</p>}
  {pending&&<div className="ww-trip-actions"><button className="ww-secondary" type="button" onClick={()=>save(pending.rows,pending.revision,pending.kind==='overlap'||pending.kind==='remove')}>{pending.kind==='import'?'Confirm replace':pending.kind==='remove'?'Confirm removal':'Keep overlapping stays'}</button><button className="ww-secondary" type="button" onClick={()=>{setPending(null);setStatus('');}}>Cancel</button></div>}
 </section>;
}


type LocationDraft={lat:string;lng:string;confirmed:boolean};
function nextDate(date:string){const time=Date.parse(date);return Number.isFinite(time)?new Date(time+86400000).toISOString().slice(0,10):'';}
function AccommodationForm({row,seed,city,destination,first,last,selectedDate,tripCurrency,onError,onSave,onCancel}:{row:StayDraft|null;seed?:AccommodationSeed;city:EventCity|null;destination?:string;first:string;last:string;selectedDate?:string;tripCurrency:string;onError:(msg:string)=>void;onSave:(row:StayDraft)=>void;onCancel:()=>void}){
 const [name,setName]=useState(row?.name??seed?.name??'');
 const [address,setAddress]=useState(row?.address??seed?.address??'');
 const initialPoint=coordinate(row?.point?.latitude??seed?.latitude,row?.point?.longitude??seed?.longitude);
 // A saved pin far from the initial trip city never silently inherits its search scope.
 const addressCountry=destinationCountry(row?.address??seed?.address??'');
 const nearby=initialPoint?normalizeEventCity(cityNearPoint(initialPoint)):null;
 const suggestedScope=validatedStaySearchScope(row?.searchScope)??validatedStaySearchScope(seed?.searchScope)??(
  initialPoint&&city&&distanceKm(city,initialPoint)>staySearchRadiusKm?
   (nearby&&addressCountry===nearby.country?validatedStaySearchScope(nearby):null):
   city&&(!addressCountry||addressCountry===city.country)?validatedStaySearchScope(city):null);
 const [searchOverride,setSearchOverride]=useState<StaySearchScope|null>(null),[searchText,setSearchText]=useState<string|null>(null);
 const selectedScope=searchOverride??suggestedScope;
 const scopeText=searchText??(selectedScope?staySearchScopeLabel(selectedScope):'');
 const searchScope=selectedScope&&scopeText===staySearchScopeLabel(selectedScope)?selectedScope:null;
 const defaultCurrency=row?.estimate?.currency??currencyForCountry(selectedScope?.country??addressCountry??(!initialPoint&&destination?destinationCountry(destination):null))??'';
 const [estimateCurrency,setEstimateCurrency]=useState(defaultCurrency),currencyTouched=useRef(!!row?.estimate),amountEdited=useRef(false);
 useEffect(()=>{if(!currencyTouched.current&&!amountEdited.current)setEstimateCurrency(defaultCurrency);},[defaultCurrency]);
 const [pin,setPin]=useState<LocationDraft>({lat:initialPoint?String(initialPoint.lat):'',lng:initialPoint?String(initialPoint.lng):'',confirmed:!!row?.point});
 const [result,setResult]=useState<StayLocationCandidate[]>([]),[busy,setBusy]=useState(false),[lookupStatus,setLookupStatus]=useState(''),[mapOpen,setMapOpen]=useState(false);
 const request=useRef<AbortController|null>(null),checkId=useId();
 useEffect(()=>()=>request.current?.abort(),[]);
 const cancelLookup=()=>{request.current?.abort();request.current=null;setResult([]);setBusy(false);setLookupStatus('');};
 const invalidate=()=>{cancelLookup();setPin({lat:'',lng:'',confirmed:false});setMapOpen(false);};
 const applyPoint=(point:MapPoint)=>{setPin({lat:String(point.lat),lng:String(point.lng),confirmed:true});setMapOpen(false);
  if(searchScope&&distanceKm(searchScope,point)<=staySearchRadiusKm){setLookupStatus('Map location confirmed.');}
  else {if(!currencyTouched.current&&!amountEdited.current)setEstimateCurrency('');setLookupStatus('Map location confirmed. Choose a currency appropriate to this stay if you enter an estimate.');}
 };
 const lookup=async(mode:StayLocationMode)=>{
  const query=(mode==='hotel'?name:address).trim();if(!searchScope||query.length<3||busy)return;
  cancelLookup();const control=new AbortController();request.current=control;let timedOut=false;const timeout=setTimeout(()=>{timedOut=true;control.abort();},8000);
  setMapOpen(false);setBusy(true);setLookupStatus('Looking up accommodation…');
  try{const rows=await searchStayLocations(query,searchScope,mode,control.signal);if(request.current!==control||control.signal.aborted)return;setResult(rows);setLookupStatus(rows.length?'Choose the correct result to confirm its location.':'No precise match near the selected city. Try the other search, choose a map location, or save without one.');}
  catch{if(request.current===control&&(!control.signal.aborted||timedOut))setLookupStatus('Location search is unavailable. Choose a map location or save without one.');}
  finally{clearTimeout(timeout);if(request.current===control){request.current=null;setBusy(false);if(timedOut)setLookupStatus('Location search timed out. Choose a map location or save without one.');}}
 };
 const chooseResult=(candidate:StayLocationCandidate)=>{
  if(candidate.kind==='hotel'&&candidate.name)setName(candidate.name);
  if(candidate.address)setAddress(candidate.address);
  cancelLookup();applyPoint(candidate.point);
 };
 const point=coordinate(pin.lat,pin.lng),start=selectedDate&&selectedDate>=first&&selectedDate<=last?selectedDate:first;
 const end=last>start?last:nextDate(start);
 const validatedTripCity=validatedStaySearchScope(city);
 const initialCityLabel=validatedTripCity?staySearchScopeLabel(validatedTripCity):destination;
 const pickSearchCity=(next:EventCity)=>{
  const scope=validatedStaySearchScope(next);if(!scope)return;
  const previous=selectedScope;
  const same=previous&&previous.country===scope.country&&distanceKm(previous,scope)<2;
  if(!same)invalidate();else cancelLookup();
  if(!currencyTouched.current&&!amountEdited.current)setEstimateCurrency(currencyForCountry(scope.country)??'');
  setSearchOverride(scope);setSearchText(staySearchScopeLabel(scope));
  if(!same&&(currencyTouched.current||amountEdited.current)&&currencyForCountry(scope.country)!==estimateCurrency)setLookupStatus('Search city changed. Your existing estimate currency is unchanged; check it before saving.');
 };
 const submit=(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const f=new FormData(e.currentTarget),get=(field:string)=>String(f.get(field)??'').trim();
  const amount=get('amount'),ccy=get('currency'),basis=get('basis')==='night'?'night':'total';
  if(pin.confirmed&&!point){onError('Choose a valid map location or save without one.');return;}
  const minor=amount?minorUnits(amount,ccy):null;
  if(amount&&!ccy){onError('Choose the currency for this accommodation estimate.');return;}
  if(amount&&minor===null){onError('Enter a valid amount in '+ccy+'.');return;}
  // Preserve independent metadata (for example an existing payment association) when editing lodging details.
  const candidate:StayDraft={...(row??{}),id:row?.id??crypto.randomUUID(),name:name.trim(),searchScope:searchScope??undefined,checkIn:get('checkIn')||null,checkOut:get('checkOut')||null,address:address.trim()||undefined,checkInTime:get('checkInTime')||undefined,checkOutTime:get('checkOutTime')||undefined,notes:get('notes')||undefined,point:pin.confirmed&&point?{name:name.trim(),latitude:point.lat,longitude:point.lng,confirmation:'user-confirmed'}:null,estimate:minor===null?null:{kind:'estimate',amountMinor:minor,currency:ccy,basis}};
  const valid=validateStayDrafts([candidate]);if(!valid.ok){onError(valid.reason==='dates'?'Checkout must be after check-in.':valid.reason==='location'?'Choose a valid map location, or save without one.':'Check the accommodation name and details.');return;}
  onSave(valid.stays[0]);
 };
 return <form className="ww-trip-form" aria-label={row?'Edit accommodation':'Add accommodation'} onSubmit={submit}>
  {initialCityLabel&&<p className="ww-small">Trip city: {initialCityLabel}</p>}
  <div className="ww-trip-settings-fields">
   <label>Hotel name<input name="name" required maxLength={160} value={name} onChange={e=>{setName(e.target.value);invalidate();}}/></label>
   <label>Address (optional)<input name="address" maxLength={320} value={address} onChange={e=>{setAddress(e.target.value);invalidate();}}/></label>
   <label>Check-in date<input type="date" name="checkIn" defaultValue={row?row.checkIn??'':start}/></label>
   <label>Checkout date<input type="date" name="checkOut" defaultValue={row?row.checkOut??'':end}/></label>
  </div>
  <section className="ww-stay-location" aria-label="Accommodation location">
   <h4>Map location (optional)</h4>
   <p className="ww-small">{pin.confirmed&&point?'Confirmed for trip routes.':point?'Review the supplied location before confirming.':'Search by hotel or address, or select a position on the map. Searches use OpenStreetMap/Photon with the query and selected city.'}</p>
   <label>Search city <CitySearchInput aria-label="Accommodation search city" value={scopeText} maxLength={100} placeholder="e.g. Kyoto, Japan" onChange={event=>{setSearchText(event.target.value);invalidate();if(!currencyTouched.current&&!amountEdited.current)setEstimateCurrency('');}} onCityPick={pickSearchCity}/></label>
   {!searchScope&&<p className="ww-small">Choose a city suggestion to search there, or save without a map location.</p>}
   {(searchScope||point)&&<div className="ww-trip-actions"><button type="button" className="ww-secondary" onClick={()=>lookup('hotel')} disabled={!searchScope||busy||name.trim().length<3}>Find hotel</button><button type="button" className="ww-secondary" onClick={()=>lookup('address')} disabled={!searchScope||busy||address.trim().length<3}>Find address</button><button type="button" className="ww-secondary" disabled={busy} onClick={()=>{cancelLookup();setMapOpen(v=>!v);}}>{mapOpen?'Hide map':'Choose on map'}</button></div>}

   {lookupStatus&&<p className="ww-small" role="status">{lookupStatus}</p>}
   {result.length>0&&<div className="ww-stay-location-options" aria-label="Location search results">{result.map(candidate=><button key={candidate.id} type="button" className="ww-secondary" onClick={()=>chooseResult(candidate)}><strong>{candidate.name||'Address result'}</strong><small>{candidate.address||'No street address listed'} · {candidate.distanceKm.toFixed(1)} km from selected city · OpenStreetMap</small><span>Use this location</span></button>)}</div>}
   {mapOpen&&(point||searchScope)&&<Suspense fallback={<p className="ww-small">Opening map…</p>}><AccommodationMapPicker center={(point??searchScope)!} onChoose={applyPoint} onClose={()=>setMapOpen(false)}/></Suspense>}
   {point&&!pin.confirmed&&<button type="button" className="ww-secondary" onClick={()=>applyPoint(point)}>Confirm supplied location</button>}
   {pin.confirmed&&<button type="button" className="ww-secondary" onClick={()=>{setPin({lat:'',lng:'',confirmed:false});setLookupStatus('');}}>Remove confirmed location</button>}
   <details><summary>Advanced map coordinates</summary><div className="ww-trip-settings-fields ww-stay-advanced">
    <label>Latitude<input inputMode="decimal" name="lat" value={pin.lat} onChange={e=>setPin({...pin,lat:e.target.value,confirmed:false})}/></label>
    <label>Longitude<input inputMode="decimal" name="lng" value={pin.lng} onChange={e=>setPin({...pin,lng:e.target.value,confirmed:false})}/></label>
    <div><input type="checkbox" name="confirmed" id={checkId} checked={pin.confirmed} onChange={e=>{setPin({...pin,confirmed:e.target.checked});setLookupStatus('');}} style={{width:'auto'}}/> <label style={{display:'inline'}} htmlFor={checkId}>I confirm these coordinates identify this accommodation</label></div>
   </div></details>
  </section>
  <details><summary>Times, map, estimate and notes</summary><div className="ww-trip-settings-fields">
   <label>Check-in time<input type="time" name="checkInTime" defaultValue={row?.checkInTime??''}/></label>
   <label>Checkout time<input type="time" name="checkOutTime" defaultValue={row?.checkOutTime??''}/></label>
   <label>Estimated amount<input inputMode="decimal" name="amount" defaultValue={row?.estimate?row.estimate.amountMinor/10**currencyDecimals(row.estimate.currency):''} onChange={()=>{amountEdited.current=true;}}/></label>
   <label>Currency<select name="currency" value={estimateCurrency} onChange={e=>{currencyTouched.current=true;setEstimateCurrency(e.target.value);}}><option value="">Choose currency ({tripCurrency} trip budget currency)</option>{LOCAL_CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></label>
   <label>Price basis<select name="basis" defaultValue={row?.estimate?.basis??'total'}><option value="total">Whole stay</option><option value="night">Per night</option></select></label>
   <label>Notes (no booking reference or payment details)<textarea name="notes" maxLength={1200} rows={3} defaultValue={row?.notes??''}/></label>
  </div></details>
  <div className="ww-trip-actions"><button className="ww-primary" type="submit">Save accommodation</button><button className="ww-secondary" type="button" onClick={onCancel}>Cancel edit</button></div>
 </form>;
}
