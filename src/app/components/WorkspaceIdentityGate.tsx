import {flushSync} from 'react-dom';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {activateTemporaryWorkspace,activateWorkspaceIdentity,beginWorkspaceIdentity,chooseTemporaryMode,invalidateWorkspaceIdentity,leaveTemporaryMode,revokeDepartingWorkspaceSync,savedTemporaryWorkspaceIds,selectedTemporaryMode,workspaceIdentity} from '../../utils/deviceWorkspaceScope';
const configured=process.env.REACT_APP_TRIP_SYNC_ENABLED==='true'||process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true';
let liveOwner:()=>string|null|undefined=()=>null;
const chosenTemporary=selectedTemporaryMode();
if(chosenTemporary)activateTemporaryWorkspace(chosenTemporary);
else if(configured)beginWorkspaceIdentity(()=>liveOwner());
export default function WorkspaceIdentityGate({children}:{children:ReactNode}){
 const [state,setState]=useState<{epoch:number}|null>(chosenTemporary?{epoch:workspaceIdentity().epoch}:configured?null:{epoch:activateWorkspaceIdentity(null)});
 const [failed,setFailed]=useState(false),[delayed,setDelayed]=useState(false),[temporary,setTemporary]=useState(Boolean(chosenTemporary));
 const temporaryNow=useRef(Boolean(chosenTemporary));
 const [savedChoice,setSavedChoice]=useState(''),[ownsSaved,setOwnsSaved]=useState(false);
 let saved:string[]=[];try{saved=savedTemporaryWorkspaceIds(window.localStorage);}catch{}
 useEffect(()=>{
  if(!configured||temporary)return;
  let stopped=false,unsubscribe:(()=>void)|undefined,before:(()=>void)|undefined;
  let timer=window.setTimeout(()=>{if(!stopped)setDelayed(true);},5000);
  const load=async()=>{
   try{
    const [{auth},{onIdTokenChanged,beforeAuthStateChanged}]=await Promise.all([import('../../firebase'),import('firebase/auth')]);
    if(stopped||temporaryNow.current)return;
    if(!auth){window.clearTimeout(timer);invalidateWorkspaceIdentity();setState(null);setFailed(true);return;}
    liveOwner=()=>auth.currentUser?.uid??null;
    before=beforeAuthStateChanged(auth,next=>{
     if(stopped||temporaryNow.current||workspaceIdentity().ownerId===undefined||workspaceIdentity().ownerId===(next?.uid??null))return;
     revokeDepartingWorkspaceSync(()=>window.localStorage,next?.uid??null);
     invalidateWorkspaceIdentity();setDelayed(false);window.clearTimeout(timer);timer=window.setTimeout(()=>{if(!stopped)setDelayed(true);},5000);flushSync(()=>setState(null));
    },()=>{if(!stopped&&!temporaryNow.current)setState({epoch:activateWorkspaceIdentity(auth.currentUser?.uid??null)});});
    unsubscribe=onIdTokenChanged(auth,user=>{
     if(stopped||temporaryNow.current)return;
     window.clearTimeout(timer);revokeDepartingWorkspaceSync(()=>window.localStorage,user?.uid??null);const next=activateWorkspaceIdentity(user?.uid??null);
     setFailed(false);setDelayed(false);setState(previous=>previous?.epoch===next?previous:{epoch:next});
    },()=>{if(stopped||temporaryNow.current)return;invalidateWorkspaceIdentity();setState(null);setFailed(true);});
   }catch{if(!stopped&&!temporaryNow.current){invalidateWorkspaceIdentity();setState(null);setFailed(true);}}
  };
  void load();return()=>{stopped=true;window.clearTimeout(timer);before?.();unsubscribe?.();};
 },[temporary]);
 function continueTemporary(id?:string){temporaryNow.current=true;const selected=chooseTemporaryMode(id);const next=activateTemporaryWorkspace(selected);setTemporary(true);setState({epoch:next});}
 if(!state)return <main className="ww-page" data-ww-route-loading={!failed&&!delayed?true:undefined}><div className="ww-balance" role="status"><h1>{failed?'Account identity unavailable':'Opening WanderWhiz…'}</h1><p>{failed||delayed?'Your existing records stay locked until account identity is checked. You can retry or continue in a separate temporary workspace.':'Checking which local workspace belongs to this session.'}</p>
 {(failed||delayed)&&<><button className="ww-secondary" onClick={()=>location.reload()}>Retry account check</button>{' '}<button className="ww-secondary" onClick={()=>continueTemporary()}>Continue without account</button><p className="ww-small">The temporary workspace is separate from your existing trips. Account and cloud actions are unavailable here. New local records are kept separately for explicit recovery.</p>{saved.length>0&&<details><summary>Recover an earlier temporary workspace</summary><label>Choose a previous temporary workspace <select value={savedChoice} onChange={e=>{setSavedChoice(e.target.value);setOwnsSaved(false);}}><option value="">Choose</option>{saved.map((id,i)=><option key={id} value={id}>Temporary workspace {i+1}</option>)}</select></label><label><input type="checkbox" checked={ownsSaved} onChange={e=>setOwnsSaved(e.target.checked)}/> I own the selected earlier temporary records.</label><button type="button" className="ww-secondary" disabled={!savedChoice||!ownsSaved} onClick={()=>continueTemporary(savedChoice)}>Open selected temporary workspace</button></details>}</>}
 </div></main>;
 // Every transition remounts travel and Pip contexts and revokes captured handles.
 return <WorkspaceIdentityView key={state.epoch}>
 {temporary&&<aside className="ww-panel" aria-label="Temporary workspace"><p className="ww-small">Temporary local workspace. Your account and older guest records remain locked. New records stay separate on this browser.</p><a href="/privacy">Export or review temporary records</a>{' '}<button type="button" className="ww-secondary" onClick={leaveTemporaryMode}>Retry account check</button></aside>}
 {children}</WorkspaceIdentityView>;
}
function WorkspaceIdentityView({children}:{children:ReactNode}){return <>{children}</>;}
