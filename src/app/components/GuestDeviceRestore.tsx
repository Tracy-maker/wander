import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {useEffect,useRef,useState} from 'react';
import {auth} from '../../firebase';
import {encodeDeviceBackup,parseDeviceBackup,readDeviceBackup,restoreDeviceBackup,reviewDeviceReplacement} from '../../utils/deviceBackup.mjs';
import {forgetBackgroundPreference,withWorkspaceLock,workspaceManualRestore} from '../../utils/workspaceSyncPolicy';
import {downloadDeviceBackup} from './downloadDeviceBackup';

/** A local-only restore; account backups remain in the signed-in My Trip flow. */
export default function GuestDeviceRestore({guest}:{guest:boolean}){
 const localStorage=workspaceLocalStorage();
 const [review,setReview]=useState<{source:string;comparison:ReturnType<typeof reviewDeviceReplacement>}|null>(null);
 const [filename,setFilename]=useState('');
 const [notice,setNotice]=useState(''),[exported,setExported]=useState(''),[busy,setBusy]=useState(false);
 const serial=useRef(0),fileInput=useRef<HTMLInputElement>(null),guestNow=useRef(guest);
 guestNow.current=guest;
 useEffect(()=>{if(!guest){++serial.current;setReview(null);setNotice('');setExported('');setFilename('');}},[guest]);
 const stillGuest=()=>guestNow.current&&(!auth||!auth.currentUser);
 async function choose(file?:File){
  const sequence=++serial.current;
  setReview(null);setExported('');setNotice('');setFilename(file?.name??'');
  if(!file||!stillGuest())return;
  if(file.size>700000){setNotice('Choose a valid WanderWhiz device copy under 700 KB.');return;}
  try{
   const source=await file.text();
   if(sequence!==serial.current||!stillGuest())return;
   setReview({source,comparison:reviewDeviceReplacement(localStorage,source,null)});
  }catch{if(sequence===serial.current&&stillGuest())setNotice('Could not read this device copy safely. Nothing was changed.');}
 }
 function download(){
  try{if(stillGuest()){setExported(downloadDeviceBackup(null));setNotice('Device copy downloaded. Keep it private.');}}
  catch{setNotice('Could not download your current device copy. Nothing was changed.');}
 }
 async function restore(){
  if(!review||busy||!stillGuest()||review.comparison.capacityError)return;
  setBusy(true);setNotice('');
  try{
   await withWorkspaceLock(async()=>{
    if(!stillGuest())throw Error('Your sign-in changed. Nothing was restored.');
    const latest=reviewDeviceReplacement(localStorage,review.source,null);
    if(latest.snapshot!==review.comparison.snapshot){setReview({source:review.source,comparison:latest});setExported('');throw Error('This device changed. Review the new comparison before restoring.');}
    if(latest.requiresBackup&&exported!==encodeDeviceBackup(readDeviceBackup(localStorage,null))){
     throw Error('Download a fresh device copy before replacing saved data. Nothing was changed.');
    }
    if(!stillGuest())throw Error('Your sign-in changed. Nothing was restored.');
    forgetBackgroundPreference(localStorage);
    window.dispatchEvent(new Event(workspaceManualRestore));
    restoreDeviceBackup(localStorage,parseDeviceBackup(review.source),null);
    window.location.reload(); // Existing travel contexts initialise from storage.
   });
  }catch(error){setNotice(error instanceof Error?error.message:'Could not restore this device copy.');}
  finally{setBusy(false);}
 }
 if(!guest)return null;
 return <details className="ww-privacy-details"><summary>Restore a device copy</summary>
  <p>Restore a downloaded file to this browser without signing in. It can replace trip lists and accommodation in guest mode. Other account accommodation and cloud copies are not changed.</p>
  <label>Choose a WanderWhiz device copy <input ref={fileInput} type="file" accept="application/json,.json" disabled={busy} onChange={e=>void choose(e.currentTarget.files?.[0])}/></label>
  {filename&&<p className="ww-restore-filename" role="status">Selected file: <span>{filename}</span></p>}
  {review&&<div role="group" aria-label="Review guest device copy">
   <h3>Before and after</h3>
   {review.comparison.rows.length||review.comparison.otherEntries?<ul>
    {review.comparison.rows.map(row=><li key={row.label}>{row.label}: {row.added} to add, {row.changed} to replace, {row.notInBackup} only here and would be removed
     <ul>{row.changes.map(change=><li key={change.action+':'+change.id}>{change.action}: {change.label}</li>)}</ul></li>)}
    {review.comparison.otherChanges.map((label,i)=><li key={i}>{label}</li>)}
   </ul>:<p>No differences found in the records included in this copy.</p>}
   {review.comparison.capacityError&&<p role="alert">{review.comparison.capacityError}</p>}
   <div className="ww-privacy-actions">
    {review.comparison.requiresBackup&&<button type="button" className="ww-secondary" disabled={busy} onClick={download}>Download current copy before restore</button>}
    <button type="button" className="ww-link-button" disabled={busy||!!review.comparison.capacityError} onClick={()=>void restore()}>Confirm local restore</button>
    <button type="button" className="ww-secondary" disabled={busy} onClick={()=>{++serial.current;setReview(null);setNotice('');setExported('');setFilename('');if(fileInput.current)fileInput.current.value='';}}>Cancel</button>
   </div>
  </div>}
  {notice&&<p role="status">{notice}</p>}
 </details>;
}
