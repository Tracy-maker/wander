import React,{useEffect,useState} from 'react';
import {GoogleAuthProvider,onAuthStateChanged,signInWithPopup,signOut} from 'firebase/auth';
import {doc,getFirestore,onSnapshot,runTransaction} from 'firebase/firestore';
import app,{auth} from '../../firebase';
import {readCloudTrips,saveTripToDevice,setCloudTrip} from '../../utils/tripSync.mjs';

const accountDoc = uid => doc(getFirestore(app),'wanderTripSync',uid);

export default function TripSync({itineraries}) {
 const [user,setUser]=useState(null),[ready,setReady]=useState(false),[cloud,setCloud]=useState(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[action,setAction]=useState(null);
 useEffect(()=>{
  if(!auth)return;
  return onAuthStateChanged(auth,value=>{
   setUser(value?.providerData?.some(p=>p.providerId==='google.com')?value:null);
   setCloud(null);setAction(null);setNotice('');setReady(true);
  },()=>{setReady(true);setNotice('Sign-in is unavailable. Your trips are still on this device.');});
 },[]);
 useEffect(()=>{
  if(!user)return;
  const uid=user.uid;
  return onSnapshot(accountDoc(uid),{includeMetadataChanges:true},snapshot=>{
   if(snapshot.metadata.fromCache)return;
   try{setCloud({...readCloudTrips(snapshot.data()),uid});}
   catch{setCloud(null);setNotice('Could not read your cloud trips. Your local trips haven’t changed.');}
  },()=>{setCloud(null);setNotice('Could not connect to trip sync. Your local trips haven’t changed.');});
 },[user]);
 async function login(){
  setBusy(true);setNotice('');
  try{const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,provider);}
  catch{setNotice('Could not sign in. Close any sign-in window and try again.');}
  finally{setBusy(false);}
 }
 async function logout(){
  setBusy(true);
  try{await signOut(auth);}
  catch{setNotice('Could not sign out. Please try again.');}
  finally{setBusy(false);}
 }
 async function confirm(){
  if(!user||!action||busy||cloud?.uid!==user.uid)return;
  const selected=action;
  setBusy(true);setNotice('');
  try{
   if(selected.kind==='download'){
    const trip=cloud.trips.find(t=>t.id===selected.id);
    if(!trip||cloud.revision!==selected.revision){setNotice('The cloud copy changed. Check it and try again.');return;}
    saveTripToDevice(window.localStorage,trip);
    setNotice('Trip copied to this device. It will still be here after signing out.');
   }else{
    const local=itineraries.find(t=>t.id===selected.id);
    if(selected.kind==='upload'&&!local){setNotice('This trip is no longer on this device.');return;}
    const ref=accountDoc(user.uid);
    const outcome=await runTransaction(getFirestore(app),async tx=>{
     const snap=await tx.get(ref);
     const current=readCloudTrips(snap.data());
     if(current.revision!==selected.revision)return 'changed';
     if(selected.kind==='upload'&&!current.trips.some(t=>t.id===local.id)&&current.trips.length>=3)return 'full';
     const trips=selected.kind==='remove'
      ? current.trips.filter(t=>t.id!==selected.id)
      : setCloudTrip(current,local);
     if(new TextEncoder().encode(JSON.stringify(trips)).length>500000)return 'large';
     tx.set(ref,{schema:1,revision:current.revision+1,trips});
     return 'saved';
    });
    setNotice(outcome==='changed'?'Your cloud trips changed. Review them and try again.':outcome==='full'?'You already have three cloud trips. Remove one before adding another.':outcome==='large'?'That set of trips is too large to sync. Your local trips haven’t changed.':selected.kind==='remove'?'Cloud copy removed. Local copies are unchanged.':'Trip synced. Sign in with the same account on another device to open it.');
   }
  }catch(e){
   setNotice(selected.kind==='download'&&e.message?.startsWith('This device already has')?e.message:'Could not finish syncing. Your local trips are still on this device.');
  }finally{setAction(null);setBusy(false);}
 }
 if(!auth||(!ready&&!user))return null;
 const mine=cloud?.uid===user?.uid?cloud:null;
 const discuss=(kind,id)=>setAction({kind,id,revision:mine.revision});
 return <section className="ww-panel ww-trip-panel" aria-label="Trip sync">
  <h2>Sync trips across devices</h2>
  <p className="ww-small">Optional. Choose which trips to copy to your Google account. Your Pip chats, favorites and spending records stay on this device.</p>
  {!user?<button className="ww-link-button" type="button" disabled={busy} onClick={login}>Sign in with Google to sync</button>:<>
   <button className="ww-secondary" type="button" disabled={busy} onClick={logout}>Sign out of trip sync</button>
   {!mine?<p className="ww-small">Waiting for your cloud trips.</p>:<>
    <h3>On this device</h3>
    {itineraries.length===0&&<p className="ww-small">No trips saved on this device yet.</p>}
    {itineraries.map(t=><p key={t.id}>{t.name}{' '}<button type="button" className="ww-secondary" disabled={busy||!!action} onClick={()=>discuss('upload',t.id)}>{mine.trips.some(p=>p.id===t.id)?'Update cloud copy':'Sync this trip'}</button></p>)}
    <h3>In your account</h3>
    {mine.trips.length===0&&<p className="ww-small">No synced trips yet.</p>}
    {mine.trips.map(t=><p key={t.id}>{t.name}{' '}<button type="button" className="ww-secondary" disabled={busy||!!action} onClick={()=>discuss('download',t.id)}>Copy to this device</button>{' '}<button type="button" className="ww-secondary" disabled={busy||!!action} onClick={()=>discuss('remove',t.id)}>Remove cloud copy</button></p>)}
   </>}
  </>}
  {action&&<div role="group" aria-label="Confirm trip sync">
   <p>{action.kind==='upload'?'Copy this version of the trip to your account? This replaces any earlier cloud copy.':action.kind==='download'?'Save the cloud version on this device? It replaces any local copy of the same trip.':'Remove this trip from your account? Copies on your devices will stay.'}</p>
   <button type="button" disabled={busy} className="ww-link-button" onClick={confirm}>Confirm</button>{' '}
   <button type="button" disabled={busy} className="ww-secondary" onClick={()=>setAction(null)}>Cancel</button>
  </div>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
