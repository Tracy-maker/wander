import {useState} from 'react';
import {legacyWorkspaceKeyCount,workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {copyReviewedLegacyWorkspace,reviewLegacyWorkspace,type LegacyReview} from '../../utils/legacyWorkspaceImport';
import {moveReviewedGuestOriginals,prepareReviewedGuestArchive,reviewGuestArchive,type PrivateWorkspaceArchive} from '../../utils/privateWorkspaceArchive';
import {itinerariesChanged} from '../../utils/pipItinerary.mjs';
import {pipDraftsChanged} from '../../utils/pipDraftReview';
import {forgetBackgroundPreference,withWorkspaceLock,workspaceManualRestore} from '../../utils/workspaceSyncPolicy';
import PrivateWorkspaceArchiveRestore from './PrivateWorkspaceArchiveRestore';
type Reviewed={portable:LegacyReview|null;archive:PrivateWorkspaceArchive};
export default function LegacyDeviceWorkspaceImport({uid}:{uid:string}){
 const storage=workspaceLocalStorage();const [review,setReview]=useState<Reviewed|null>(null),[owned,setOwned]=useState(false),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 let older=false;try{older=legacyWorkspaceKeyCount(window.localStorage)>0;}catch{}
 if(storage.ownerId!==uid)return null;
 function prepare(){try{storage.assertCurrent();const archive=reviewGuestArchive(window.localStorage);let portable:LegacyReview|null=null;try{portable=reviewLegacyWorkspace(window.localStorage,storage);}catch{/* Raw originals still have a safe archive path. */}setReview({portable,archive});setOwned(false);setMessage('');}catch(e){setReview(null);setMessage(e instanceof Error?e.message:'Could not review the older records.');}}
 async function confirm(mode:'move'|'copy'|'archive'){
  if(!review||!owned||busy)return;setBusy(true);
  try{await withWorkspaceLock(async()=>{storage.assertCurrent();forgetBackgroundPreference(storage);window.dispatchEvent(new Event(workspaceManualRestore));
   if(mode!=='copy')prepareReviewedGuestArchive(window.localStorage,storage,review.archive,true);
   if(mode!=='archive'){if(!review.portable)throw Error('These records need a separate review before active import.');copyReviewedLegacyWorkspace(window.localStorage,storage,review.portable,true);}
   if(mode!=='copy')moveReviewedGuestOriginals(window.localStorage,storage,review.archive,true);
  });window.dispatchEvent(new Event('wander-workspace-applied'));window.dispatchEvent(new Event(itinerariesChanged));window.dispatchEvent(new Event(pipDraftsChanged));setReview(null);setOwned(false);
   setMessage(mode==='copy'?'Reviewed records copied. Guest originals remain visible in guest mode. Nothing uploaded.':'Original records archived privately. They can be exported below. Nothing uploaded.');
  }catch(e){setReview(null);setOwned(false);setMessage(e instanceof Error?e.message:'Review did not finish.');}finally{setBusy(false);}
 }
 return <section className="ww-panel ww-trip-panel" aria-label="Older device records">
  {older&&<><h3>Older device or guest records</h3><p className="ww-small">Earlier versions saved travel records for the browser, not a particular account. They have not been assigned to you. Only move or copy records that belong to you. Moving preserves the exact originals in a private archive and removes them from guest view.</p>
  {!review?<button type="button" className="ww-secondary" onClick={prepare}>Review older records</button>:<div role="group" aria-label="Review older workspace import"><p>{review.archive.entries.length} raw record slots can be privately archived. {review.portable?review.portable.rows+' travel records and '+review.portable.drafts.length+' Pip drafts can be copied into this account. Existing matched owner accommodation stays unchanged.':'Active import requires additional review; archive originals without changing current account records.'}</p>
   <label><input type="checkbox" checked={owned} onChange={e=>setOwned(e.target.checked)}/> I confirm these records belong to me and may be archived or copied to this account.</label>
   {review.portable&&<><button type="button" className="ww-secondary" disabled={!owned||busy} onClick={()=>void confirm('move')}>Move to private archive and import</button>{' '}<button type="button" className="ww-secondary" disabled={!owned||busy} onClick={()=>void confirm('copy')}>Copy reviewed records (keep guest copy)</button>{' '}</>}
   <button type="button" className="ww-secondary" disabled={!owned||busy} onClick={()=>void confirm('archive')}>Archive originals only</button>{' '}<button type="button" className="ww-secondary" disabled={busy} onClick={()=>{setReview(null);setOwned(false);}}>Keep in guest workspace</button></div>}</>}
  {message&&<p role="status">{message}</p>}
  <PrivateWorkspaceArchiveRestore/>
 </section>;
}
