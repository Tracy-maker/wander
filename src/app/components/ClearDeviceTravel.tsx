import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {withWorkspaceLock} from '../../utils/workspaceSyncPolicy';
import {clearDeviceTravel} from '../../utils/clearDeviceTravel';
import {clearPipDraftMemory} from '../../utils/pipDraftReview';
import {itinerariesChanged} from '../../utils/pipItinerary.mjs';

export default function ClearDeviceTravel(){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[done,setDone]=useState(false);
 const title=useRef<HTMLHeadingElement>(null),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(open)title.current?.focus();},[open]);
 const close=()=>{setOpen(false);setError('');trigger.current?.focus();};
 async function clear(){
  if(busy)return;
  setBusy(true);setError('');
  try{
   if(process.env.REACT_APP_TRIP_SYNC_ENABLED==='true'||process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'){
    const {auth}=await import('../../firebase');
    if(auth){
     await auth.authStateReady();
     if(auth.currentUser){setError('Sign out of My Trip first. Then return here to clear this browser.');return;}
    }
   }
   await withWorkspaceLock(async()=>{
    if(process.env.REACT_APP_TRIP_SYNC_ENABLED==='true'||process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'){const {auth}=await import('../../firebase');if(auth?.currentUser)throw Error('Sign out before clearing.');}
    clearDeviceTravel(window.localStorage,window.sessionStorage);
   });
   clearPipDraftMemory();
   window.dispatchEvent(new Event('wander-workspace-applied'));
   window.dispatchEvent(new Event(itinerariesChanged));
   close();setDone(true);
  }catch{setError('Could not finish clearing this browser. Check your browser storage settings before trying again.');}
  finally{setBusy(false);}
 }
 return <div className="ww-device-clear">
  <button ref={trigger} type="button" className="ww-secondary" aria-expanded={open} aria-controls="ww-device-clear-confirm" onClick={()=>{setDone(false);setOpen(true);}}>Clear travel data on this device</button>
  {open&&<div id="ww-device-clear-confirm" className="ww-device-clear-confirm" role="group" aria-labelledby="ww-device-clear-title">
   <h3 id="ww-device-clear-title" ref={title} tabIndex={-1}>Clear saved travel data from this browser?</h3>
   <p>This removes all local trips, trip drafts, favorites, spending, budgets, accommodation (including guest and account copies in this browser) and notes. Data not backed up cannot be recovered. Cloud copies, other devices and downloaded files are not deleted.</p>
   <p>Close other WanderWhiz tabs first. Download a device copy above while signed in to each relevant account, and a guest copy after signing out if needed. These include accommodation.{(process.env.REACT_APP_TRIP_SYNC_ENABLED==='true'||process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true')&&<> If you’re signed in, <Link to="/trip#trip-sync">open My Trip</Link> to sign out.</>}</p>
   {error&&<p role="alert">{error}</p>}
   <div className="ww-device-clear-actions"><button type="button" className="ww-secondary" disabled={busy} onClick={close}>Cancel</button><button type="button" className="ww-device-clear-danger" disabled={busy} onClick={clear}>{busy?'Checking…':'Clear this browser'}</button></div>
  </div>}
  {done&&<p role="status">Travel data cleared from this browser. Cloud copies were not changed.</p>}
 </div>;
}
