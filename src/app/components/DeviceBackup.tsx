import ServiceNotice from './ServiceNotice';
import React,{useEffect,useRef,useState} from 'react';
import {doc,getDocFromServer,getFirestore,runTransaction,serverTimestamp} from 'firebase/firestore';
import app,{auth} from '../../firebase';
import {applyBackupTripUpdates,reviewBackupTripUpdates,copyMissingBackupTrips,encodeDeviceBackup,parseDeviceBackup,readDeviceBackup,restoreDeviceBackup,reviewDeviceReplacement} from '../../utils/deviceBackup.mjs';
import {downloadDeviceBackup} from './downloadDeviceBackup';
type BackupRecord={schema:1; revision:number; payload:string; updatedAt:{toDate:()=>Date}};
type Mode='upload'|'restore'|'copy-trips'|'update-trips'|'delete'|'import';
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
 const [exported,setExported]=useState(''),[file,setFile]=useState<File|null>(null),[fileReview,setFileReview]=useState<{file:File;raw?:string}|null>(null);
 const [loadFailed,setLoadFailed]=useState(false),[attempt,setAttempt]=useState(0),[refreshing,setRefreshing]=useState(false);
 const [tripReview,setTripReview]=useState<null|ReturnType<typeof reviewBackupTripUpdates>>(null);
 const confirmTitle=useRef<HTMLHeadingElement>(null),returnTo=useRef<HTMLElement|null>(null);
 useEffect(()=>{
  if(mode)confirmTitle.current?.focus();
  else if(returnTo.current){returnTo.current.focus({preventScroll:true});returnTo.current=null;}
 },[mode]);
 useEffect(()=>{
  let active=true;
  if(!file)return;
  if(file.size>700000)setFileReview({file});
  else file.text().then(raw=>{if(active)setFileReview({file,raw});}).catch(()=>{if(active)setFileReview({file});});
  return()=>{active=false;};
 },[file]);
 function choose(next:Mode){
  returnTo.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  setNotice('');setMode(next);
 }
 const current=()=>auth?.currentUser?.uid===uid&&auth.currentUser.emailVerified;
 const load=async()=>readRecord((await getDocFromServer(refFor(uid))).data());
 useEffect(()=>{
  let active=true;
  load().then(record=>{if(active){setCloud(record);setLoadFailed(false);}}).catch(()=>{if(active)setLoadFailed(true);})
   .finally(()=>{if(active)setRefreshing(false);});
  return()=>{active=false;};
 // Remounted when the verified account changes.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[uid,attempt]);
 function refreshBackup(){
  if(refreshing||busy||mode||disabled)return;
  setRefreshing(true);setLoadFailed(false);setNotice('');setAttempt(n=>n+1);
 }
 async function openLatest(next:'copy-trips'|'update-trips'|'restore'){
  if(off||mode||!current())return;
  setRefreshing(true);setNotice('');
  try{
   const latest=await load();
   if(!current())return;
   setCloud(latest);setLoadFailed(false);
   if(latest){
    if(next==='update-trips')try{setTripReview(reviewBackupTripUpdates(localStorage,latest.payload));}catch{setTripReview(null);}
    choose(next);
   }
   else setNotice('No cloud backup yet. Back up the device with your latest trips first.');
  }catch{
   if(current())setLoadFailed(true);
  }finally{setRefreshing(false);}
 }
 function exportLocal(){
  try{
   setExported(downloadDeviceBackup());setNotice('Device copy downloaded. It includes private travel data, so keep it somewhere safe.');
  }catch(e){setNotice(e instanceof Error?e.message:'Could not download your device copy.');}
 }
 async function apply(){
  if(!mode||busy||!current()||(mode!=='import'&&cloud===undefined))return;
  setBusy(true);setNotice('');
  try{
   let payload:string|undefined;
   if(mode==='upload')payload=encodeDeviceBackup(readDeviceBackup(localStorage));
   if(mode==='restore'||mode==='import'||mode==='copy-trips'||mode==='update-trips'){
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
    if(mode==='update-trips'){
     if(!tripReview){setNotice('Could not review trip updates. Nothing was changed.');return;}
     const updated=applyBackupTripUpdates(localStorage,source,tripReview.snapshot);
     setNotice(updated?updated+' trip '+(updated===1?'change applied':'changes applied')+'. Other data on this device was not changed.':'These trip plans are already up to date.');
     return;
    }
    if(!review||reviewDeviceReplacement(localStorage,source).snapshot!==review.snapshot){
     setNotice('A copy changed since this review. Open the comparison again before restoring. Nothing was changed.');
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
   try{setCloud(await load());}catch{setCloud(undefined);setLoadFailed(true);}
   setNotice(mode==='delete'?'Cloud backup deleted. Your data on this device was not deleted.':'Cloud backup saved. Your local copy stays on this device.');
  }catch(e){
   const message=e instanceof Error?e.message:'';
   if(message.startsWith('The cloud copy changed'))try{setCloud(await load());}catch{setCloud(undefined);setLoadFailed(true);}
   setNotice(/^(?:The cloud copy changed|This backup is too large|A saved record|Could not restore|Restoring on this device|Not enough room|A copy changed)/.test(message)?message:'Could not finish the cloud backup action. Your local data has not been cleared.');
  }finally{setMode(null);setFile(null);setBusy(false);}
 }
 const off=disabled||busy||refreshing;
 const cloudOff=off||loadFailed;
 const readingImport=mode==='import'&&!!file&&fileReview?.file!==file;
 const reviewSource=mode==='restore'?cloud?.payload:mode==='import'&&file&&fileReview?.file===file?fileReview.raw:undefined;
 let review:null|ReturnType<typeof reviewDeviceReplacement>=null;
 let reviewFailed=mode==='import'&&!!file&&fileReview?.file===file&&!fileReview.raw;
 if(reviewSource)try{review=reviewDeviceReplacement(localStorage,reviewSource);}catch{reviewFailed=true;}

 return <section aria-label="WanderWhiz cloud backup" className="ww-device-backup">
  <div className="ww-device-backup-heading">
   <div><h3>Move trips with a backup</h3><p>Back up on one device, then bring your trips to another. Changes don’t sync automatically.</p></div>
   {cloud!==undefined&&<p className="ww-device-backup-stamp">{cloud?'Last backed up: '+cloud.updatedAt.toDate().toLocaleString():'No cloud backup yet'}</p>}
  </div>
  {loadFailed&&<ServiceNotice kind="unavailable" compact title="Cloud backup is not available." message="Your data is still on this device." onRetry={refreshBackup}/>}
  {!loadFailed&&(cloud===undefined||refreshing)&&<p className="ww-small" role="status">Checking your cloud backup…</p>}
  <div className="ww-backup-steps">
   <div className="ww-backup-step">
    <h4><span aria-hidden="true">1</span> On the device with your trips</h4>
    <p>Save a private copy of your trips, favorites, spending and progress to your account.</p>
    <button type="button" className="ww-link-button" disabled={cloudOff||!!mode||cloud===undefined} onClick={()=>choose('upload')}>Back up this device</button>
   </div>
   <div className="ww-backup-step">
    <h4><span aria-hidden="true">2</span> On your other device</h4>
    <p>Sign in to the same account. See which trips will be added or updated before you confirm.</p>
    <button type="button" className="ww-link-button" disabled={off||!!mode} onClick={()=>openLatest('update-trips')}>Review trip updates</button>
   </div>
  </div>
  <details className="ww-backup-tools">
   <summary>More backup options</summary>
   <div className="ww-backup-tool-grid">
    {cloud&&<div>
     <h4>Cloud backup</h4>
     <p>Restore the whole backup if you also need favorites, spending or progress. This can replace this device’s saved lists.</p>
     <div className="ww-backup-actions">
      <button type="button" className="ww-secondary" disabled={cloudOff||!!mode} onClick={()=>openLatest('restore')}>Restore cloud backup</button>
      <button type="button" className="ww-secondary" disabled={off||!!mode} onClick={()=>openLatest('copy-trips')}>Copy missing trips only</button>
      <button type="button" className="ww-secondary ww-backup-danger" disabled={cloudOff||!!mode} onClick={()=>choose('delete')}>Delete cloud backup</button>
     </div>
    </div>}
    <div>
     <h4>Backup files</h4>
     <p>Download a private file to keep, or import a copy you’ve saved. Imports can replace entire saved lists for the data the file includes.</p>
     <div className="ww-backup-actions">
      <button type="button" className="ww-secondary" disabled={off||!!mode} onClick={exportLocal}>Download device copy</button>
      <button type="button" className="ww-secondary" disabled={off||!!mode} onClick={()=>choose('import')}>Import a device copy</button>
     </div>
    </div>
   </div>
   <p className="ww-small">Backups don’t include Pip chats, live location or sign-in details.</p>
  </details>
  {mode&&<div className="ww-backup-confirm" role="group" aria-label="Confirm device backup action">
   <h4 ref={confirmTitle} tabIndex={-1}>{mode==='upload'?'Back up this device':mode==='copy-trips'?'Copy missing trips':mode==='update-trips'?'Review trip updates':mode==='restore'?'Restore cloud backup':mode==='import'?'Import a device copy':'Delete cloud backup'}</h4>
   <p>{mode==='upload'?(cloud?'Replace the existing cloud backup with this device’s data? It will not remove anything from this device.':'Save this device’s WanderWhiz data to your signed-in account?'):mode==='update-trips'?'Matching trip plans will be replaced by the backup version, including any local edits to those plans. Other trips, favorites, spending and progress stay as they are.':mode==='copy-trips'?'Copy only trips that are missing on this device? Your existing trips, favorites and spending won’t change.':mode==='restore'?'Restore the cloud copy on this device? For the data in this backup, entire lists can be replaced. This can remove local-only trips, favorites or expenses from those lists. Download a device copy first, or choose Copy missing trips to keep your local plans.':mode==='import'?'Import a WanderWhiz device copy? This can replace entire saved lists of the data in the file. Local-only items in those lists can be removed.':'Delete this cloud backup? Copies on your devices will remain.'}</p>
   {mode==='upload'&&<p className="ww-small">Your copy isn’t public. <a href="/privacy" target="_blank" rel="noreferrer">Data Privacy Notice (opens in a new tab)</a></p>}
   {mode==='import'&&<label>Choose a WanderWhiz device copy <input type="file" accept="application/json,.json" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>}
   {mode==='update-trips'&&<div className="ww-small" aria-label="Trip changes on this device">
    {reviewFailed||!tripReview?<p role="alert">Could not compare these trips safely. Nothing has been changed.</p>:tripReview.changes.length?<><p>{tripReview.added} to add, {tripReview.changed} to update.</p><ul>{tripReview.changes.map(change=><li key={change.id}>{'difference' in change&&change.difference?<details><summary>Replace from backup: {change.label} ({change.difference.currentCount} stops here → {change.difference.backupCount} in backup)</summary>
      <p><strong>On this device:</strong> {change.difference.currentDetails}</p>
      {change.difference.before.length>0&&<ul>{change.difference.before.map((stop,i)=><li key={i}>{stop}</li>)}</ul>}
      <p><strong>In the backup:</strong> {change.difference.backupDetails}</p>
      {change.difference.after.length>0&&<ul>{change.difference.after.map((stop,i)=><li key={i}>{stop}</li>)}</ul>}
      {!change.difference.currentDetails&&!change.difference.before.length&&!change.difference.after.length&&<p>Other plan details differ.</p>}
     </details>:<>Add: {change.label}</>}</li>)}</ul>{!tripReview.fits&&<p role="alert">There is not enough room for the new trips. Nothing has been changed.</p>}</>:<p>There are no trip changes to apply.</p>}
   </div>}
   {(mode==='restore'||mode==='import')&&<div className="ww-small" aria-label="Changes on this device">
    <h5>Before and after</h5>
    {reviewFailed?<p role="alert">Could not compare these copies safely. Nothing has been changed.</p>:review?<>{review.rows.length||review.otherEntries?<ul>{review.rows.map(row=><li key={row.label}><details><summary>{row.label}: {row.added} to add, {row.changed} to replace, {row.notInBackup} only on this device and would be removed</summary><ul>{row.changes.map(item=><li key={item.action+':'+item.id}>{item.action}: {item.label}</li>)}</ul></details></li>)}
    {review.otherEntries>0&&<li><details><summary>{review.otherEntries} settings or progress records would change</summary><ul>{review.otherChanges.map((label,i)=><li key={i}>{label}</li>)}</ul></details></li>}</ul>:<p>No differences found in the records included in this copy.</p>}</>:<p>{mode==='import'&&!readingImport?'Choose a file to see the differences.':'Loading the comparison…'}</p>}
   </div>}
   <div className="ww-backup-actions">
    {(mode==='restore'||mode==='import')&&<button type="button" className="ww-secondary" disabled={off} onClick={exportLocal}>Download device copy</button>}
    <button type="button" className={mode==='delete'?'ww-secondary ww-backup-danger':'ww-link-button'} disabled={off||(mode==='update-trips'&&(!tripReview?.changes.length||!tripReview.fits))||((mode==='import'||mode==='restore')&&(!review||reviewFailed))} onClick={apply}>{mode==='update-trips'?'Apply trip updates':mode==='upload'?'Confirm backup':mode==='copy-trips'?'Confirm trip copy':'Confirm '+mode}</button>
    <button type="button" className="ww-secondary" disabled={off} onClick={()=>{setFile(null);setMode(null);}}>Cancel</button>
   </div>
  </div>}
  {notice&&<p className="ww-backup-notice" role="status">{notice}</p>}
 </section>;
}
