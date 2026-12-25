import {createContext,lazy,Suspense,useContext,useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import {useLocation} from 'react-router-dom';
import {workspaceIdentity,workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {backgroundPreferenceKey} from '../../utils/workspaceSyncPolicy';

type Target={node:HTMLDivElement;uid:string;disabled:boolean};
const TargetContext=createContext<(target:Target|null)=>void>(()=>{});
const Runtime=lazy(()=>import('./WorkspaceSyncRuntime'));
const configured=process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true';
export function WorkspaceSyncGate({children}:{children:ReactNode}){
 const [target,setTarget]=useState<Target|null>(null);
 const {key}=useLocation();
 const [armed,setArmed]=useState(()=>{try{return workspaceLocalStorage().getItem(backgroundPreferenceKey)!==null;}catch{return false;}});
 useEffect(()=>{if(target)setArmed(true);},[target]);
 return <TargetContext.Provider value={setTarget}>{children}
  {configured&&!workspaceIdentity().temporary&&(armed||target)&&<Suspense fallback={null}><Runtime target={target} routeKey={key}/></Suspense>}
 </TargetContext.Provider>;
}
export function WorkspaceSyncSlot({uid,disabled}:{uid:string;disabled:boolean}){
 const [node,setNode]=useState<HTMLDivElement|null>(null);
 const setTarget=useContext(TargetContext);
 useEffect(()=>{if(!node)return;setTarget({node,uid,disabled});return()=>setTarget(null);},[node,uid,disabled,setTarget]);
 return <div ref={setNode}/>;
}
