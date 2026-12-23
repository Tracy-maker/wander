import {lazy,Suspense,useState} from 'react';
import {Link} from 'react-router-dom';
import ClearDeviceTravel from '../components/ClearDeviceTravel';
import LocalUsagePreferences from '../components/LocalUsagePreferences';
import {downloadDeviceBackup} from '../components/downloadDeviceBackup';
import './privacy.css';
import {useStayScope} from '../components/useStayScope';
const GuestDeviceRestore=lazy(()=>import('../components/GuestDeviceRestore'));
const accommodationWorkspaceEnabled=process.env.REACT_APP_TRIP_STAY_SYNC_ENABLED==='true';

const NOTICE_READ='wander.privacy.notice-read.v1';
const cloudBackups=process.env.REACT_APP_TRIP_SYNC_ENABLED==='true';

export default function Privacy(){
 const scope=useStayScope();
 const [read,setRead]=useState(()=>{try{return localStorage.getItem(NOTICE_READ)==='yes';}catch{return false;}});
 const [backupNotice,setBackupNotice]=useState(''),[backupFailed,setBackupFailed]=useState(false);
 function saveDeviceCopy(){
  setBackupFailed(false);
  try{if(!scope.ready)throw Error('Wait for sign-in status.');downloadDeviceBackup(scope.ownerId,!scope.unavailable);setBackupNotice(scope.unavailable?'Trip copy downloaded; sign in with a verified account to include its accommodation.':'Device copy downloaded. Keep this file somewhere private.');}
  catch(e){setBackupFailed(true);const m=e instanceof Error?e.message:'';setBackupNotice(/^(A saved record|This backup is too large)/.test(m)?m:'Could not download a device copy. Your saved data is unchanged.');}
 }
 function acknowledge(){
  if(read)return;
  try{localStorage.setItem(NOTICE_READ,'yes');}catch{/* The acknowledgement is still shown for this visit. */}
  setRead(true);
 }
 return <main className="ww-page ww-privacy"><div className="ww-privacy-shell">
  <header className="ww-privacy-intro">
   <span className="ww-kicker">YOUR DATA</span>
   <h1>Data Privacy Notice</h1>
   <p>You can plan without an account. Signing in does not upload your trips or spending.</p>
  </header>
  <div className="ww-privacy-card">
   <section aria-labelledby="ww-private-copy">
    <h2 id="ww-private-copy">What stays on this device?</h2>
    <p>Plans, accommodation, favorites, budgets, spending and any previously saved notes stay in this browser by default. On a shared device, signing out leaves trip copies in the browser. Structured accommodation is separated by guest or verified account.</p>
   </section>
   <section aria-labelledby="ww-private-access">
    <h2 id="ww-private-access">What goes online?</h2>
    <p><strong>Backups.</strong> If you choose to back up, we save a private online copy in your verified account. Other WanderWhiz users can’t see it. We don’t include Pip chats, passwords, your live location or other browser data in backups.</p>
    {!accommodationWorkspaceEnabled&&<p>Structured accommodation is included in the downloadable device copy, not in the online backup in this environment. It remains separated by guest mode or verified account on this browser.</p>}
    <details className="ww-privacy-details"><summary>Where is my backup stored?</summary><p>Private online backups are hosted by Google Firebase.</p></details>
    <p><strong>Route calculations.</strong> When a route needs an external provider, we send the coordinates of the stops and the requested travel mode to calculate it. Geoapify is used as a backup when our own walking or driving routes are unavailable.</p>
    <p><strong>Messages to Pip.</strong> We may send your message, recent conversation and chosen destination to the AI service that answers. Some free model providers may retain messages or use them to improve their models. Leave personal identifiers, passport, booking and payment details out of chats. Saved private notes and your spending ledger are not sent directly to Pip, but the sensitive-detail filter is not a guarantee of anonymity.</p>
    {process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'&&<p>The private cloud workspace is optional. Live updates are off until you turn them on. They pause if changes conflict or a deletion needs review.</p>}
   </section>
   <section aria-labelledby="ww-private-control">
    <h2 id="ww-private-control">How do I remove a copy?</h2>
    <p>Before clearing this browser, you can download your trips, accommodation, favorites, spending and any saved notes. This file stays with you and does not require an account.</p>
    <button type="button" className="ww-secondary ww-privacy-download" disabled={!scope.ready} onClick={saveDeviceCopy}>Download device copy</button>
    {backupNotice&&<p role={backupFailed?'alert':'status'}>{backupNotice}</p>}
    {scope.ready&&!scope.unavailable&&scope.ownerId===null&&<Suspense fallback={<p className="ww-small">Opening restore options…</p>}><GuestDeviceRestore guest/></Suspense>}
    {cloudBackups&&<p>To import directly into a verified account’s browser copy, sign in to My Trip and open Backup, files &amp; recovery.</p>}
    {cloudBackups&&<p>Choose <strong>Delete cloud backup</strong> in My Trip to remove your online device backup. Separately backed-up trips stay in your account. Use the button below to clear this browser without deleting online copies.</p>}
    {process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'&&<p>In Manage account data, you can delete WanderWhiz cloud copies or remove your account after confirming with your password. This does not erase travel files on devices you used.</p>}
    <div className="ww-privacy-actions">{cloudBackups&&<Link className="ww-link-button" to="/trip#trip-sync">Open My Trip</Link>}
     <ClearDeviceTravel/>
    </div>
   </section>
  </div>
  <section className="ww-privacy-ack" aria-label="Reading acknowledgement">
   <button type="button" className="ww-privacy-ack-button" aria-disabled={read} onClick={acknowledge}>{read?'Read':'Got it'}</button>
   <p role="status" aria-live="polite">{read&&<span className="ww-privacy-thanks"><span aria-hidden="true">✓</span> Thanks for taking a moment to read this.</span>}</p>
   <p>This only marks the notice as read on this browser. It does not change any settings.</p>
  </section>
  <div className="ww-privacy-preferences"><LocalUsagePreferences/></div>
 </div></main>;
}
