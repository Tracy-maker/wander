import {onIdTokenChanged} from 'firebase/auth';
import {useEffect,useState} from 'react';
import {workspaceIdentity} from '../../utils/deviceWorkspaceScope';
import {auth} from '../../firebase';

/** Guest data is only available when Auth confirms a signed-out session. */
export type StayScope={ready:boolean;ownerId:string|null;unavailable:boolean};
const pending:StayScope={ready:false,ownerId:null,unavailable:false};
const guest:StayScope={ready:true,ownerId:null,unavailable:false};
const denied:StayScope={ready:true,ownerId:null,unavailable:true};
export function useStayScope():StayScope{
 const temporary=workspaceIdentity().temporary;
 const [scope,setScope]=useState<StayScope>(()=>temporary||!auth?guest:pending);
 useEffect(()=>{
  if(temporary||!auth)return;
  const firebaseAuth=auth;let generation=0;
  const stop=onIdTokenChanged(firebaseAuth,user=>{
   const sequence=++generation;
   if(!user){setScope(guest);return;}
   setScope(pending);
   if(!user.emailVerified){setScope(denied);return;}
   void user.getIdTokenResult().then(token=>{
    if(sequence!==generation||firebaseAuth.currentUser?.uid!==user.uid)return;
    setScope(token.signInProvider==='password'&&token.claims.email_verified===true?{ready:true,ownerId:user.uid,unavailable:false}:denied);
   }).catch(()=>{if(sequence===generation)setScope(denied);});
  },()=>{++generation;setScope(denied);});
  return()=>{++generation;stop();};
 },[]);
 // Extra render-time guard during an auth transition, before the callback fires.
 if(temporary)return guest;
 if(auth&&scope.ready&&((scope.ownerId&&auth.currentUser?.uid!==scope.ownerId)||!scope.unavailable&&!scope.ownerId&&auth.currentUser))return pending;
 return scope;
}
