import {lazy,Suspense,useState} from 'react';
import {Link} from 'react-router-dom';
import ClearDeviceTravel from '../components/ClearDeviceTravel';
import LocalUsagePreferences from '../components/LocalUsagePreferences';
import {workspaceLocalStorage,openSavedTemporaryMode,savedTemporaryWorkspaceIds} from '../../utils/deviceWorkspaceScope';
import {accountRecoveryArchive} from '../../utils/privateWorkspaceArchive';
import {accountMemoryDraftEntries} from '../../utils/pipDraftReview';
import {downloadPrivateWorkspaceFile} from '../components/PrivateWorkspaceArchiveRestore';
import {downloadDeviceBackup} from '../components/downloadDeviceBackup';
import './privacy.css';
import {useStayScope} from '../components/useStayScope';
const PrivateWorkspaceArchiveRestore=lazy(()=>import('../components/PrivateWorkspaceArchiveRestore'));
const GuestDeviceRestore=lazy(()=>import('../components/GuestDeviceRestore'));
const accommodationWorkspaceEnabled=process.env.REACT_APP_TRIP_STAY_SYNC_ENABLED==='true';

const NOTICE_READ='wander.privacy.notice-read.v1';
const cloudBackups=process.env.REACT_APP_TRIP_SYNC_ENABLED==='true';

export default function Privacy(){
 const scope=useStayScope(),storage=workspaceLocalStorage(),temporary=storage.temporary;
 let temporarySaved:string[]=[];try{temporarySaved=savedTemporaryWorkspaceIds(window.localStorage);}catch{}
 const [tempChoice,setTempChoice]=useState(''),[tempOwner,setTempOwner]=useState(false);
 const [read,setRead]=useState(()=>{try{return localStorage.getItem(NOTICE_READ)==='yes';}catch{return false;}});
 const [backupNotice,setBackupNotice]=useState(''),[backupFailed,setBackupFailed]=useState(false);
 function saveTemporaryRecovery(){try{storage.assertCurrent();downloadPrivateWorkspaceFile(accountRecoveryArchive(storage,accountMemoryDraftEntries(storage)),'wanderwhiz-temporary-recovery.json');setBackupNotice('Temporary records downloaded. Keep this file private, and review before restoring.');setBackupFailed(false);}catch(e){setBackupFailed(true);setBackupNotice(e instanceof Error?e.message:'Could not export temporary records. Saved data is unchanged.');}}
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
   <p className="ww-small">Last updated <time dateTime="2026-12-25">25 December 2026</time></p>
  </header>
  <div className="ww-privacy-card">
   <section aria-labelledby="ww-private-copy">
    <h2 id="ww-private-copy">What stays on this device?</h2>
    <p>Plans, accommodation, favorites, budgets, spending, saved notes and Pip drafts stay in this browser by default. When signed in, your account has a separate local workspace; signing out opens the separate guest workspace. Earlier browser-only records remain there until you explicitly review and choose how to archive or copy them. If the account service is unavailable, you can choose a fresh, independent temporary workspace. Local storage is not encrypted against someone with access to the browser itself.</p>
    <p><strong>Preferences and retention.</strong> Local copies remain until you remove them or browser storage is cleared. Interface preferences, such as Pip’s position and size, and optional usage totals are separate from your travel records. Usage counts are off by default, kept only in this browser, and can be downloaded or cleared below.</p>
   </section>
   <section aria-labelledby="ww-private-location">
    <h2 id="ww-private-location">Location and browser permission</h2>
    <p>Explore, Weather, Agenda or Currency may request your location when opened without a selected destination; other tools may request it when you choose a location option. Your browser controls permission and may reuse permission you previously granted. You can deny or revoke it in your browser and search for a city or select a currency manually instead.</p>
    <p>A one-time location can be used for nearby places, forecasts or currency-country lookup. Depending on the tool, coordinates or a rounded nearby point may be sent to the relevant provider. The hosted service may also have approximate network location (for example country or city derived from your IP address); it is not GPS and can be inaccurate. WanderWhiz uses one-time location requests rather than continuous background location tracking.</p>
   </section>
   <section aria-labelledby="ww-private-access">
    <h2 id="ww-private-access">What goes online?</h2>
    <p><strong>Backups.</strong> If you choose to back up, we save a private online copy in your verified account. These copies are intended to be accessible only to your verified account. We don’t include Pip chats, passwords, your live location or other browser data in backups.</p>
    {!accommodationWorkspaceEnabled&&<p>Structured accommodation is included in the downloadable device copy, not in the online backup in this environment. It remains separated by guest mode or verified account on this browser.</p>}
    <details className="ww-privacy-details"><summary>Where is my backup stored?</summary><p>Google Firebase provides email authentication and Firestore storage for the copies you choose to save. The service processes your sign-in information and account identifiers. Saved copies are retained until replaced or removed through the relevant controls; signing out does not erase them. Downloaded copies and local data on other devices must be managed separately.</p></details>
    <p><strong>Hosting and security.</strong> Vercel hosts the application and APIs. Network information such as request addresses may be processed for delivery, rate limits and abuse prevention. Our shared quota controls use Upstash Redis for counters and request fingerprints where configured; these are not trip or payment archives.</p>
    <p><strong>Maps and places.</strong> OpenStreetMap map tiles, Photon, Overpass and Wikimedia services may receive a map area, place search or coordinates. Route engines receive stop coordinates, requested mode and travel date where needed; Geoapify is a backup route provider. Public cultural and event services, including Ticket Fairy and other enabled feeds, may receive the selected city, area, date range or category.</p>
    <p><strong>Weather and currency.</strong> Open-Meteo receives the selected location for weather or city lookup. ExchangeRate-API provides reference rates, and Frankfurter provides historical rate information using currencies and date ranges. Stored payment amounts are not needed to request reference exchange rates.</p>
    <p><strong>Messages to Pip.</strong> OpenRouter and, when configured and eligible, Cloudflare Workers AI process the message, relevant recent conversation, selected destination or travel preferences needed for your request. Provider routing and retention policies vary; some free model providers may retain messages or use them to improve their models. We do not promise zero retention or anonymity. Leave personal identifiers, passport, booking and payment details out of chats. Saved private notes and your spending ledger are not sent directly to Pip, but the sensitive-detail filter is not a guarantee of anonymity.</p>
    <p>See <Link className="underline" to="/data-sources">Data Sources</Link> for where travel information comes from and the limits of provider coverage.</p>
    <p>Provider services have their own privacy practices and may process ordinary network information. We do not guarantee their retention periods or processing locations; external source links open independent services.</p>
    {process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'&&<p>The private cloud workspace is optional. Live updates are off until you turn them on. They pause if changes conflict or a deletion needs review.</p>}
   </section>
   <section aria-labelledby="ww-private-control">
    <h2 id="ww-private-control">How do I remove a copy?</h2>
    <p>You can correct or remove individual trips, saved places, notes and spending in their own screens. Changes to an account copy require the relevant sync or review action. Export a device or recovery copy before replacing data, and keep the file private.</p>
    <p>Before clearing this browser, you can download your trips, accommodation, favorites, spending and any saved notes. This file stays with you and does not require an account.</p>
    {temporary?<button type="button" className="ww-secondary" onClick={saveTemporaryRecovery}>Download full temporary recovery</button>:temporarySaved.length>0?<details className="ww-privacy-details"><summary>Recover a separate temporary workspace</summary><label>Choose a previous temporary workspace <select value={tempChoice} onChange={e=>{setTempChoice(e.target.value);setTempOwner(false);}}><option value="">Choose</option>{temporarySaved.map((id,i)=><option key={id} value={id}>Temporary workspace {i+1}</option>)}</select></label><label><input type="checkbox" checked={tempOwner} onChange={e=>setTempOwner(e.target.checked)}/> I own the selected earlier temporary records.</label><button type="button" className="ww-secondary" disabled={!tempChoice||!tempOwner} onClick={()=>openSavedTemporaryMode(tempChoice)}>Open separate temporary workspace</button></details>:null}
    <button type="button" className="ww-secondary ww-privacy-download" disabled={!scope.ready} onClick={saveDeviceCopy}>Download device copy</button>
    {backupNotice&&<p role={backupFailed?'alert':'status'}>{backupNotice}</p>}
    {scope.ready&&!scope.unavailable&&scope.ownerId===null&&<Suspense fallback={<p className="ww-small">Opening restore options…</p>}>{!temporary&&<GuestDeviceRestore guest/>}<PrivateWorkspaceArchiveRestore/></Suspense>}
    {!temporary&&cloudBackups&&<p>To import directly into a verified account’s browser copy, sign in to My Trip and open Backup, files &amp; recovery.</p>}
    {!temporary&&cloudBackups&&<p>Choose <strong>Delete cloud backup</strong> in My Trip to remove your online device backup. Separately backed-up trips stay in your account. Use the button below to clear this browser without deleting online copies.</p>}
    {!temporary&&process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'&&<p>In Manage account data, you can delete WanderWhiz cloud copies or remove your account after confirming with your password. This does not erase travel files on devices you used.</p>}
    <div className="ww-privacy-actions">{!temporary&&cloudBackups&&<Link className="ww-link-button" to="/trip#trip-sync">Open My Trip</Link>}
     {!temporary&&<ClearDeviceTravel/>}
    </div>
   </section>
   <section aria-labelledby="ww-private-help"><h2 id="ww-private-help">Privacy and security concerns</h2><p>If you have a concern about the safety of your information, you can <Link className="underline" to="/security">report a security issue privately</Link>.</p></section>
  </div>
  <section className="ww-privacy-ack" aria-label="Reading acknowledgement">
   <button type="button" className="ww-privacy-ack-button" aria-disabled={read} onClick={acknowledge}>{read?'Read':'Got it'}</button>
   <p role="status" aria-live="polite">{read&&<span className="ww-privacy-thanks"><span aria-hidden="true">✓</span> Thanks for taking a moment to read this.</span>}</p>
   <p>This only marks the notice as read on this browser. It does not change any settings.</p>
  </section>
  <div className="ww-privacy-preferences"><LocalUsagePreferences/></div>
 </div></main>;
}
