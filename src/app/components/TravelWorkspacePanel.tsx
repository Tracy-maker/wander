import React,{useCallback,useEffect,useRef,useState} from 'react';
import {deleteUser,EmailAuthProvider,reauthenticateWithCredential} from 'firebase/auth';
import {auth} from '../../firebase';
import {itinerariesChanged} from '../../utils/pipItinerary.mjs';
import {lifecycleEvent} from '../../utils/tripLifecycle.mjs';
import {encodeDeviceBackup,readDeviceBackup} from '../../utils/deviceBackup.mjs';
import {backupFromWorkspace,deviceTravelDataChanged,equalRows,mergeTravelWorkspaces,replaceTravelWorkspace,sameWorkspace,workspaceApplied,workspaceFromBackup} from '../../utils/travelWorkspace';
import {eraseAccountCloudData,loadWorkspace,watchWorkspaceRevision,writeWorkspace} from '../../utils/travelWorkspaceFirebase';
import type {WorkspaceRow,WorkspaceConflict} from '../../utils/travelWorkspace';
import type {CloudWorkspace} from '../../utils/travelWorkspaceFirebase';

type Props={uid:string;disabled:boolean};
type Review={cloud:CloudWorkspace;local:WorkspaceRow[];merged:WorkspaceRow[];conflicts:WorkspaceConflict[]};
const noun={trip:'trip plan',favorite:'favorite',expense:'expense',budget:'budget',day:'day',progress:'trip progress'};
const read=()=>workspaceFromBackup(readDeviceBackup(window.localStorage));
const clear=()=>({revision:0,rows:[]});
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
 if(row.kind==='expense')return [value.name,value.day,typeof value.amount==='number'?String(value.currency??'')+' '+value.amount:null].filter(v=>typeof v==='string').join(' · ');
 if(row.kind==='budget'&&typeof value.amount==='number'&&typeof value.currency==='string')return value.currency+' '+value.amount;
 if(row.kind==='trip')return [value.name,value.startDate].filter(v=>typeof v==='string').join(' · ');
 if(row.kind==='favorite'&&typeof value.name==='string')return value.name;
 if(row.kind==='progress'&&typeof value.stage==='string')return 'Status: '+value.stage;
 return 'Saved '+noun[row.kind];
}
function human(error:unknown){
 const value=error instanceof Error?error.message:'';
 return /^(Your cloud workspace changed|This device has too many|These changes are too large|The cloud workspace|Could not apply|Could not finish applying|A saved record|This backup is too large)/.test(value)?
   value:'Could not complete this workspace action. Review your local data and try again.';
}

export default function TravelWorkspacePanel({uid,disabled}:Props){
 const [opened,setOpened]=useState(false),[active,setActive]=useState(false),[busy,setBusy]=useState(false);
 const [remoteRevision,setRemoteRevision]=useState<number|null>(null),[notice,setNotice]=useState(''),[review,setReview]=useState<Review|null>(null);
 const [choices,setChoices]=useState<Record<string,'local'|'cloud'>>({}),[exported,setExported]=useState('');
 const [erase,setErase]=useState<'cloud'|'account'|null>(null),[phrase,setPhrase]=useState(''),[password,setPassword]=useState('');
 const base=useRef<Pick<CloudWorkspace,'revision'|'rows'>|null>(null),running=useRef(false),mounted=useRef(true);
 const isOwner=useCallback(()=>mounted.current&&auth?.currentUser?.uid===uid&&auth.currentUser.emailVerified,[uid]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const localBackup=()=>encodeDeviceBackup(readDeviceBackup(localStorage));
 const status=(text:string)=>{if(mounted.current)setNotice(text);};
 const prepare=useCallback(async()=>{
  const local=read(),cloud=await loadWorkspace(uid);
  if(!isOwner())throw Error('Sign in again to continue.');
  const {rows,conflicts}=mergeTravelWorkspaces(base.current?.rows??null,local,cloud.rows);
  return {local,cloud,merged:rows,conflicts};
 },[uid,isOwner]);
 const persist=useCallback(async (plan:Review,next:WorkspaceRow[],applyHere:()=>boolean=()=>true)=>{
  if(!isOwner()||!sameWorkspace(plan.local,read()))throw Error('Your cloud workspace changed before saving. Review this device again.');
  backupFromWorkspace(next);
  const revision=await writeWorkspace(uid,plan.cloud,next);
  if(!isOwner())return;
  if(!applyHere()||!sameWorkspace(plan.local,read())){
   // Do not apply remote data over changes typed in while the request was in flight.
   base.current=null;setActive(false);setReview(null);
   setNotice('The cloud workspace was saved. This device changed while saving; review again before copying anything back.');
   return;
  }
  if(!sameWorkspace(plan.local,next)){
   replaceTravelWorkspace(localStorage,next);
   window.dispatchEvent(new Event(workspaceApplied));
   window.dispatchEvent(new Event(itinerariesChanged));
   window.dispatchEvent(new Event(lifecycleEvent));
  }
  base.current={revision,rows:next};setRemoteRevision(revision);
 },[uid,isOwner]);
 useEffect(()=>{
  if(!opened)return;
  try{return watchWorkspaceRevision(uid,setRemoteRevision,()=>setNotice('Cloud workspace could not connect. Local travel data remains on this device.'));}
  catch{setNotice('Sign in again before opening the cloud workspace.');}
 },[opened,uid]);
 useEffect(()=>{
  if(!opened||!active||disabled||erase||review)return;
  let dead=false;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const eligible=()=>!dead&&navigator.onLine!==false&&window.location.hash==='#trip-sync'&&document.visibilityState==='visible';
  const auto=async()=>{
   if(running.current||!eligible()||!base.current)return;
   running.current=true;
   try{
    const plan=await prepare();
    if(!eligible()||!isOwner())return;
    if(plan.cloud.revision===0&&base.current!.revision>0){setActive(false);setReview(null);base.current=null;setNotice('The cloud workspace was removed. Your device records were kept. Review before creating another copy.');return;}
    const next=lookup(plan.merged);
    // An opted-in device can accept a one-sided edit against the last shared
    // revision. Never auto-delete or choose between competing versions.
    const removesExisting=plan.local.some(row=>!next.has(row.id))||plan.cloud.rows.some(row=>!next.has(row.id));
    if(plan.conflicts.length||removesExisting){
     setActive(false);setChoices({});setReview(plan);
     setNotice('Sync paused. Review conflicting edits or removals. Nothing was applied.');return;
    }
    await persist(plan,plan.merged,eligible);
   }catch(error){if(!dead){setActive(false);setNotice(human(error));}}
   finally{running.current=false;}
  };
  const schedule=()=>{if(timer)clearTimeout(timer);timer=setTimeout(()=>void auto(),750);};
  if(base.current&&remoteRevision!==base.current.revision)schedule();
  for(const event of ['online','storage',deviceTravelDataChanged,itinerariesChanged,lifecycleEvent,'hashchange'])window.addEventListener(event,schedule);
  document.addEventListener('visibilitychange',schedule);
  return()=>{dead=true;if(timer)clearTimeout(timer);for(const event of ['online','storage',deviceTravelDataChanged,itinerariesChanged,lifecycleEvent,'hashchange'])window.removeEventListener(event,schedule);document.removeEventListener('visibilitychange',schedule);};
 },[opened,active,disabled,erase,review,remoteRevision,isOwner,prepare,persist]);
 async function run(task:()=>Promise<void>){
  if(disabled||running.current)return;
  running.current=true;setBusy(true);status('');
  try{await task();}catch(error){status(human(error));}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 function resolved(plan:Review){
  const l=lookup(plan.local),r=lookup(plan.cloud.rows);
  return [...plan.merged,...plan.conflicts.flatMap(c=>{const item=(choices[c.id]==='local'?l:r).get(c.id);return item?[item]:[];})];
 }
 function saveReview(){
  if(!review||review.conflicts.some(c=>!choices[c.id]))return;
  void run(async()=>{
   const next=resolved(review);
   const incoming=lookup(next);
   if(replacesExisting(review.local,incoming)&&exported!==localBackup()){
    status('Download a fresh device copy first so you can recover any earlier version. Nothing has changed.');return;
   }
   await persist(review,next);setReview(null);setExported('');
   if(base.current&&sameWorkspace(base.current.rows,read()))status('Workspace saved. Other connected devices can get the update.');
  });
 }
 function eraseData(){
  if(!erase||phrase!==(erase==='account'?'DELETE ACCOUNT':'DELETE CLOUD COPIES'))return;
  const mode=erase,secret=password;setPassword('');
  void run(async()=>{
   const user=auth?.currentUser;
   if(!user?.email||!isOwner())return;
   await reauthenticateWithCredential(user,EmailAuthProvider.credential(user.email,secret));
   if(!isOwner())return;
   await eraseAccountCloudData(uid);
   base.current=clear();setActive(false);setReview(null);setErase(null);setPhrase('');
   if(mode==='account'){
    try{await deleteUser(user);}catch{status('Your WanderWhiz cloud copies were removed, but sign-in could not be deleted. Sign in again and retry.');}
   }else status('WanderWhiz cloud copies deleted. Data in this browser was left in place.');
  });
 }
 const off=disabled||busy||!!erase;
 const changes=review?[
  ...describedReplacements(review.local.filter(row=>!review.conflicts.some(c=>c.id===row.id)),lookup(review.merged)).map(item=>({...item,scope:'This device'})),
  ...describedReplacements(review.cloud.rows.filter(row=>!review.conflicts.some(c=>c.id===row.id)),lookup(review.merged)).map(item=>({...item,scope:'Cloud'})),
 ]:[];
 return <section className="ww-trip-panel" aria-label="Travel workspace">
  <h3>Sync trip edits, favorites and spending</h3>
  <p className="ww-small">Optional. Keep trip plans, spending, budgets, favorites and trip progress in your verified account. Live location, chats and sign-in information aren’t uploaded. Your other cloud backups remain separate.</p>
  {!opened?<button type="button" className="ww-secondary" disabled={disabled} onClick={()=>setOpened(true)}>Open workspace</button>:<>
   {remoteRevision!==null&&<p className="ww-small" role="status">{remoteRevision?('Account workspace version '+remoteRevision):'No travel records have been saved to this workspace yet.'}</p>}
   <button type="button" className="ww-secondary" disabled={off} onClick={()=>void run(async()=>{setActive(false);setChoices({});setReview(await prepare());})}>Review device and cloud</button>{' '}
   {base.current&&<label><input type="checkbox" checked={active} disabled={off||!!review} onChange={e=>setActive(e.target.checked)}/> Sync new records and conflict-free edits while this panel is open</label>}
   {review&&<div className="ww-panel" role="group" aria-label="Review workspace changes">
    <h4>Review this device and the cloud</h4>
    <p>This device: {review.local.length} records. Cloud: {review.cloud.rows.length} records. Nothing changes until you confirm.</p>
    {changes.length>0&&<ul aria-label="Updates to existing records">{changes.map(change=><li key={change.scope+':'+change.id}>
     {change.scope}: {change.after===null?'Remove':'Replace'} {change.label} ({change.before}){change.after!==null&&' with '+change.after}.
    </li>)}</ul>}
    {review.conflicts.map((c,i)=><label key={c.id}>Choose a version for {noun[c.kind]} {i+1}<small>This device: {brief(review.local.find(r=>r.id===c.id))} · Cloud: {brief(review.cloud.rows.find(r=>r.id===c.id))}</small><select value={choices[c.id]??''} disabled={off} onChange={e=>{const v=e.target.value;if(v==='local'||v==='cloud')setChoices(old=>({...old,[c.id]:v}));}}>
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
   <details><summary>Manage account data</summary>
    <p>Export or remove the cloud data tied to this account. Removing cloud data does not erase files saved on other devices.</p>
    <button type="button" className="ww-secondary" disabled={off} onClick={()=>void run(async()=>{
     const cloud=await loadWorkspace(uid);if(!isOwner())return;
     download(encodeDeviceBackup(backupFromWorkspace(cloud.rows)),'wanderwhiz-account-workspace.json');status('Workspace downloaded. Keep it private.');
    })}>Download workspace data</button>{' '}
    <button type="button" className="ww-secondary" disabled={off} onClick={()=>{setActive(false);setReview(null);setPhrase('');setErase('cloud');}}>Delete cloud copies</button>{' '}
    <button type="button" className="ww-secondary" disabled={off} onClick={()=>{setActive(false);setReview(null);setPhrase('');setErase('account');}}>Delete account and cloud copies</button>
    {erase&&<div className="ww-panel" role="group" aria-label="Confirm account data deletion">
     <p>This removes the account’s cloud workspace and both kinds of cloud backup. Local device records and downloaded files stay in place.</p>
     {erase==='account'&&<p>Your WanderWhiz sign-in will also be removed. You can still plan as a guest.</p>}
     <label>Type {erase==='account'?'DELETE ACCOUNT':'DELETE CLOUD COPIES'}<input value={phrase} onChange={e=>setPhrase(e.target.value)}/></label>
     <label>Account password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
     <button type="button" disabled={busy||disabled||!password||phrase!==(erase==='account'?'DELETE ACCOUNT':'DELETE CLOUD COPIES')} onClick={eraseData}>Confirm deletion</button>{' '}
     <button type="button" className="ww-secondary" disabled={busy} onClick={()=>{setPassword('');setPhrase('');setErase(null);}}>Cancel</button>
    </div>}
   </details>
  </>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
