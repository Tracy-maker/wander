import {useCallback,useEffect,useId,useRef,useState} from 'react';
import {LOCAL_CURRENCIES} from '../../utils/tripCurrency.mjs';
import {deviceBudgetCurrency,originBudgetCurrency,supportedBudgetCurrency} from '../../utils/budgetCurrencyChoice';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import {coordinate} from '../../utils/mapData.mjs';

/** A budget denominates the traveler's planned amount, not their destination
 * or receipt currency. Device location is only used on an explicit request. */
export default function BudgetCurrencyChoice({value,departure,onChoose}:{value:string;departure:string;onChoose:(code:string)=>void}){
 const id=useId(),origin=originBudgetCurrency(departure);
 const activeRequest=useRef<AbortController|null>(null),latestChoose=useRef(onChoose);
 latestChoose.current=onChoose;
 const [status,setStatus]=useState(''),[locating,setLocating]=useState(false);
 const cancel=useCallback(()=>{const current=activeRequest.current;activeRequest.current=null;current?.abort();},[]);
 useEffect(()=>cancel,[cancel]);
 function choose(code:string){
  cancel();setLocating(false);setStatus('');if(supportedBudgetCurrency(code))onChoose(code);
 }
 function locate(){
  cancel();
  const controller=new AbortController(),signal=controller.signal;
  activeRequest.current=controller;setLocating(true);setStatus('Finding your current-location currency…');
  const active=()=>activeRequest.current===controller&&!signal.aborted;
  const finish=(code?:string)=>{
   if(!active())return;
   cancel();setLocating(false);
   if(code){latestChoose.current(code);setStatus('Current-location currency: '+code+'. You can change it.');}
   else setStatus('Current-location currency could not be confirmed. Choose a currency manually.');
  };
  let timeout=window.setTimeout(()=>finish(),14_000);
  signal.addEventListener('abort',()=>window.clearTimeout(timeout),{once:true});
  let requested=false;
  requestDeviceLocation(navigator.geolocation,{enableHighAccuracy:false,maximumAge:60_000,timeout:6500},async position=>{
   if(requested||!active())return;
   requested=true;
   const point=coordinate(position.coords.latitude,position.coords.longitude);
   if(!point)return finish();
   window.clearTimeout(timeout);
   timeout=window.setTimeout(()=>finish(),8500);
   const query=new URLSearchParams({lat:point.lat.toFixed(3),lng:point.lng.toFixed(3)});
   try{
    const response=await fetch('/api/trip-location?'+query,{signal});
    if(!response.ok)return finish();
    const code=deviceBudgetCurrency(await response.json());
    finish(code);
   }catch{finish();}
  },()=>finish(),active);
 }
 return <div className="ww-trip-form">
  <label htmlFor={id}>Budget currency<select id={id} aria-label="Budget currency" value={value} required onChange={event=>choose(event.target.value)}>
   <option value="" disabled>Choose currency</option>
   {LOCAL_CURRENCIES.map(code=><option key={code} value={code}>{code}</option>)}
  </select></label>
  {origin?<p className="ww-small">Suggested from your departure country: {origin}. You can choose any supported currency.</p>:<p className="ww-small">Departure currency not confirmed. Choose a currency manually.</p>}
  <div className="ww-trip-actions">
   {origin&&<button type="button" className="ww-secondary" onClick={()=>choose(origin)}>Use departure currency ({origin})</button>}
   <button type="button" className="ww-secondary" disabled={locating} onClick={locate}>Use my current-location currency</button>
  </div>
  {status&&<p className="ww-small" role="status">{status}</p>}
 </div>;
}
