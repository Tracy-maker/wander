import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import ServiceNotice from './ServiceNotice';
import {useEffect,useMemo,useRef,useState} from 'react';
import {forgetBackgroundPreference,withWorkspaceLock,workspaceManualRestore} from '../../utils/workspaceSyncPolicy';
import {doc,getDocFromServer,getFirestore,runTransaction,serverTimestamp} from 'firebase/firestore';
import app,{auth} from '../../firebase';
import {appendMissingTripsToBackup,applyBackupTripUpdates,reviewBackupTripUpdates,copyMissingBackupTrips,encodeDeviceBackup,parseDeviceBackup,readDeviceBackup,restoreDeviceBackup,reviewDeviceReplacement} from '../../utils/deviceBackup.mjs';
import {Link} from 'react-router-dom';
import {downloadDeviceBackup} from './downloadDeviceBackup';
import {parseTripStaysKey,tripStaysChanged} from '../../utils/stayStorage';
import {accommodationWorkspaceEnabled} from '../../utils/travelWorkspaceFirebase';
type BackupRecord={schema:1|2; revision:number; payload:string; updatedAt:{toDate:()=>Date}};
const noCloudCopy='No trips were found in this account. On the device that has your trips, open this same WanderWhiz address and confirm sync.';
type Mode='sync-trips'|'upload'|'restore'|'copy-trips'|'update-trips'|'delete'|'import';
type Props={uid:string; disabled:boolean; plans:ReadonlyArray<unknown>};
const trips=(count:number)=>count+(count===1?' trip':' trips');
const refFor=(uid:string)=>doc(getFirestore(app!),'wanderDeviceBackup',uid);
function readRecord(d:unknown):BackupRecord|null{
 if(d===undefined)return null;
 const v=d as Partial<BackupRecord>|null;
 if(v?.schema!==1&&v?.schema!==2||!Number.isSafeInteger(v.revision)||typeof v.payload!=='string'||typeof v.updatedAt?.toDate!=='function')throw Error('Cloud backup could not be read.');
 return v as BackupRecord;
}
function version(d:BackupRecord|null){return d?JSON.stringify([d.revision,d.updatedAt.toDate().valueOf(),d.payload]):'';}
export default function DeviceBackup({uid,disabled,plans}:Props){
 const localStorage=workspaceLocalStorage();
 const [cloud,setCloud]=useState<BackupRecord|null|undefined>(undefined),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[mode,setMode]=useState<Mode|null>(null);
 const [exported,setExported]=useState(''),[file,setFile]=useState<File|null>(null),[fileReview,setFileReview]=useState<{file:File;raw?:string}|null>(null);
 const [loadFailed,setLoadFailed]=useState(false),[attempt,setAttempt]=useState(0),[refreshing,setRefreshing]=useState(false);
 const [stayVersion,setStayVersion]=useState(0);
 useEffect(()=>{const refresh=()=>setStayVersion(v=>v+1);window.addEventListener(tripStaysChanged,refresh);window.addEventListener('storage',refresh);return()=>{window.removeEventListener(tripStaysChanged,refresh);window.removeEventListener('storage',refresh);};},[]);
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
 // A phone left on this screen should see a newly sent trip when the user
 // comes back. Read on return only, without changing plans or polling Firebase.
 const lastRefresh=useRef(Date.now());
 useEffect(()=>{
  const onReturn=()=>{
   if(document.visibilityState==='hidden'||disabled||busy||mode||refreshing||cloud===undefined||
    Date.now()-lastRefresh.current<10_000)return;
   lastRefresh.current=Date.now();
   setRefreshing(true);setLoadFailed(false);setAttempt(n=>n+1);
  };
  window.addEventListener('focus',onReturn);
  document.addEventListener('visibilitychange',onReturn);
  return()=>{window.removeEventListener('focus',onReturn);document.removeEventListener('visibilitychange',onReturn);};
 },[disabled,busy,mode,refreshing,cloud]);
 function refreshBackup(){
  if(refreshing||busy||mode||disabled)return;
  lastRefresh.current=Date.now();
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
    if(next==='update-trips'){
     const comparison=reviewBackupTripUpdates(localStorage,latest.payload,uid);
     if(!comparison.changed){
      const copied=copyMissingBackupTrips(localStorage,latest.payload,uid);
      setNotice(copied?copied+' '+(copied===1?'trip added':'trips added')+' to this device. Existing trips were not changed.':comparison.incomingCount?'Your trips are already up to date.':'The cloud copy contains no trips. Confirm sync on the device that shows your trips.');
      return;
     }
     setTripReview(comparison);
    }
    choose(next);
   }
   else setNotice(noCloudCopy);
  }catch(e){
   if(!current())return;
   const message=e instanceof Error?e.message:'';
   if(message.startsWith('Not enough room')||message.startsWith('You can keep up to 3 active trips'))setNotice(message);
   else if(message.startsWith('A saved record')||message.startsWith('Could not restore'))setNotice('Could not read these trips safely. Nothing was changed.');
   else setLoadFailed(true);
  }finally{setRefreshing(false);}
 }
 function exportLocal(){
  try{
   setExported(downloadDeviceBackup(uid));setNotice('Device copy downloaded. It includes private travel data, so keep it somewhere safe.');
  }catch(e){setNotice(e instanceof Error?e.message:'Could not download your device copy.');}
 }
 function send(){
  if(off||mode||!current()||cloud===undefined||loadFailed)return;
  if(cloud===null)void apply('upload');
  else choose('upload');
 }
 async function apply(action:Mode|null=mode){
  if(!action||busy||!current()||(action!=='import'&&cloud===undefined))return;
  setBusy(true);setNotice('');
  try{await withWorkspaceLock(async()=>{
   let payload:string|undefined;
   if(action==='upload')payload=encodeDeviceBackup(readDeviceBackup(localStorage,uid,accommodationWorkspaceEnabled));
   if(action==='sync-trips'){
    const additions=appendMissingTripsToBackup(localStorage,cloud?.payload??null,uid,accommodationWorkspaceEnabled);
    if(additions.payload===null){setNotice('There are no new trips to save. Nothing was changed.');return;}
    payload=additions.payload;
   }
   if(action==='restore'||action==='import'||action==='copy-trips'||action==='update-trips'){
    let source:string;
    if(action==='import'){
     if(!file||file.size>700000){setNotice('Choose a valid WanderWhiz device copy under 700 KB.');return;}
     source=await file.text();
    }else{
     const latest=await load();
     if(!latest||version(latest)!==version(cloud??null)){setCloud(latest);setNotice('The cloud copy changed. Review it before trying again.');return;}
     source=latest.payload;
    }
    if(!current())return;
    if(action==='copy-trips'){
     const copied=copyMissingBackupTrips(localStorage,source,uid);
     setNotice(copied?copied+' missing trip'+(copied===1?'':'s')+' copied to this device. Existing trips were not changed.':'No missing trips to copy. Existing trips were not changed.');
     return;
    }
    if(action==='update-trips'){
     if(!tripReview){setNotice('Could not review trip updates. Nothing was changed.');return;}
     const updated=applyBackupTripUpdates(localStorage,source,tripReview.snapshot,uid);
     setNotice(updated?updated+' trip '+(updated===1?'change applied':'changes applied')+'. Other data on this device was not changed.':'These trip plans are already up to date.');
     return;
    }
    if(!review||reviewDeviceReplacement(localStorage,source,uid).snapshot!==review.snapshot){
     setNotice('A copy changed since this review. Open the comparison again before restoring. Nothing was changed.');
     return;
    }
    const safe=parseDeviceBackup(source);
    const conflicts=review.requiresBackup;
    if(conflicts&&exported!==encodeDeviceBackup(readDeviceBackup(localStorage,uid))){
     setNotice('Download a fresh copy of this device before replacing data that differs here. Nothing was changed.');
     return;
    }
    // A deliberately restored older copy is not an ordinary device edit.
    // Keep it private until the owner reviews and opts in again.
    forgetBackgroundPreference(localStorage);
    window.dispatchEvent(new Event(workspaceManualRestore));
    restoreDeviceBackup(localStorage,safe,uid);
    // Existing TripContext and preferences are initialized only when the app loads.
    window.location.reload();
    return;
   }
   await runTransaction(getFirestore(app!),async tx=>{
    const ref=refFor(uid),latest=readRecord((await tx.get(ref)).data());
    if(!current()||version(latest)!==version(cloud??null))throw Error('The cloud copy changed. Review it before trying again.');
    if(action==='delete')tx.delete(ref);
    else if(payload!==undefined){
     // Legacy readers reject schema 2 and the newer rules forbid downgrading it.
     // Never overwrite an accommodation-bearing cloud backup from a disabled environment.
     if(latest?.schema===2&&!accommodationWorkspaceEnabled)throw Error('The cloud copy changed. Accommodation backup requires the compatible service.');
     const schema=latest?.schema===2||accommodationWorkspaceEnabled&&Object.keys(parseDeviceBackup(payload).entries).some(k=>parseTripStaysKey(k))?2:1;
     tx.set(ref,{schema,revision:(latest?.revision??0)+1,payload,updatedAt:serverTimestamp()});
    }
   });
   try{setCloud(await load());}catch{setCloud(undefined);setLoadFailed(true);}
   setNotice(action==='delete'?'Cloud backup deleted. Your data on this device was not deleted.':action==='upload'?'Device backup saved.':'Trips saved to your account. Open this same WanderWhiz address on your other device and sign in with the same email.');
  });}catch(e){
   const message=e instanceof Error?e.message:'';
   if(message.startsWith('The cloud copy changed'))try{setCloud(await load());}catch{setCloud(undefined);setLoadFailed(true);}
   setNotice(/^(?:Another tab|The cloud copy changed|This backup is too large|A saved record|Could not restore|Restoring on this device|Not enough room|You can keep up to 3 active trips|A copy changed)/.test(message)?message:'Could not finish the cloud backup action. Your local data has not been cleared.');
  }finally{setMode(null);setFile(null);setBusy(false);}
 }
 const off=disabled||busy||refreshing;
 const cloudOff=off||loadFailed;
 const readingImport=mode==='import'&&!!file&&fileReview?.file!==file;
 const reviewSource=mode==='restore'?cloud?.payload:mode==='import'&&file&&fileReview?.file===file?fileReview.raw:undefined;
 let review:null|ReturnType<typeof reviewDeviceReplacement>=null;
 let reviewFailed=mode==='import'&&!!file&&fileReview?.file===file&&!fileReview.raw;
 if(reviewSource)try{review=reviewDeviceReplacement(localStorage,reviewSource,uid);}catch{reviewFailed=true;}

 const summary=useMemo(()=>{
  if(!cloud)return null;
  try{return reviewBackupTripUpdates(localStorage,cloud.payload,uid);}
  catch{return null;}
 },[cloud,plans,uid,stayVersion]);
 const checking=!loadFailed&&(cloud===undefined||refreshing);
 const different=!!summary?.changed;
 const canReceive=!!summary?.added;
 const canSend=cloud===null?plans.length>0:!!summary?.localOnlyCount&&!different&&!canReceive;
 const count=cloud===null?plans.length:summary?.localOnlyCount??0;
 const noTrips=!loadFailed&&!checking&&!different&&!canReceive&&!canSend&&
  (cloud===null||(summary!==null&&!summary.incomingCount));
 const allHere=!!summary?.incomingCount&&!canReceive&&!different&&!canSend;
 return <section aria-label="WanderWhiz cloud backup" className="ww-device-backup">
  <div className="ww-device-backup-heading">
   <div><h3>Move trips between devices</h3><p>Use this same WanderWhiz address and the same email on both devices.</p>
    {!accommodationWorkspaceEnabled&&<p className="ww-small">Accommodation is included in your downloadable device copy. This environment’s older cloud backup does not include accommodation.</p>}</div>
   {cloud&&<p className="ww-device-backup-stamp">Account copy saved: {cloud.updatedAt.toDate().toLocaleString()}</p>}
  </div>
  {loadFailed&&<ServiceNotice kind="unavailable" compact title="Cloud backup is not available." message="Your data is still on this device." onRetry={refreshBackup}/>}
  {checking&&<p className="ww-small" role="status">Checking which trips are available…</p>}
  {!checking&&!loadFailed&&!mode&&!busy&&<div className="ww-backup-step" aria-label="Your next sync step">
   {different?<><h4>{trips(summary!.changed)} with different versions</h4><p>Review both versions. Nothing will be replaced unless you choose to replace it.</p>
    <button type="button" className="ww-link-button" disabled={off} onClick={()=>openLatest('update-trips')}>Review trip versions</button></>:
   canReceive?<><h4>Sync {trips(summary!.added)} to this device?</h4><p>These trips are in your account but not on this device. Your existing trips will stay as they are.</p>
    <button type="button" className="ww-link-button" disabled={off} onClick={()=>openLatest('update-trips')}>Confirm sync</button></>:
   canSend?<><h4>Sync {trips(count)} to your account?</h4><p>Add only these plans to your account. Your existing trips, favorites and spending won’t be replaced.</p>
    <button type="button" className="ww-link-button" disabled={cloudOff} onClick={()=>void apply('sync-trips')}>Confirm sync</button></>:
   noTrips?<><h4>No trips to sync here yet</h4><p>Already have trips on another device? Confirm sync there first, then check here again.</p>
    <button type="button" className="ww-link-button" disabled={off} onClick={refreshBackup}>Check for trips</button></>:
   allHere?<><h4>All {trips(summary!.incomingCount)} from your account are here</h4><p>Nothing else to sync right now.</p>
    <Link className="ww-link-button" to="/trip">Open My Journeys</Link></>:
   <><h4>Could not compare your trips</h4><p>Nothing has been changed. Try checking again.</p>
    <button type="button" className="ww-link-button" disabled={off} onClick={refreshBackup}>Check for trips</button></>}
  </div>}
  {mode&&<div className="ww-backup-confirm" role="group" aria-label="Confirm device backup action">
   <h4 ref={confirmTitle} tabIndex={-1}>{mode==='upload'?'Replace cloud copy?':mode==='copy-trips'?'Copy missing trips':mode==='update-trips'?'Some trips have different versions':mode==='restore'?'Restore cloud backup':mode==='import'?'Import a device copy':'Delete cloud backup'}</h4>
   <p>{mode==='upload'?'Replace the existing cloud copy with the data from this device? This won’t remove anything from either device.':mode==='update-trips'?'Keep your edits here, or review and use the trip and accommodation versions that were sent. Favorites, spending and progress stay as they are.':mode==='copy-trips'?'Copy only trips that are missing on this device? Your existing trips, favorites and spending won’t change.':mode==='restore'?'Restore the cloud copy on this device? For the data in this backup, entire lists can be replaced. This can remove local-only trips, favorites or expenses from those lists. Download a device copy first, or choose Copy missing trips to keep your local plans.':mode==='import'?'Import a WanderWhiz device copy? This can replace entire saved lists of the data in the file. Local-only items in those lists can be removed.':'Delete this cloud backup? Copies on your devices will remain.'}</p>
   {mode==='upload'&&<p className="ww-small">Your copy isn’t public. <a href="/privacy" target="_blank" rel="noreferrer">Data Privacy Notice (opens in a new tab)</a></p>}
   {mode==='import'&&<label>Choose a WanderWhiz device copy <input type="file" accept="application/json,.json" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>}
   {mode==='update-trips'&&<div className="ww-small" aria-label="Trip changes on this device">
    {reviewFailed||!tripReview?<p role="alert">Could not compare these trips safely. Nothing has been changed.</p>:tripReview.changes.length?<><p>{tripReview.added} to add, {tripReview.changed} to update.</p><ul>{tripReview.changes.map(change=><li key={change.id}>{'difference' in change&&change.difference?<details><summary>Replace from backup: {change.label} ({change.difference.currentCount} stops here → {change.difference.backupCount} in backup)</summary>
      <p><strong>On this device:</strong> {change.difference.currentDetails}</p>
      {change.difference.before.length>0&&<ul>{change.difference.before.map((stop,i)=><li key={i}>{stop}</li>)}</ul>}
      <p><strong>In the backup:</strong> {change.difference.backupDetails}</p>
      {change.difference.after.length>0&&<ul>{change.difference.after.map((stop,i)=><li key={i}>{stop}</li>)}</ul>}
      {!change.difference.currentDetails&&!change.difference.before.length&&!change.difference.after.length&&<p>Other plan details differ.</p>}
     </details>:<>Add: {change.label}</>}</li>)}</ul>{!tripReview.fits&&<p role="alert">{tripReview.capacityError||'There is not enough room for the new trips. Nothing has been changed.'}</p>}</>:<p>There are no trip changes to apply.</p>}
   </div>}
   {(mode==='restore'||mode==='import')&&<div className="ww-small" aria-label="Changes on this device">
    <h5>Before and after</h5>
    {reviewFailed?<p role="alert">Could not compare these copies safely. Nothing has been changed.</p>:review?<>{review.rows.length||review.otherEntries?<ul>{review.rows.map(row=><li key={row.label}><details><summary>{row.label}: {row.added} to add, {row.changed} to replace, {row.notInBackup} only on this device and would be removed</summary><ul>{row.changes.map(item=><li key={item.action+':'+item.id}>{item.action}: {item.label}</li>)}</ul></details></li>)}
    {review.otherEntries>0&&<li><details><summary>{review.otherEntries} settings or progress records would change</summary><ul>{review.otherChanges.map((label,i)=><li key={i}>{label}</li>)}</ul></details></li>}</ul>:<p>No differences found in the records included in this copy.</p>}</>:<p>{mode==='import'&&!readingImport?'Choose a file to see the differences.':'Loading the comparison…'}</p>}
   {review?.capacityError&&<p role="alert">{review.capacityError}</p>}
   </div>}
   <div className="ww-backup-actions">
    {(mode==='restore'||mode==='import')&&<button type="button" className="ww-secondary" disabled={off} onClick={exportLocal}>Download device copy</button>}
    <button type="button" className={mode==='delete'?'ww-secondary ww-backup-danger':mode==='update-trips'?'ww-secondary':'ww-link-button'} disabled={off||(mode==='update-trips'&&(!tripReview?.changes.length||!tripReview.fits))||((mode==='import'||mode==='restore')&&(!review||reviewFailed||!!review.capacityError))} onClick={()=>void apply()}>{mode==='update-trips'?'Use sent trip versions':mode==='upload'?'Replace and send':mode==='copy-trips'?'Confirm trip copy':'Confirm '+mode}</button>
    {mode==='update-trips'&&!!tripReview?.added&&tripReview.fits&&<button type="button" className="ww-link-button" disabled={off} onClick={()=>void apply('copy-trips')}>Add missing trips only</button>}
    <button type="button" className="ww-secondary" disabled={off} onClick={()=>{setFile(null);setMode(null);}}>{mode==='update-trips'?'Keep my trips':'Cancel'}</button>
   </div>
  </div>}
  {notice&&<p className="ww-backup-notice" role="status">{notice}</p>}
  <details className="ww-backup-tools">
   <summary>Backup, files &amp; recovery</summary>
   <div className="ww-backup-actions ww-backup-extra">
    <button type="button" className="ww-secondary" disabled={cloudOff||!!mode||cloud===undefined} onClick={send}>Send a full device copy</button>
    <button type="button" className="ww-secondary" disabled={off||!!mode} onClick={refreshBackup}>Check account again</button>
   </div>
   <div className="ww-backup-tool-grid">
    {cloud&&<div>
     <h4>Cloud backup</h4>
     <p>Restore the whole backup if you also need favorites, spending or progress. This can replace this device’s saved lists.</p>
     <div className="ww-backup-actions">
      <button type="button" className="ww-secondary" disabled={cloudOff||!!mode} onClick={()=>openLatest('restore')}>Restore cloud backup</button>
      <button type="button" className="ww-secondary" disabled={off||!!mode} onClick={()=>openLatest('copy-trips')}>Copy missing trips only</button>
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
   {cloud&&<div className="ww-backup-danger-zone"><h4>Remove cloud backup</h4><p className="ww-small">Device copies will remain on your devices.</p>
    <button type="button" className="ww-secondary ww-backup-danger" disabled={cloudOff||!!mode} onClick={()=>choose('delete')}>Delete cloud backup</button></div>}
   <p className="ww-small">Backups don’t include Pip chats, live location or sign-in details.</p>
  </details>
 </section>;
}
