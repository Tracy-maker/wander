import {useId,useState} from 'react';
import type {FormEvent} from 'react';
import {FiMapPin} from 'react-icons/fi';
import {minorUnits} from '../../utils/tripPlan.mjs';
import {LOCAL_CURRENCIES,currencyDecimals} from '../../utils/tripCurrency.mjs';
import {validateStayDrafts,type StayDraft} from '../../utils/stayDraft';
import {reviewTripStaysImport,type readTripStays,type saveTripStays,stayCostEstimate} from '../../utils/stayStorage';

export type AccommodationSeed={name:string;address?:string;latitude?:number;longitude?:number};
export function accommodationSeed(value:unknown):AccommodationSeed|undefined{
 if(!value||typeof value!=='object')return;
 const {name,address,latitude,longitude}=value as Partial<AccommodationSeed>;
 if(typeof name!=='string'||!name.trim()||name.length>160)return;
 return {name,address:typeof address==='string'?address.slice(0,320):undefined,latitude:typeof latitude==='number'&&Number.isFinite(latitude)&&Math.abs(latitude)<=90?latitude:undefined,longitude:typeof longitude==='number'&&Number.isFinite(longitude)&&Math.abs(longitude)<=180?longitude:undefined};
}
export type StayRead=ReturnType<typeof readTripStays>;
type Save=(rows:StayDraft[],allowOverlap:boolean,revision:string|null)=>ReturnType<typeof saveTripStays>;
const departure=(s:StayDraft,date:string)=>!!s.checkIn&&!!s.checkOut&&s.checkIn<date&&date<=s.checkOut;
const overnight=(s:StayDraft,date:string)=>!!s.checkIn&&!!s.checkOut&&s.checkIn<=date&&date<s.checkOut;
export function StaySummary({result,date,legacy}:{result:StayRead;date:string;legacy:string}){
 if(!result.ok)return <div><strong>Accommodation</strong><p className="ww-small">Saved stays could not be read.</p></div>;
 const stays=result.stays.filter(s=>departure(s,date)||overnight(s,date));
 const description=stays.length===0?(legacy||'No stay set for this day'):stays.length>2?`${stays.length} stays match this day. Check the dates.`:stays.map(s=>s.name+(s.checkIn===date?' · Check-in':s.checkOut===date?' · Checkout':'')).join(' / ');
 return <div><strong><FiMapPin aria-hidden="true"/> Accommodation</strong><p className="ww-small">{description}</p></div>;
}
export default function AccommodationEditor({result,tripId,currency,first,last,seed,onSave,onExport}:{result:StayRead;tripId:string;currency:string;first:string;last:string;seed?:AccommodationSeed;onSave?:Save;onExport?:()=>void}){
 const [editing,setEditing]=useState<{row:StayDraft|null;revision:string|null}|null>(()=>seed&&result.ok?{row:null,revision:result.revision}:null);
 const [pending,setPending]=useState<{rows:StayDraft[];revision:string|null;kind:'overlap'|'remove'|'import'}|null>(null);
 const [status,setStatus]=useState('');const [backup,setBackup]=useState('');const confirmed=useId();
 if(!result.ok)return <p className="ww-save-form-error" role="alert">Accommodation data could not be read. Nothing was changed.</p>;
 const {stays,revision}=result;
 const save=(rows:StayDraft[],baseRevision:string|null,allowOverlap=false)=>{
  if(!onSave)return;
  const saved=onSave(rows,allowOverlap,baseRevision);
  if(saved.ok){setPending(null);setEditing(null);setBackup('');setStatus('Saved on this device.');return;}
  if(saved.reason==='overlap'){setPending({rows,revision:baseRevision,kind:'overlap'});setStatus('These dates overlap with another stay. Check them before keeping both.');return;}
  setPending(null);
  setStatus(saved.reason==='conflict'?'Another tab changed these stays. Cancel this edit and re-open it to review the latest details.':saved.reason==='invalid'?'Check the dates, location and amount. Nothing was changed.':'Accommodation could not be saved. Nothing was changed.');
 };
 const reconfirm=(input:HTMLInputElement)=>{const check=input.form?.elements.namedItem('confirmed');if(check instanceof HTMLInputElement)check.checked=false;};
 const submit=(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();if(!editing)return;
  const f=new FormData(e.currentTarget),get=(name:string)=>String(f.get(name)??'').trim();
  const name=get('name'),lat=get('lat'),lng=get('lng'),amount=get('amount'),ccy=get('currency'),basis=get('basis')==='night'?'night':'total';
  const mapChecked=f.get('confirmed')==='on';
  if(mapChecked&&(!lat||!lng)){setStatus('Enter both coordinates to confirm the map location.');return;}
  const minor=amount?minorUnits(amount,ccy):null;
  if(amount&&minor===null){setStatus('Enter a valid amount in '+ccy+'.');return;}
  const row:StayDraft={id:editing.row?.id??crypto.randomUUID(),name,checkIn:get('checkIn')||null,checkOut:get('checkOut')||null,address:get('address')||undefined,checkInTime:get('checkInTime')||undefined,checkOutTime:get('checkOutTime')||undefined,notes:get('notes')||undefined,point:mapChecked?{name,latitude:Number(lat),longitude:Number(lng),confirmation:'user-confirmed'}:null,estimate:minor===null?null:{kind:'estimate',amountMinor:minor,currency:ccy,basis}};
  const valid=validateStayDrafts([row]);
  if(!valid.ok){setStatus(valid.reason==='dates'?'Checkout must be after check-in.':valid.reason==='location'?'Enter valid latitude and longitude, or leave the map location unconfirmed.':'Check the accommodation name and details.');return;}
  save(editing.row?stays.map(s=>s.id===row.id?valid.stays[0]:s):[...stays,valid.stays[0]],editing.revision);
 };
 const row=editing?.row;
 const seedForNew=editing&&row===null?seed:undefined;
 const defaultCurrency=row?.estimate?.currency??(LOCAL_CURRENCIES.includes(currency)?currency:'AUD');
 return <section className="ww-stay-editor" aria-label="Manage accommodation">
  <h3>Accommodation</h3>
  <p className="ww-small">Optional. Structured stays are saved on this device only and are not in account sync or trip export. Keep a separate accommodation backup.</p>
  {stays.length===0&&!editing&&<p className="ww-small">No accommodation added.</p>}
  {stays.length>0&&!editing&&<ul>{stays.map(s=>{
   const {nights,totalMinor:total}=stayCostEstimate(s);
   const estimate=s.estimate;
   const format=(v:number)=>new Intl.NumberFormat(undefined,{style:'currency',currency:estimate!.currency,currencyDisplay:'code'}).format(v/10**currencyDecimals(estimate!.currency));
   return <li key={s.id}><details><summary>{s.name}{s.checkIn&&s.checkOut?` · ${s.checkIn} to ${s.checkOut}`:' · Dates incomplete'}</summary>
    {s.address&&<p>{s.address}</p>}{(s.checkInTime||s.checkOutTime)&&<p className="ww-small">{s.checkInTime&&`Check-in ${s.checkInTime} `}{s.checkOutTime&&`Checkout ${s.checkOutTime}`}</p>}
    <p className="ww-small">{s.point?'Map location confirmed':'No confirmed map location'}</p>
    {estimate&&<p className="ww-small">Estimate only: {format(estimate.amountMinor)}{estimate.basis==='night'?` per night${total!=null?` · ${nights} nights · ${format(total)} total`:''}`:''}. Record actual payments separately in Spending under Accommodation.</p>}
    {s.notes&&<p>{s.notes}</p>}
    {onSave&&<div className="ww-trip-actions"><button className="ww-secondary" type="button" onClick={()=>{setEditing({row:s,revision});setPending(null);setStatus('');}}>Edit stay</button><button className="ww-secondary" type="button" onClick={()=>{setPending({rows:stays.filter(x=>x.id!==s.id),revision,kind:'remove'});setStatus('Remove this stay? Any actual expenses are kept.');}}>Remove stay</button></div>}
   </details></li>;
  })}</ul>}
  {onSave&&!editing&&!pending&&<button className="ww-secondary" type="button" onClick={()=>{setEditing({row:null,revision});setStatus('');}}>Add accommodation</button>}
  {onSave&&editing&&<form className="ww-trip-form" aria-label={row?'Edit accommodation':'Add accommodation'} onSubmit={submit}>
   <div className="ww-trip-settings-fields">
    <label>Hotel name<input name="name" required maxLength={160} defaultValue={row?.name??seedForNew?.name??''} onInput={e=>reconfirm(e.currentTarget)}/></label>
    <label>Address (optional)<input name="address" maxLength={320} defaultValue={row?.address??seedForNew?.address??''} onInput={e=>reconfirm(e.currentTarget)}/></label>
    <label>Check-in date<input type="date" name="checkIn" defaultValue={row?row.checkIn??'':first}/></label>
    <label>Checkout date<input type="date" name="checkOut" defaultValue={row?row.checkOut??'':last>first?last:''}/></label>
   </div>
   <details open={Boolean(seedForNew?.latitude!==undefined&&seedForNew?.longitude!==undefined)}><summary>Times, map, estimate and notes</summary><div className="ww-trip-settings-fields">
    <label>Check-in time<input type="time" name="checkInTime" defaultValue={row?.checkInTime??''}/></label>
    <label>Checkout time<input type="time" name="checkOutTime" defaultValue={row?.checkOutTime??''}/></label>
    <label>Latitude<input inputMode="decimal" name="lat" defaultValue={row?.point?.latitude??seedForNew?.latitude??''} onInput={e=>reconfirm(e.currentTarget)}/></label>
    <label>Longitude<input inputMode="decimal" name="lng" defaultValue={row?.point?.longitude??seedForNew?.longitude??''} onInput={e=>reconfirm(e.currentTarget)}/></label>
    <div><input type="checkbox" name="confirmed" id={confirmed} defaultChecked={!!row?.point} style={{width:'auto'}}/> <label style={{display:'inline'}} htmlFor={confirmed}>I confirm these coordinates identify this accommodation</label></div>
    <label>Estimated amount<input inputMode="decimal" name="amount" defaultValue={row?.estimate?row.estimate.amountMinor/10**currencyDecimals(row.estimate.currency):''}/></label>
    <label>Currency<select name="currency" defaultValue={defaultCurrency}>{LOCAL_CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Price basis<select name="basis" defaultValue={row?.estimate?.basis??'total'}><option value="total">Whole stay</option><option value="night">Per night</option></select></label>
    <label>Notes (no booking reference or payment details)<textarea name="notes" maxLength={1200} rows={3} defaultValue={row?.notes??''}/></label>
   </div></details>
   <div className="ww-trip-actions"><button className="ww-primary" type="submit">Save accommodation</button><button className="ww-secondary" type="button" onClick={()=>{setEditing(null);setPending(null);setStatus('');}}>Cancel edit</button></div>
  </form>}
  {!editing&&onSave&&onExport&&<details><summary>Accommodation backup</summary><div className="ww-trip-actions"><button className="ww-secondary" type="button" onClick={onExport}>Download accommodation backup</button></div>
   <label>Paste accommodation backup<textarea value={backup} onChange={e=>{setBackup(e.target.value);setPending(null);}} rows={3} maxLength={160000}/></label>
   <button className="ww-secondary" type="button" disabled={!backup.trim()} onClick={()=>{const parsed=reviewTripStaysImport(backup,tripId);if(!parsed.ok){setPending(null);setStatus('This is not a valid accommodation backup for this trip.');return;}setPending({rows:parsed.stays,revision,kind:'import'});setStatus(`Replace the ${stays.length} stays on this device with ${parsed.stays.length} stays from this backup? Other trip details are not changed.`);}}>Review backup</button>
  </details>}
  {status&&<p className="ww-small" role="status">{status}</p>}
  {pending&&<div className="ww-trip-actions"><button className="ww-secondary" type="button" onClick={()=>save(pending.rows,pending.revision,pending.kind==='overlap'||pending.kind==='remove')}>{pending.kind==='import'?'Confirm replace':pending.kind==='remove'?'Confirm removal':'Keep overlapping stays'}</button><button className="ww-secondary" type="button" onClick={()=>{setPending(null);setStatus('');}}>Cancel</button></div>}
 </section>;
}
