import ServiceNotice from './ServiceNotice';
import React,{useEffect,useState} from 'react';
import {doc,getDocFromServer,getFirestore,runTransaction,serverTimestamp} from 'firebase/firestore';
import app,{auth} from '../../firebase';
import {copyMissingBackupTrips,encodeDeviceBackup,parseDeviceBackup,readDeviceBackup,restoreDeviceBackup} from '../../utils/deviceBackup.mjs';
type BackupRecord={schema:1; revision:number; payload:string; updatedAt:{toDate:()=>Date}};
type Mode='upload'|'restore'|'copy-trips'|'delete'|'import';
type Props={uid:string; disabled:boolean};
const refFor=(uid:string)=>doc(getFirestore(app!),'wanderDeviceBackup',uid);
function readRecord(d:unknown):BackupRecord|null{
 if(d===undefined)return null;
 const v=d as Partial<BackupRecord>|null;
 if(v?.schema!==1||!Number.isSafeInteger(v.revision)||typeof v.payload!=='string'||typeof v.updatedAt?.toDate!=='function')throw Error('Cloud backup could not be read.');
 return v as BackupRecord;
}
function version(d:BackupRecord|null){return d?JSON.stringify([d.revision,d.updatedAt.toDate().valueOf(),d.payload]):'';}
export default function DeviceBackup({uid,disabled}:Props){
 const [cloud,setCloud]=useState<BackupRecord|null|undefined>(undefined),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[mode,setMode]=useState<Mode|null>(null);
 const [exported,setExported]=useState(''),[file,setFile]=useState<File|null>(null);
 const [loadFailed,setLoadFailed]=useState(false),[attempt,setAttempt]=useState(0);
 const current=()=>auth?.currentUser?.uid===uid&&auth.currentUser.emailVerified;
 const load=async()=>readRecord((await getDocFromServer(refFor(uid))).data());
 useEffect(()=>{
  let active=true;
  load().then(record=>{if(active){setCloud(record);setLoadFailed(false);}}).catch(()=>{if(active)setLoadFailed(true);});
  return()=>{active=false;};
 // Remounted when the verified account changes.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[uid,attempt]);
 function exportLocal(){
  try{
   const raw=encodeDeviceBackup(readDeviceBackup(localStorage));
   const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
   const link=document.createElement('a');
   link.href=url;link.download='wanderwhiz-device-copy.json';link.click();
   window.setTimeout(()=>URL.revokeObjectURL(url),1000);
   setExported(raw);setNotice('Device copy downloaded. It includes private travel data, so keep it somewhere safe.');
  }catch(e){setNotice(e instanceof Error?e.message:'Could not download your device copy.');}
 }
 async function apply(){
  if(!mode||busy||!current()||(mode!=='import'&&cloud===undefined))return;
  setBusy(true);setNotice('');
  try{
   let payload:string|undefined;
   if(mode==='upload')payload=encodeDeviceBackup(readDeviceBackup(localStorage));
   if(mode==='restore'||mode==='import'||mode==='copy-trips'){
    let source:string;
    if(mode==='import'){
     if(!file||file.size>700000){setNotice('Choose a valid WanderWhiz device copy under 700 KB.');return;}
     source=await file.text();
    }else{
     const latest=await load();
     if(!latest||version(latest)!==version(cloud??null)){setCloud(latest);setNotice('The cloud copy changed. Review it before trying again.');return;}
     source=latest.payload;
    }
    if(!current())return;
    if(mode==='copy-trips'){
     const copied=copyMissingBackupTrips(localStorage,source);
     setNotice(copied?copied+' missing trip'+(copied===1?'':'s')+' copied to this device. Existing trips were not changed.':'No missing trips to copy. Existing trips were not changed.');
     return;
    }
    const safe=parseDeviceBackup(source);
    const conflicts=Object.entries(safe.entries).some(([key,value])=>{const local=localStorage.getItem(key);return local!==null&&local!==value;});
    if(conflicts&&exported!==encodeDeviceBackup(readDeviceBackup(localStorage))){
     setNotice('Download a fresh copy of this device before replacing data that differs here. Nothing was changed.');
     return;
    }
    restoreDeviceBackup(localStorage,safe);
    // Existing TripContext and preferences are initialized only when the app loads.
    window.location.reload();
    return;
   }
   await runTransaction(getFirestore(app!),async tx=>{
    const ref=refFor(uid),latest=readRecord((await tx.get(ref)).data());
    if(!current()||version(latest)!==version(cloud??null))throw Error('The cloud copy changed. Review it before trying again.');
    if(mode==='delete')tx.delete(ref);
    else if(payload!==undefined)tx.set(ref,{schema:1,revision:(latest?.revision??0)+1,payload,updatedAt:serverTimestamp()});
   });
   try{setCloud(await load());}catch{setCloud(undefined);}
   setNotice(mode==='delete'?'Cloud backup deleted. Your data on this device was not deleted.':'Cloud backup saved. Your local copy stays on this device.');
  }catch(e){
   const message=e instanceof Error?e.message:'';
   if(message.startsWith('The cloud copy changed'))try{setCloud(await load());}catch{setCloud(undefined);}
   setNotice(/^(?:The cloud copy changed|This backup is too large|A saved record|Could not restore|Restoring on this device|Not enough room)/.test(message)?message:'Could not finish the cloud backup action. Your local data has not been cleared.');
  }finally{setMode(null);setFile(null);setBusy(false);}
 }
 const off=disabled||busy;
 return <section aria-label="WanderWhiz cloud backup" className="ww-trip-panel">
  <h3>Back up or bring over trips</h3>
  <p className="ww-small">On the device with your old trips, choose Back up this device. On your other device, sign into the same account and choose Copy missing trips. Signing in alone does not move or update any trip.</p>
  <p className="ww-small">Save this device’s trips, favorites, expenses, budgets and trip progress to your private account. Pip chats, live location and sign-in details are not part of the backup. Nothing is uploaded until you confirm. This saves a copy, not automatic sync.</p>
  {loadFailed&&<ServiceNotice kind="unavailable" compact title="Cloud backup is not available." message="Your data is still on this device." onRetry={()=>{setLoadFailed(false);setAttempt(n=>n+1);}}/>}
  {cloud&&<p className="ww-small">Last cloud backup: {cloud.updatedAt.toDate().toLocaleString()}</p>}
  <button type="button" className="ww-secondary" disabled={off||!!mode||cloud===undefined} onClick={()=>setMode('upload')}>{cloud?'Update cloud backup':'Back up this device'}</button>{' '}
  {cloud&&<><button type="button" className="ww-link-button" disabled={off||!!mode} onClick={()=>setMode('copy-trips')}>Copy missing trips</button>{' '}<button type="button" className="ww-secondary" disabled={off||!!mode} onClick={()=>setMode('restore')}>Restore cloud backup</button>{' '}
  <button type="button" className="ww-secondary" disabled={off||!!mode} onClick={()=>setMode('delete')}>Delete cloud backup</button></>}
  {' '}<button type="button" className="ww-secondary" disabled={off||!!mode} onClick={exportLocal}>Download device copy</button>{' '}
  <button type="button" className="ww-secondary" disabled={off||!!mode} onClick={()=>setMode('import')}>Import a device copy</button>
  {mode&&<div role="group" aria-label="Confirm device backup action">
   <p>{mode==='upload'?(cloud?'Replace the existing cloud backup with this device’s data? It will not remove anything from this device.':'Save this device’s WanderWhiz data to your signed-in account?'):mode==='copy-trips'?'Copy only trips that are missing on this device? Your existing trips, favorites and spending won’t change.':mode==='restore'?'Restore the cloud copy on this device? Matching records will be replaced. Other local records remain. Download a device copy first if you have local changes.':mode==='import'?'Import a WanderWhiz device copy? Matching records will be replaced. Other local records remain.':'Delete this cloud backup? Copies on your devices will remain.'}</p>
   {mode==='upload'&&<p className="ww-small">Your copy isn’t public. <a href="/privacy" target="_blank" rel="noreferrer">Data Privacy Notice (opens in a new tab)</a></p>}
   {mode==='import'&&<label>Choose a WanderWhiz device copy <input type="file" accept="application/json,.json" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>}
   {(mode==='restore'||mode==='import')&&<button type="button" className="ww-secondary" disabled={off} onClick={exportLocal}>Download device copy</button>}{' '}
   <button type="button" className="ww-link-button" disabled={off||(mode==='import'&&!file)} onClick={apply}>Confirm {mode==='upload'?'backup':mode==='copy-trips'?'trip copy':mode}</button>{' '}
   <button type="button" className="ww-secondary" disabled={off} onClick={()=>setMode(null)}>Cancel</button>
  </div>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
