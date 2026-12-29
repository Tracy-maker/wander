import {accountErasureFrozen,beginAccountErasureFreeze,recoverAccountErasureFreeze,workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {accountRecoveryArchive} from '../../utils/privateWorkspaceArchive';
import {accountMemoryDraftEntries} from '../../utils/pipDraftReview';
import {downloadPrivateWorkspaceFile} from './PrivateWorkspaceArchiveRestore';
import {createPortal} from 'react-dom';
import {Link} from 'react-router-dom';
import {useCallback,useEffect,useRef,useState} from 'react';
import {deleteUser,EmailAuthProvider,reauthenticateWithCredential} from 'firebase/auth';
import {auth} from '../../firebase';
import {itinerariesChanged} from '../../utils/pipItinerary.mjs';
import {lifecycleEvent} from '../../utils/tripLifecycle.mjs';
import {encodeDeviceBackup,readDeviceBackup} from '../../utils/deviceBackup.mjs';
import {assertWorkspaceJourneyCapacity,backupFromWorkspace,readWorkspaceRows,deviceTravelDataChanged,equalRows,mergeTravelWorkspaces,replaceTravelWorkspace,sameWorkspace,workspaceApplied,workspaceFromBackup} from '../../utils/travelWorkspace';
import {accommodationWorkspaceEnabled,eraseAccountCloudData,loadWorkspace,watchWorkspaceRevision,workspaceHeadStamp,writeWorkspace} from '../../utils/travelWorkspaceFirebase';
import type {WorkspaceRow,WorkspaceConflict} from '../../utils/travelWorkspace';
import type {CloudWorkspace} from '../../utils/travelWorkspaceFirebase';
import {tripStaysChanged} from '../../utils/stayStorage';

import {backgroundDelay,backgroundFailure,backgroundPreferenceKey,forgetBackgroundPreference,readBackgroundPreference,reserveBackgroundPass,sameWorkspaceVersion,setBackgroundPreference,withWorkspaceLock,workspaceVersionReset} from '../../utils/workspaceSyncPolicy';

import type {WorkspaceVersion} from '../../utils/workspaceSyncPolicy';
type Props={uid:string;disabled:boolean;portal:HTMLDivElement|null;routeKey:string};
import {workspaceManualRestore as pauseEvent} from '../../utils/workspaceSyncPolicy';
function remembered(uid:string){
 const localStorage=workspaceLocalStorage();
 try{
  const pref=readBackgroundPreference(localStorage);
  return pref?.uid===uid?{revision:pref.revision,headStamp:pref.headStamp,rows:readWorkspaceRows(pref.rows).filter(row=>accommodationWorkspaceEnabled||row.kind!=='stay')}:null;
 }catch{return null;}
}

type Review={cloud:CloudWorkspace;local:WorkspaceRow[];merged:WorkspaceRow[];conflicts:WorkspaceConflict[]};
const noun={trip:'trip plan',favorite:'favorite',expense:'expense',budget:'budget',day:'day',progress:'trip progress',stay:'accommodation'};
const read=(uid:string,storage=workspaceLocalStorage())=>{storage.assertCurrent();if(storage.ownerId!==uid)throw Error('Account changed.');return workspaceFromBackup(readDeviceBackup(storage,uid,accommodationWorkspaceEnabled));};
const clear=()=>({revision:0,headStamp:'absent',rows:[]});
const conflictIds=(conflicts:WorkspaceConflict[])=>new Set(conflicts.flatMap(c=>[c.id,...(c.related??[])]));
const lookup=(rows:WorkspaceRow[])=>new Map(rows.map(row=>[row.id,row]));
const replacesExisting=(before:WorkspaceRow[],after:Map<string,WorkspaceRow>)=>
 before.some(old=>!equalRows(old,after.get(old.id)));
function describedReplacements(before:WorkspaceRow[],after:Map<string,WorkspaceRow>){
 return before.flatMap(old=>{
  const next=after.get(old.id);
  return equalRows(old,next)?[]:[{id:old.id,label:noun[old.kind],before:brief(old),after:next?brief(next):null}];
 });
}
function download(data:string,name:string){
 const href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
 const a=document.createElement('a');a.href=href;a.download=name;a.click();
 window.setTimeout(()=>URL.revokeObjectURL(href),1000);
}
function brief(row:WorkspaceRow|undefined){
 if(!row)return 'No record';
 const value=row.value;
 if(row.kind==='expense')return [value.name,value.day,value.status==='planned'?'Planned':null,typeof value.plannedAmount==='number'&&value.status==='planned'?String(value.currency??'')+' '+value.plannedAmount:typeof value.amount==='number'?String(value.currency??'')+' '+value.amount:null].filter(v=>typeof v==='string').join(' · ');
 if(row.kind==='budget'&&typeof value.amount==='number'&&typeof value.currency==='string')return value.currency+' '+value.amount;
 if(row.kind==='trip')return [value.name,value.startDate].filter(v=>typeof v==='string').join(' · ');
 if(row.kind==='stay')return (Array.isArray(value.stays)?value.stays.length:0)+' accommodation record(s), '+Object.keys(value.dayChoices??{}).length+' custom day route(s)';
 if(row.kind==='favorite'&&typeof value.name==='string')return value.name;
 if(row.kind==='progress'&&typeof value.stage==='string')return 'Status: '+value.stage;
 return 'Saved '+noun[row.kind];
}
function human(error:unknown){
 const value=error instanceof Error?error.message:'';
 return /^(Your cloud workspace changed|This device has too many|These changes are too large|The cloud workspace|Could not apply|Could not finish applying|A saved record|This backup is too large|You can keep up to 3 active trips)/.test(value)?
   value:'Could not complete this workspace action. Review your local data and try again.';
}

export default function TravelWorkspacePanel({uid,disabled,portal,routeKey}:Props){
 const localStorage=workspaceLocalStorage();
 const [initial]=useState(()=>remembered(uid));
 const [opened,setOpened]=useState(Boolean(initial)),[active,setActive]=useState(Boolean(initial)),[busy,setBusy]=useState(false);
 const [foreground,setForeground]=useState(()=>document.visibilityState==='visible'&&navigator.onLine!==false);
 const [watchRetry,setWatchRetry]=useState(0);
 const wake=useRef(()=>{}),failures=useRef(0),cooldown=useRef(0),watchFailures=useRef(0);
 const activeRef=useRef(Boolean(initial));
 const pause=useCallback(()=>{
  activeRef.current=false;setActive(false);
  if(readBackgroundPreference(localStorage)?.uid===uid)forgetBackgroundPreference(localStorage);
 },[uid]);
 const [remoteVersion,setRemoteVersion]=useState<WorkspaceVersion|null>(null),[notice,setNotice]=useState(''),[review,setReview]=useState<Review|null>(null);
 const remoteRevision=remoteVersion?.revision??null;
 const [pausedNotice,setPausedNotice]=useState('');
 const [lastSyncAt,setLastSyncAt]=useState<number|null>(null);
 const [choices,setChoices]=useState<Record<string,'local'|'cloud'>>({}),[exported,setExported]=useState('');
 const [erase,setErase]=useState<'cloud'|'account'|null>(null),[phrase,setPhrase]=useState(''),[password,setPassword]=useState('');
 const [recovery,setRecovery]=useState(''),[recoveryAcknowledged,setRecoveryAcknowledged]=useState(false);
 let pendingErasure=false;try{pendingErasure=accountErasureFrozen(window.localStorage,uid);}catch{}
 const recoveryNow=()=>accountRecoveryArchive(localStorage,accountMemoryDraftEntries(localStorage));
 function exportRecovery(){try{localStorage.assertCurrent();const file=recoveryNow();downloadPrivateWorkspaceFile(file);setRecovery(file);setRecoveryAcknowledged(false);status('Recovery file prepared. Confirm that it is saved privately before deleting the sign-in.');}catch(e){status(e instanceof Error?e.message:'Could not prepare the recovery file. Nothing changed.');}}
 const base=useRef<(WorkspaceVersion&Pick<CloudWorkspace,'rows'>)|null>(initial),running=useRef(false),mounted=useRef(true);
 const isOwner=useCallback(()=>mounted.current&&auth?.currentUser?.uid===uid&&auth.currentUser.emailVerified,[uid]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  const state=()=>setForeground(document.visibilityState==='visible'&&navigator.onLine!==false);
  for(const ev of ['online','offline','focus','pageshow'])window.addEventListener(ev,state);
  document.addEventListener('visibilitychange',state);
  return()=>{for(const ev of ['online','offline','focus','pageshow'])window.removeEventListener(ev,state);document.removeEventListener('visibilitychange',state);};
 },[]);
 const toggle=(on:boolean)=>{
  if(!on){pause();return;}
  if(!base.current||!isOwner())return;
  try{
   if(!navigator.locks)throw Error();
   setBackgroundPreference(localStorage,{uid,...base.current});
   failures.current=0;watchFailures.current=0;cooldown.current=0;setPausedNotice('');activeRef.current=true;setActive(true);
  }catch{pause();setNotice('Background sync isn’t available in this browser. You can still review and copy manually.');}
 };
 const localBackup=()=>encodeDeviceBackup(readDeviceBackup(localStorage,uid));
 const status=(text:string)=>{if(mounted.current)setNotice(text);};
 const prepare=useCallback(async()=>{
  const local=read(uid,localStorage),cloud=await loadWorkspace(uid);
  if(!isOwner())throw Error('Sign in again to continue.');
  const {rows,conflicts}=mergeTravelWorkspaces(base.current?.rows??null,local,cloud.rows);
  return {local,cloud,merged:rows,conflicts};
 },[uid,isOwner]);
 const persist=useCallback(async (plan:Review,next:WorkspaceRow[],applyHere:()=>boolean=()=>true)=>{
  if(!isOwner()||!sameWorkspace(plan.local,read(uid,localStorage)))throw Error('Your cloud workspace changed before saving. Review this device again.');
  assertWorkspaceJourneyCapacity(plan.cloud.rows,next);
  const version=await writeWorkspace(uid,plan.cloud,next);
  if(!isOwner())return;
  if(!sameWorkspace(plan.local,read(uid,localStorage))){
   // Do not apply remote data over changes typed in while the request was in flight.
   base.current=null;pause();setReview(null);
   setNotice('The cloud workspace was saved. This device changed while saving; review again before copying anything back.');
   return;
  }
  if(!sameWorkspace(plan.local,next)){
   if(!applyHere())return; // Retry this incoming copy when the page is visible again.
   replaceTravelWorkspace(localStorage,next,uid,accommodationWorkspaceEnabled,plan.cloud.rows);
   window.dispatchEvent(new Event(tripStaysChanged));
   window.dispatchEvent(new Event(workspaceApplied));
   window.dispatchEvent(new Event(itinerariesChanged));
   window.dispatchEvent(new Event(lifecycleEvent));
  }
  base.current={...version,rows:next};
  setRemoteVersion(old=>old&&old.revision>version.revision?old:version);setLastSyncAt(Date.now());
  if(activeRef.current&&readBackgroundPreference(localStorage)?.uid===uid){
   try{setBackgroundPreference(localStorage,{uid,...base.current});}catch{pause();}
  }
 },[uid,isOwner,pause]);
 const watch=foreground&&(active||Boolean(opened&&portal));
 useEffect(()=>{
  if(!watch)return;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const failed=(error?:unknown)=>{
   setRemoteVersion(null);
   const failure=backgroundFailure(error);
   if(failure!=='retry'){
    pause();
    const message=failure==='quota'?'Cloud sync reached its quota. Your records remain on this device.':'Cloud workspace could not connect. Local travel data remains on this device.';
    setNotice(message);setPausedNotice(message);return;
   }
   setNotice('Cloud workspace could not connect. Local travel data remains on this device.');
   watchFailures.current+=1;
   timer=setTimeout(()=>setWatchRetry(n=>n+1),backgroundDelay(watchFailures.current));
  };
  try{
   const stop=watchWorkspaceRevision(uid,version=>{
    if(!isOwner())return;
    watchFailures.current=0;setRemoteVersion(version);
    const shared=activeRef.current?remembered(uid):null;
    if(shared&&workspaceVersionReset(shared,version)){
     pause();base.current=null;setReview(null);
     const line='The cloud workspace was removed or reset. Your device records were kept. Review before creating another copy.';
     setNotice(line);setPausedNotice(line);return;
    }
    setNotice(old=>old.startsWith('Cloud workspace could not connect.')?'':old);
   },failed);
   return()=>{stop();if(timer)clearTimeout(timer);};
  }catch{failed();return()=>{if(timer)clearTimeout(timer);};}
 },[watch,watchRetry,uid,pause,isOwner]);
 const remote=useRef<WorkspaceVersion|null>(null);remote.current=remoteVersion;
 useEffect(()=>{
  if(!active||disabled||erase||review||!foreground)return;
  let dead=false,timer:ReturnType<typeof setTimeout>|undefined;
  const eligible=()=>!dead&&activeRef.current&&isOwner()&&navigator.onLine!==false&&
   document.visibilityState==='visible'&&readBackgroundPreference(localStorage)?.uid===uid;
  const schedule=(after=1000)=>{if(timer)clearTimeout(timer);timer=setTimeout(()=>void auto(),Math.max(after,cooldown.current-Date.now()));};
  const auto=async()=>{
   if(!eligible()||!base.current||remote.current===null)return;
   if(running.current){schedule();return;}
   running.current=true;
   try{
    const result=await withWorkspaceLock(async()=>{
     if(!eligible()||!base.current)return true;
     // A second tab may have synchronized while this tab was waiting.
     const shared=remembered(uid);
     if(!shared){pause();return true;}
     base.current=shared;
     if(remote.current&&sameWorkspaceVersion(remote.current,shared)&&sameWorkspace(read(uid,localStorage),shared.rows))return true;
     if(!reserveBackgroundPass(localStorage)){
      pause();const line='Background sync reached this browser’s daily safety limit. Your records are kept; use manual review or re-enable tomorrow.';setNotice(line);setPausedNotice(line);return true;
     }
     const plan=await prepare();
     if(!eligible())return true;
     if(workspaceVersionReset(shared,{revision:plan.cloud.revision,headStamp:workspaceHeadStamp(plan.cloud.updatedAt)})){
      pause();setReview(null);base.current=null;
      const line='The cloud workspace was removed or reset. Your device records were kept. Review before creating another copy.';setNotice(line);setPausedNotice(line);return true;
     }
     const next=lookup(plan.merged);
     const removesExisting=plan.local.some(row=>!next.has(row.id))||plan.cloud.rows.some(row=>!next.has(row.id));
     if(plan.conflicts.length||removesExisting){
      pause();setChoices({});setReview(plan);
      const line='Sync paused. Review conflicting edits or removals. Nothing was applied.';setNotice(line);setPausedNotice(line);return true;
     }
     await persist(plan,plan.merged,eligible);
     return true;
    },true);
    if(result===undefined){if(!navigator.locks){pause();return;}if(eligible())schedule(3000);return;}
    failures.current=0;cooldown.current=0;setNotice(old=>old.startsWith('Background sync is waiting')?'':old);
   }catch(error){
    if(!eligible())return;
    const reason=backgroundFailure(error);
    if(reason==='retry'){
     failures.current+=1;cooldown.current=Date.now()+backgroundDelay(failures.current);
     setNotice('Background sync is waiting to reconnect. Edits remain on this device.');schedule();
    }else{
     pause();const line=reason==='quota'?'Cloud sync reached its quota. Your records remain here; review and re-enable when available.':human(error);setNotice(line);setPausedNotice(line);
    }
   }finally{running.current=false;}
  };
  wake.current=schedule;
  const onChange=()=>schedule();
  const onStorage=(event:StorageEvent)=>{
   let key:string|null|undefined;try{key=localStorage.eventKey(event.key);}catch{return;}
   if(key===undefined)return;
   if(key===backgroundPreferenceKey&&readBackgroundPreference(localStorage)?.uid!==uid){pause();return;}
   onChange();
  };
  const events=['online','focus','pageshow','popstate','hashchange',deviceTravelDataChanged,itinerariesChanged,lifecycleEvent,tripStaysChanged];
  schedule();
  for(const event of events)window.addEventListener(event,onChange);
  window.addEventListener('storage',onStorage);
  document.addEventListener('visibilitychange',onChange);
  return()=>{dead=true;wake.current=()=>{};if(timer)clearTimeout(timer);
   for(const event of events)window.removeEventListener(event,onChange);
   window.removeEventListener('storage',onStorage);document.removeEventListener('visibilitychange',onChange);
  };
 },[active,disabled,erase,review,foreground,isOwner,pause,prepare,persist,uid]);
 useEffect(()=>{wake.current();},[routeKey,remoteVersion]);
 useEffect(()=>{window.addEventListener(pauseEvent,pause);return()=>window.removeEventListener(pauseEvent,pause);},[pause]);
 async function run(task:()=>Promise<void>){
  if(disabled||!portal||running.current)return;
  running.current=true;setBusy(true);status('');
  try{await withWorkspaceLock(task);}catch(error){status(human(error));}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 function resolved(plan:Review){
  const l=lookup(plan.local),r=lookup(plan.cloud.rows);
  return [...plan.merged,...plan.conflicts.flatMap(c=>[c.id,...(c.related??[])].flatMap(id=>{const item=(choices[c.id]==='local'?l:r).get(id);return item?[item]:[];}))];
 }
 function saveReview(){
  if(!review||review.conflicts.some(c=>!choices[c.id]))return;
  void run(async()=>{
   const next=resolved(review);
   const incoming=lookup(next);
   if(replacesExisting(review.local,incoming)&&exported!==localBackup()){
    status('Download a fresh device copy first so you can recover any earlier version. Nothing has changed.');return;
   }
   await persist(review,next);setReview(null);setExported('');setPausedNotice('');
   if(base.current&&sameWorkspace(base.current.rows,read(uid,localStorage)))status('Workspace saved. Other connected devices can get the update.');
  });
 }
 function eraseData(){
  if(!erase||phrase!==(erase==='account'?'DELETE ACCOUNT':'DELETE CLOUD COPIES')||erase==='account'&&(!recovery||!recoveryAcknowledged))return;
  const mode=erase,secret=password;setPassword('');
  void run(async()=>{
   const user=auth?.currentUser;
   if(!user?.email||!isOwner())return;
   if(mode==='account'&&!navigator.locks){status('Use a browser with cross-tab storage protection to delete this account safely. No cloud data was removed.');return;}
   if(mode==='account'&&recoveryNow()!==recovery){setRecovery('');setRecoveryAcknowledged(false);status('Your private records changed. Download and confirm a fresh recovery file before deleting the account.');return;}
   await reauthenticateWithCredential(user,EmailAuthProvider.credential(user.email,secret));
   if(!isOwner())return;
   if(mode==='account'&&recoveryNow()!==recovery){setRecovery('');setRecoveryAcknowledged(false);status('Your private records changed. Download and confirm a fresh recovery file before deleting the account.');return;}
   let release:()=>void=()=>{};
   if(mode==='account'){
    pause();
    if(recoveryNow()!==recovery){setRecovery('');setRecoveryAcknowledged(false);status('Your private records changed. Prepare a fresh recovery file.');return;}
    release=beginAccountErasureFreeze(window.localStorage,localStorage,crypto.randomUUID());
   }
   try{
   await eraseAccountCloudData(uid);
   base.current=clear();if(mode!=='account')pause();setReview(null);
   if(mode==='account'){
    if(!isOwner())return;
    if(recoveryNow()!==recovery){setRecovery('');setRecoveryAcknowledged(false);status('Cloud copies were removed, but local records changed. Your sign-in is retained. Export fresh recovery before deleting it.');return;}
    try{await deleteUser(user);setErase(null);setPhrase('');setRecovery('');setRecoveryAcknowledged(false);}catch{status('Your WanderWhiz cloud copies were removed, but sign-in could not be deleted. Sign in again and retry.');}
   }else {setErase(null);setPhrase('');status('WanderWhiz cloud copies deleted. Data in this browser was left in place.');}
   }finally{release();}
  });
 }
 const off=disabled||busy||!!erase;
 const conflicting=conflictIds(review?.conflicts??[]);
 const conflictLabel=(c:WorkspaceConflict)=>c.related?.some(id=>id.startsWith('progress_'))
  ?c.related.some(id=>id.startsWith('stay_'))?'trip, accommodation and progress':'trip and progress'
  :c.related?.length?'trip and accommodation':noun[c.kind];
 const versionBrief=(c:WorkspaceConflict,rows:WorkspaceRow[])=>[c.id,...(c.related??[])].map(id=>brief(rows.find(r=>r.id===id))).join(' · ');
 const changes=review?[
  ...describedReplacements(review.local.filter(row=>!conflicting.has(row.id)),lookup(review.merged)).map(item=>({...item,scope:'This device'})),
  ...describedReplacements(review.cloud.rows.filter(row=>!conflicting.has(row.id)),lookup(review.merged)).map(item=>({...item,scope:'Cloud'})),
 ]:[];
 return portal?createPortal(<section className="ww-trip-panel ww-account-workspace" aria-label="Travel workspace">
  <h3>Sync trip edits, favorites and spending</h3>
  <p className="ww-small">Optional. Keep trip plans, spending, budgets, favorites and trip progress{accommodationWorkspaceEnabled?' and accommodation':''} in your verified account. Live location, chats and sign-in information aren’t uploaded. Your other cloud backups remain separate.</p>
  {!accommodationWorkspaceEnabled&&<p className="ww-small">Automatic accommodation sync is not enabled in this environment. Your accommodation stays in its account-scoped browser copy and is included in the regular downloadable device copy.</p>}
  <p className="ww-account-sync-state" role="status"><strong>{review?'Review changes needed':pausedNotice?'Sync paused':active?(foreground?'Automatic sync enabled':'Automatic sync waiting for connection'):'Automatic sync off'}</strong>
   {lastSyncAt!==null&&<small>Last completed sync here: <time dateTime={new Date(lastSyncAt).toISOString()}>{new Date(lastSyncAt).toLocaleString()}</time></small>}</p>
  {!opened?<button type="button" className="ww-secondary" disabled={disabled} onClick={()=>setOpened(true)}>Open workspace</button>:<>
   {remoteRevision!==null&&<p className="ww-small" role="status">{remoteRevision?('Account workspace version '+remoteRevision):'No travel records have been saved to this workspace yet.'}</p>}
   <button type="button" className="ww-secondary" disabled={off} onClick={()=>void run(async()=>{pause();setChoices({});setReview(await prepare());})}>Review device and cloud</button>{' '}
   {base.current&&<label><input type="checkbox" checked={active} disabled={off||!!review} onChange={e=>toggle(e.target.checked)}/> Sync new records and conflict-free edits while WanderWhiz is open</label>}
   {review&&<div className="ww-panel" role="group" aria-label="Review workspace changes">
    <h4>Review this device and the cloud</h4>
    <p>This device: {review.local.length} records. Cloud: {review.cloud.rows.length} records. Nothing changes until you confirm.</p>
    {review.local.length>0&&<p className="ww-small">If this browser is shared, check that these device records belong to you before confirming. Cloud records are private to your signed-in account.</p>}
    {changes.length>0&&<ul aria-label="Updates to existing records">{changes.map(change=><li key={change.scope+':'+change.id}>
     {change.scope}: {change.after===null?'Remove':'Replace'} {change.label} ({change.before}){change.after!==null&&' with '+change.after}.
    </li>)}</ul>}
    {review.conflicts.map((c,i)=><label key={c.id}>Choose a version for {conflictLabel(c)} {i+1}<small>This device: {versionBrief(c,review.local)} · Cloud: {versionBrief(c,review.cloud.rows)}</small><select value={choices[c.id]??''} disabled={off} onChange={e=>{const v=e.target.value;if(v==='local'||v==='cloud')setChoices(old=>({...old,[c.id]:v}));}}>
      <option value="" disabled>Choose a version</option>
      <option value="local">Keep this device’s version{review.local.some(r=>r.id===c.id)?'':' (remove record)'}</option>
      <option value="cloud">Keep the cloud version{review.cloud.rows.some(r=>r.id===c.id)?'':' (remove record)'}</option>
    </select></label>)}
    <button type="button" className="ww-secondary" disabled={off} onClick={()=>void run(async()=>{
     const copy=localBackup();download(copy,'wanderwhiz-workspace-device-copy.json');setExported(copy);status('Device copy downloaded. Keep it private.');
    })}>Download a device copy</button>{' '}
    <button type="button" className="ww-link-button" disabled={off||review.conflicts.some(c=>!choices[c.id])} onClick={saveReview}>Confirm workspace changes</button>{' '}
    <button type="button" className="ww-secondary" disabled={off} onClick={()=>setReview(null)}>Cancel</button>
   </div>}
   <details className="ww-account-data"><summary>Manage account data</summary>
    <p>Export or remove the cloud data tied to this account. Removing cloud data does not erase files saved on other devices.</p>
    <button type="button" className="ww-secondary" disabled={off} onClick={()=>void run(async()=>{
     const cloud=await loadWorkspace(uid);if(!isOwner())return;
     download(encodeDeviceBackup(backupFromWorkspace(cloud.rows)),'wanderwhiz-account-workspace.json');status('Workspace downloaded. Keep it private.');
    })}>Download workspace data</button>{' '}
    {pendingErasure&&<button type="button" className="ww-secondary" disabled={busy||disabled} onClick={()=>void run(async()=>{if(!navigator.locks)throw Error('Could not recover deletion review in this browser.');recoverAccountErasureFreeze(window.localStorage,localStorage);status('Interrupted local deletion lock recovered. Review any cloud changes before trying again.');})}>Recover interrupted deletion review</button>}
    <div className="ww-backup-danger-zone"><h4>Remove account data</h4><button type="button" className="ww-secondary ww-backup-danger" disabled={off} onClick={()=>{pause();setReview(null);setPhrase('');setErase('cloud');}}>Delete cloud copies</button>{' '}
    <button type="button" className="ww-secondary ww-backup-danger" disabled={off} onClick={()=>{pause();setReview(null);setPhrase('');setRecovery('');setRecoveryAcknowledged(false);setErase('account');}}>Delete account and cloud copies</button></div>
    {erase&&<div className="ww-panel" role="group" aria-label="Confirm account data deletion">
     <p>This removes the account’s cloud workspace and both kinds of cloud backup. Local device records and downloaded files stay in place.</p>
     {erase==='account'&&<><p>Your WanderWhiz sign-in will also be removed. Account-local records will no longer be accessible through sign-in. Download a private recovery file including local drafts and archived originals first; guest restoration requires separate confirmation.</p>
      <button type="button" className="ww-secondary" disabled={busy} onClick={exportRecovery}>Download private recovery before account deletion</button>
      {recovery&&<label><input type="checkbox" checked={recoveryAcknowledged} onChange={e=>setRecoveryAcknowledged(e.target.checked)}/> I have saved the private recovery file and understand account deletion does not transfer records to guest mode.</label>}</>}
     <label>Type {erase==='account'?'DELETE ACCOUNT':'DELETE CLOUD COPIES'}<input value={phrase} onChange={e=>setPhrase(e.target.value)}/></label>
     <label>Account password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
     <button type="button" disabled={busy||disabled||!password||erase==='account'&&(!recovery||!recoveryAcknowledged)||phrase!==(erase==='account'?'DELETE ACCOUNT':'DELETE CLOUD COPIES')} onClick={eraseData}>Confirm deletion</button>{' '}
     <button type="button" className="ww-secondary" disabled={busy} onClick={()=>{setPassword('');setPhrase('');setRecovery('');setRecoveryAcknowledged(false);setErase(null);}}>Cancel</button>
    </div>}
   </details>
  </>}
  {notice&&<p role="status">{notice}</p>}
 </section>,portal):pausedNotice?<p className="ww-small" role="status">{pausedNotice} <Link to="/trip#trip-sync">Open Account / Sync</Link></p>:null;
}
