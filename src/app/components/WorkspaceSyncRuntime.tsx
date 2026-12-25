import {onIdTokenChanged} from 'firebase/auth';
import {useEffect,useState} from 'react';
import {auth} from '../../firebase';
import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {forgetBackgroundPreference,readBackgroundPreference} from '../../utils/workspaceSyncPolicy';
import TravelWorkspacePanel from './TravelWorkspacePanel';

type Target={node:HTMLDivElement;uid:string;disabled:boolean};
export default function WorkspaceSyncRuntime({target,routeKey}:{target:Target|null;routeKey:string}){
 const [uid,setUid]=useState<string|null>(null);
 useEffect(()=>{
  if(!auth)return;
  const firebaseAuth=auth;
  let generation=0;
  const unsub=onIdTokenChanged(firebaseAuth,user=>{
   const sequence=++generation;
   try{const storage=workspaceLocalStorage();if(storage.ownerId===user?.uid){const remembered=readBackgroundPreference(storage);if(remembered&&remembered.uid!==user?.uid)forgetBackgroundPreference(storage);}}catch{/* Identity gate revokes stale views. */}
   setUid(old=>old===user?.uid?old:null);
   if(!user?.emailVerified)return;
   void user.getIdTokenResult().then(token=>{
    if(sequence!==generation||firebaseAuth.currentUser?.uid!==user.uid)return;
    setUid(token.signInProvider==='password'&&token.claims.email_verified===true?user.uid:null);
   }).catch(()=>{if(sequence===generation)setUid(null);});
  },()=>{++generation;setUid(null);});
  return()=>{++generation;unsub();};
 },[]);
 if(!uid)return null;
 return <TravelWorkspacePanel key={uid} uid={uid} portal={target?.uid===uid?target.node:null} disabled={target?.uid===uid?target.disabled:false} routeKey={routeKey}/>;
}
