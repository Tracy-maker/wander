import {useRef,useState} from 'react';
import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {earlierDraftRecoveryFiles,keepRecoveryFileAsArchive,maxPrivateArchiveBytes,privateArchiveKey,reviewPrivateArchiveRestore,restorePrivateArchive} from '../../utils/privateWorkspaceArchive';
import {forgetBackgroundPreference,withWorkspaceLock,workspaceManualRestore} from '../../utils/workspaceSyncPolicy';
export function downloadPrivateWorkspaceFile(raw:string,name='wanderwhiz-private-recovery.json'){
 const href=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
 const link=document.createElement('a');link.href=href;link.download=name;link.click();
 window.setTimeout(()=>URL.revokeObjectURL(href),1000);
}
export default function PrivateWorkspaceArchiveRestore(){
 const storage=workspaceLocalStorage(),serial=useRef(0);
 const [review,setReview]=useState<{source:string;comparison:ReturnType<typeof reviewPrivateArchiveRestore>}|null>(null);
 const [ack,setAck]=useState(false),[note,setNote]=useState(''),[busy,setBusy]=useState(false);
 let saved:string|null=null,earlier:ReturnType<typeof earlierDraftRecoveryFiles>=[];try{saved=storage.getItem(privateArchiveKey);earlier=earlierDraftRecoveryFiles(storage);}catch{}
 async function choose(file?:File){
  const attempt=++serial.current;setReview(null);setAck(false);setNote('');
  if(!file)return;
  if(file.size>maxPrivateArchiveBytes){setNote('This file exceeds the private recovery size limit. Nothing changed.');return;}
  try{const source=await file.text();storage.assertCurrent();if(attempt!==serial.current)return;setReview({source,comparison:reviewPrivateArchiveRestore(storage,source)});}
  catch{if(attempt===serial.current)setNote('This private recovery file could not be checked. Nothing changed.');}
 }
 async function keepArchive(){if(!review||!ack||busy)return;setBusy(true);try{await withWorkspaceLock(async()=>keepRecoveryFileAsArchive(storage,review.source,true));setNote('Recovery file saved as an archive. Current records were not replaced.');setReview(null);setAck(false);}catch(e){setNote(e instanceof Error?e.message:'Could not save the archive.');}finally{setBusy(false);}}
 async function apply(){
  if(!review||!ack||busy||review.comparison.conflicts.length||review.comparison.unreadable||review.comparison.capacityError)return;
  setBusy(true);
  try{await withWorkspaceLock(async()=>{storage.assertCurrent();forgetBackgroundPreference(storage);window.dispatchEvent(new Event(workspaceManualRestore));
    restorePrivateArchive(storage,review.source,review.comparison.snapshot,true);});window.location.reload();}
  catch(e){setNote(e instanceof Error?e.message:'Restore did not finish. The recovery file is unchanged.');}
  finally{setBusy(false);}
 }
 return <details className="ww-privacy-details"><summary>Private recovery archive</summary>
  <p>Recovery files may include raw older records, drafts and accommodation. They never upload automatically. Keep these files private.{storage.temporary?' These records remain isolated until explicit recovery.':storage.ownerId===null?' Data restored to guest mode is accessible to people using this browser.':''}</p>
  {saved!==null&&<button type="button" className="ww-secondary" onClick={()=>{try{storage.assertCurrent();const current=storage.getItem(privateArchiveKey);if(current===null)throw Error();downloadPrivateWorkspaceFile(current,'wanderwhiz-archived-originals.json');setNote('Archived originals exported. Keep this file private.');}catch{setNote('Could not export the archived originals.');}}}>Download archived originals</button>}
  {earlier.map((file,index)=><button type="button" key={file.key} className="ww-secondary" onClick={()=>{try{storage.assertCurrent();const current=earlierDraftRecoveryFiles(storage).find(entry=>entry.key===file.key);if(!current)throw Error();downloadPrivateWorkspaceFile(current.source,'wanderwhiz-earlier-draft-'+(index+1)+'.json');}catch{setNote('Could not export the earlier draft.');}}}>Download earlier draft {index+1}</button>)}
  <label>Choose private recovery file <input type="file" accept="application/json,.json" disabled={busy} onChange={e=>void choose(e.currentTarget.files?.[0])}/></label>
  {review&&<div role="group" aria-label="Review private recovery file">
   <p>{review.comparison.count} raw record slots reviewed. Existing records are never replaced.</p>
   {(review.comparison.conflicts.length>0||review.comparison.unreadable)&&<p role="alert">{review.comparison.conflicts.length} slots conflict with existing records. {review.comparison.unreadable?'Some legacy records could not be validated for active use. ':''}Keep both files for separate recovery. No active records will be overwritten.</p>}
   {review.comparison.capacityError&&<p role="alert">{review.comparison.capacityError}</p>}
   <label><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/> I own these records and accept recovering them to {storage.temporary?'this isolated temporary workspace':storage.ownerId===null?'this guest workspace':'this account’s private local workspace'}.</label>
   <button type="button" className="ww-secondary" disabled={!ack||busy||review.comparison.conflicts.length>0||review.comparison.unreadable||!!review.comparison.capacityError} onClick={()=>void apply()}>Confirm private recovery</button>{' '}
   <button type="button" className="ww-secondary" disabled={!ack||busy} onClick={()=>void keepArchive()}>Keep recovery file as archive only</button>
   <button type="button" className="ww-secondary" disabled={busy} onClick={()=>{++serial.current;setReview(null);setAck(false);}}>Cancel</button>
  </div>}
  {note&&<p role="status">{note}</p>}
 </details>;
}
