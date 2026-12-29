import LegacyDeviceWorkspaceImport from './LegacyDeviceWorkspaceImport';
import {revokeDepartingWorkspaceSync,workspaceIdentity,workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {ActionButton} from '../design/ActionButton';
import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {createUserWithEmailAndPassword,onIdTokenChanged,reload,sendEmailVerification,sendPasswordResetEmail,signInWithEmailAndPassword,signOut} from 'firebase/auth';
import {doc,getFirestore,onSnapshot,runTransaction} from 'firebase/firestore';
import app,{auth} from '../../firebase';
import DeviceBackup from './DeviceBackup';
import {withWorkspaceLock,workspaceManualRestore} from '../../utils/workspaceSyncPolicy';
import {WorkspaceSyncSlot} from './WorkspaceSyncGate';
import {inspectTripCopy,readCloudTrips,saveTripToDevice,setCloudTrip} from '../../utils/tripSync.mjs';

import type { FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {readItineraries,type SavedItinerary} from '../../utils/pipItinerary.mjs';
import type { CloudTrips } from '../../utils/tripSync.mjs';
type SyncKind = 'upload' | 'download' | 'remove';
type SyncMode = 'sign-in' | 'create' | 'reset';
type SyncAction = {kind:'download'|'upload';id:string;revision:number;localCopy:string|null}|{kind:'remove';id:string;revision:number};
const canUseCloud=(token:Awaited<ReturnType<User['getIdTokenResult']>>)=>token.signInProvider==='password'&&token.claims.email_verified===true;
type TripSyncProps = {itineraries: SavedItinerary[]; signInRequest: string};
const accountDoc = (uid: string) => doc(getFirestore(app!),'wanderTripSync',uid);
// Account identity changes remount the view, including the registration form.
// Carry only the non-sensitive enrollment status to the correct account.
const enrollmentNotices=new Map<string,string>();
const enrollmentEvent='wander-enrollment-notice';
function enrollNotice(uid:string,message:string){enrollmentNotices.set(uid,message);window.dispatchEvent(new Event(enrollmentEvent));}

export default function TripSync(props:TripSyncProps){
 if(workspaceIdentity().temporary)return <section className="ww-panel ww-trip-panel" aria-label="Trip sync"><h2>Account / Sync unavailable in temporary workspace</h2><p>New trips are kept separately on this browser. Export temporary records in Data Privacy before reviewing them in your usual workspace.</p><Link to="/privacy">Open local recovery options</Link></section>;
 return <VerifiedTripSync {...props}/>;
}
function VerifiedTripSync({itineraries,signInRequest}: TripSyncProps) {
 const localStorage=workspaceLocalStorage();
 const [user,setUser]=useState<User | null>(null),[ready,setReady]=useState(false),[cloud,setCloud]=useState<(CloudTrips & { uid: string }) | null>(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[action,setAction]=useState<SyncAction | null>(null);
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[mode,setMode]=useState<SyncMode | null>(()=>signInRequest?'sign-in':null);
 const emailField=useRef<HTMLInputElement>(null),openSignIn=useRef<HTMLButtonElement>(null);
 const focusOnModeChange=useRef(false);
 const changeForm=(next:SyncMode|null)=>{focusOnModeChange.current=true;setMode(next);};
 useEffect(()=>{
  if(!focusOnModeChange.current)return;
  focusOnModeChange.current=false;
  (mode?emailField.current:openSignIn.current)?.focus();
 },[mode]);
 const [verifiedUid,setVerifiedUid]=useState<string|null>(null);
 const verified=Boolean(user&&verifiedUid===user.uid);
 const [online,setOnline]=useState(()=>navigator.onLine!==false);
 const [check,setCheck]=useState<{uid:string;time?:number;failed?:true}|null>(null);
 useEffect(()=>{
  const update=()=>setOnline(navigator.onLine!==false);
  window.addEventListener('offline',update);window.addEventListener('online',update);
  return()=>{window.removeEventListener('offline',update);window.removeEventListener('online',update);};
 },[]);
 useEffect(()=>{if(signInRequest)setMode(current=>current||'sign-in');},[signInRequest]);
 useEffect(()=>{
  if(!auth)return;
  const firebaseAuth=auth;
  let generation=0;
  const unsubscribe=onIdTokenChanged(firebaseAuth,value=>{
   const sequence=++generation;
   const current=value?.providerData?.some(p=>p.providerId==='password')?value:null;
   setUser(current);
   if(current) {const notice=enrollmentNotices.get(current.uid);if(notice)setNotice(notice);if(current.emailVerified)enrollmentNotices.delete(current.uid);}
   setVerifiedUid(previous=>current?.emailVerified&&current.uid===previous?previous:null);
   setCloud(old=>old?.uid===current?.uid?old:null);setCheck(old=>old?.uid===current?.uid?old:null);setAction(null);setReady(true);
   if(!current?.emailVerified)return;
   // reload() can publish newer profile fields while Firestore still sees the
   // old token. Only expose cloud tools once the token has the rule's claim.
   const same=()=>sequence===generation&&firebaseAuth.currentUser?.uid===current.uid;
   current.getIdTokenResult().then(token=>{if(same())setVerifiedUid(canUseCloud(token)?current.uid:null);})
    .catch(()=>{if(same())setVerifiedUid(null);});
  },()=>{++generation;setVerifiedUid(null);setReady(true);setNotice('Sign-in is unavailable. Your trips are still on this device.');});
  return ()=>{++generation;unsubscribe();};
 },[]);
 useEffect(()=>{
  if(!user)return;const read=()=>{const message=enrollmentNotices.get(user.uid);if(auth?.currentUser?.uid===user.uid&&message)setNotice(message);};read();window.addEventListener(enrollmentEvent,read);return()=>window.removeEventListener(enrollmentEvent,read);
 },[user?.uid]);
 useEffect(()=>{
  if(!user||!verified)return;
  const uid=user.uid;
  return onSnapshot(accountDoc(uid),{includeMetadataChanges:true},snapshot=>{
   if(auth?.currentUser?.uid!==uid||snapshot.metadata.fromCache)return;
   try{setCloud({...readCloudTrips(snapshot.data()),uid});if(!snapshot.metadata.hasPendingWrites)setCheck({uid,time:Date.now()});}
   catch{setCloud(null);setCheck(old=>({uid,time:old?.uid===uid?old.time:undefined,failed:true}));setNotice('Could not read your cloud trips. Your local trips haven’t changed.');}
  },()=>{if(auth?.currentUser?.uid!==uid)return;setCloud(null);setCheck(old=>({uid,time:old?.uid===uid?old.time:undefined,failed:true}));setNotice('Could not connect to trip sync. Your local trips haven’t changed.');});
 },[user,verified]);
 async function login(e: FormEvent<HTMLFormElement>){
  e.preventDefault();
  const address=email.trim();
  if(!address)return;
  setBusy(true);setNotice('');
  try{
   if(mode==='reset'){
    // Do not disclose whether this address has an account.
    try{await sendPasswordResetEmail(auth!,address);}
    catch(err){const code=typeof err==='object'&&err!==null&&'code' in err?err.code:undefined;if(code!=='auth/user-not-found'&&code!=='auth/invalid-credential')throw err;}
    setMode('sign-in');setNotice('If this address has an account, look for a password reset email.');
   }else if(mode==='create'){
    const {user: created}=await createUserWithEmailAndPassword(auth!,address,password);
    setMode(null);
    try{if(auth?.currentUser?.uid!==created.uid)return;await sendEmailVerification(created);enrollNotice(created.uid,'Check your inbox and verify your email before you sync.');}
    catch{enrollNotice(created.uid,'Your account was created. Use “Resend verification email” to verify it.');}
   }else{
    await signInWithEmailAndPassword(auth!,address,password);
    setMode(null);
   }
  }catch{setNotice(mode==='reset'?'Could not request a reset right now. Try again later.':'Could not sign in or create an account. Check your details or reset your password.');}
  finally{setPassword('');setBusy(false);}
 }
 async function verifyEmail(resend: boolean){
  const account=auth!.currentUser;
  if(!account||account.uid!==user?.uid)return;
  setBusy(true);setNotice('');
  try{
   if(resend){await sendEmailVerification(account);setNotice('Verification email sent. Check your inbox.');}
   else{
    await reload(account);
    const token=await account.getIdTokenResult(true);
    if(auth!.currentUser?.uid!==account.uid)return;
    if(!account.emailVerified||!canUseCloud(token))setNotice('Your email is not verified yet. Open the link in your inbox first.');
   }
  }catch{setNotice('Could not check your email right now. Try again shortly.');}
  finally{setBusy(false);}
 }
 async function logout(){
  setBusy(true);
  try{
   localStorage.assertCurrent();
   revokeDepartingWorkspaceSync(()=>window.localStorage,null);
   window.dispatchEvent(new Event(workspaceManualRestore));
   await signOut(auth!);setMode(null);setEmail('');setPassword('');setNotice('');}
  catch{setNotice('Could not sign out. Please try again.');}
  finally{setBusy(false);}
 }
 async function confirm(){
  if(!user||!verified||!action||busy||cloud?.uid!==user.uid)return;
  const selected=action;
  setBusy(true);setNotice('');
  try{await withWorkspaceLock(async()=>{
   // The tab or another tab may switch accounts while a device lock is acquired.
   if(auth?.currentUser?.uid!==user.uid||!auth.currentUser.emailVerified)throw Error('Sign-in changed.');
   if(selected.kind==='download'){
    const trip=cloud.trips.find(t=>t.id===selected.id);
    if(!trip||cloud.revision!==selected.revision){setNotice('The cloud copy changed. Check it and try again.');return;}
    saveTripToDevice(localStorage,trip,{localCopy:selected.localCopy});
    setNotice('Trip copied to this device. Sign in to this account to open its private local copy.');
   }else{
    const local=selected.kind==='upload'?readItineraries(localStorage).find(t=>t.id===selected.id):undefined;
    if(selected.kind==='upload'&&inspectTripCopy(localStorage,selected.id)!==selected.localCopy){setNotice('This device already has a changed copy of this trip. Review the latest local trip before uploading.');return;}
    if(selected.kind==='upload'&&!local){setNotice('This trip is no longer on this device.');return;}
    const ref=accountDoc(user.uid);
    const outcome=await runTransaction(getFirestore(app!),async tx=>{
     const snap=await tx.get(ref);
     if(auth?.currentUser?.uid!==user.uid||!auth.currentUser.emailVerified)throw Error('Sign-in changed.');
     const current=readCloudTrips(snap.data());
     if(current.revision!==selected.revision)return 'changed';
     if(selected.kind==='upload'&&inspectTripCopy(localStorage,selected.id)!==selected.localCopy)return 'local-changed';
     if(selected.kind==='upload'&&!current.trips.some(t=>t.id===local!.id)&&current.trips.length>=3)return 'full';
     const trips=selected.kind==='remove'
      ? current.trips.filter(t=>t.id!==selected.id)
      : setCloudTrip(current,local!);
     if(new TextEncoder().encode(JSON.stringify(trips)).length>500000)return 'large';
     tx.set(ref,{schema:1,revision:current.revision+1,trips});
     return 'saved';
    });
    setNotice(outcome==='local-changed'?'This device already has a changed copy of this trip. Review the latest local trip before uploading.':outcome==='changed'?'Your cloud trips changed. Review them and try again.':outcome==='full'?'Individual cloud copies are limited to three, including historical plans. Use your full device copy for more saved trips, or remove a cloud copy (your local trip stays).':outcome==='large'?'That set of trips is too large to sync. Your local trips haven’t changed.':selected.kind==='remove'?'Cloud copy removed. Local copies are unchanged.':'Trip copied to your account. On another device, sign in to the same account and choose “Copy to this device.”');
   }
  });}catch(e){
   setNotice(selected.kind==='download'&&e instanceof Error&&(e.message.startsWith('This device already has')||e.message.startsWith('You can keep up to 3 active trips'))?e.message:'Could not finish syncing. Your local trips are still on this device.');
  }finally{setAction(null);setBusy(false);}
 }
 if(!auth||(!ready&&!user))return <section className="ww-panel ww-trip-panel ww-trip-backup-panel" aria-label="Trip sync"><div className="ww-balance"><h2>Back up and move trips</h2><p className="ww-small" role="status">{auth?'Opening email sign-in…':'Email sign-in is unavailable. You can still plan and save trips on this device.'}</p></div></section>;
 const mine=cloud?.uid===user?.uid?cloud:null;
 const accountCheck=user&&verified&&check?.uid===user.uid?check:null;
 const discuss=(kind: SyncKind,id: string)=>{
  if(!mine)return;
  if(kind==='remove'){setAction({kind,id,revision:mine.revision});return;}
  try{setAction({kind,id,revision:mine.revision,localCopy:inspectTripCopy(localStorage,id)});}
  catch{setNotice('Could not review the local copy of this trip. Nothing was changed.');}
 };
 return <section className="ww-panel ww-trip-panel ww-trip-backup-panel" aria-label="Trip sync">
  <header className="ww-backup-account">
   <div>
    <h2>Back up and move trips</h2>
    <p>Trips stay on this device. Sign in to back them up or bring them to another device.</p>
   </div>
   {user&&<button className="ww-secondary" type="button" disabled={busy} onClick={logout}>Sign out</button>}
  </header>
  <dl className="ww-sync-summary" role="group" aria-label="Account and storage status">
   <div><dt>Account</dt><dd>{!user?'Signed out':verified?'Signed in · email verified':'Email verification needed'}</dd></div>
   <div><dt>Data location</dt><dd>This device{user&&verified?' · cloud tools below':''}</dd></div>
   <div><dt>Cloud connection</dt><dd>{!online?'Offline':!user?'Sign in to check':!verified?'Verify your email to check':accountCheck?.failed?'Could not connect':accountCheck?.time?'Account checked':'Checking account…'}</dd>
    {accountCheck?.time&&<small>Last account check: <time dateTime={new Date(accountCheck.time).toISOString()}>{new Date(accountCheck.time).toLocaleString()}</time></small>}
   </div>
  </dl>
  <p className="ww-small">In this browser, signing out stops cloud sync and opens the separate guest workspace. Older guest records remain there; account workspace records are kept for that account. Only back up records you own. <Link to="/privacy">Review local data and backup controls</Link> before letting someone else use this device.</p>
  {!online&&<p className="ww-small" role="status">You’re offline. You can still use the trips on this device. Reconnect before moving cloud copies.</p>}
  {!user?<div className="ww-balance ww-account-access">{!mode?<ActionButton variant="primary" disabled={busy} ref={openSignIn} onClick={()=>changeForm('sign-in')}>Sign in to manage backups</ActionButton>:
   <form className="ww-trip-form" onSubmit={login}>
    <label>Email <input ref={emailField} type="email" autoComplete="email" maxLength={254} required value={email} onChange={e=>setEmail(e.target.value)}/></label>
    {mode!=='reset'&&<label>Password <input type="password" minLength={mode==='create'?8:undefined} maxLength={128} autoComplete={mode==='create'?'new-password':'current-password'} required value={password} onChange={e=>setPassword(e.target.value)}/></label>}
    <button type="submit" disabled={busy}>{mode==='create'?'Create an account':mode==='reset'?'Send reset email':'Sign in'}</button>
    <div className="ww-account-form-actions">{mode==='sign-in'&&<><ActionButton variant="text" disabled={busy} onClick={()=>{setPassword('');setNotice('');changeForm('create');}}>Create an account</ActionButton><ActionButton variant="text" disabled={busy} onClick={()=>{setPassword('');setNotice('');changeForm('reset');}}>Forgot password?</ActionButton></>}
    <ActionButton variant="text" disabled={busy} onClick={()=>{setPassword('');setNotice('');changeForm(mode==='sign-in'?null:'sign-in');}}>Back</ActionButton></div>
   </form>}{notice&&<p role="status">{notice}</p>}</div>:<>
   {!verified&&<div><p>{notice?'Verify your email before backing up or copying trips.':'Check your inbox and verify your email before you sync.'}</p>
    <button className="ww-secondary" type="button" disabled={busy} onClick={()=>verifyEmail(false)}>I’ve verified my email</button>{' '}
    <button className="ww-secondary" type="button" disabled={busy} onClick={()=>verifyEmail(true)}>Resend verification email</button>
   </div>}
   {verified&&user&&<LegacyDeviceWorkspaceImport uid={user.uid}/>}
   {verified&&process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'&&<WorkspaceSyncSlot key={'workspace:'+user.uid} uid={user.uid} disabled={busy||!!action}/>}
   {user&&verified&&<DeviceBackup key={user.uid} uid={user.uid} plans={itineraries} disabled={busy||!!action||!online}/>}
   {verified&&(!mine?<p className="ww-small">Checking for individual trips saved to your account.</p>:
    <details className="ww-backup-tools ww-individual-copies">
     <summary>Manage individual trip copies</summary>
     <p className="ww-small">Individual cloud copies are limited to three plans, including history. They contain itineraries only. A full device backup includes up to 12 saved trips, their history, accommodation and day-route choices.</p>
     <div className="ww-backup-tool-grid">
      <section aria-label="Trips on this device">
       <h3>On this device <span>{itineraries.length}</span></h3>
       {itineraries.length===0&&<p className="ww-small">No trips saved on this device yet.</p>}
       {itineraries.length>0&&<ul className="ww-copy-list">
        {itineraries.map(t=><li key={t.id}>
         <strong>{t.name}</strong>
         <div className="ww-backup-actions"><button type="button" className="ww-secondary" disabled={busy||!!action} onClick={()=>discuss('upload',t.id)}>{mine.trips.some(p=>p.id===t.id)?'Update cloud copy':'Save cloud copy'}</button></div>
        </li>)}
       </ul>}
      </section>
      <section aria-label="Trips in your account">
       <h3>In your account <span>{mine.trips.length}</span></h3>
       {mine.trips.length===0&&<p className="ww-small">No individual cloud copies yet.</p>}
       {mine.trips.length>0&&<ul className="ww-copy-list">
        {mine.trips.map(t=><li key={t.id}>
         <strong>{t.name}</strong>
         <div className="ww-backup-actions">
          <button type="button" className="ww-secondary" disabled={busy||!!action} onClick={()=>discuss('download',t.id)}>Copy to this device</button>
          <button type="button" className="ww-secondary ww-backup-danger" disabled={busy||!!action} onClick={()=>discuss('remove',t.id)}>Remove cloud copy</button>
         </div>
        </li>)}
       </ul>}
      </section>
     </div>
    </details>
   )}
  </>}
  {action&&<div className="ww-backup-confirm" role="group" aria-label="Confirm trip sync">
   <p>{action.kind==='upload'?'Copy this version of the trip to your account? This replaces any earlier cloud copy.':action.kind==='download'?'Save the cloud version on this device? It replaces any local copy of the same trip.':'Remove this trip from your account? Copies on your devices will stay.'}</p>
   <div className="ww-backup-actions">
    <button type="button" disabled={busy} className={action.kind==='remove'?'ww-secondary ww-backup-danger':'ww-link-button'} onClick={confirm}>Confirm</button>
    <button type="button" disabled={busy} className="ww-secondary" onClick={()=>setAction(null)}>Cancel</button>
   </div>
  </div>}
  {user&&notice&&<p role="status">{notice}</p>}
 </section>;
}
