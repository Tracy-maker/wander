import {workspaceStorageEventKey} from '../../utils/deviceWorkspaceScope';
import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {createContext,useContext,useState,useEffect} from 'react';
import type { ReactNode, SetStateAction } from 'react';
import type { SavedPlace, TripState } from '../../utils/tripPlan.mjs';
import {FiHeart} from 'react-icons/fi';
import {STORAGE,parseStoredTrip,emptyTrip,toggleSaved} from '../../utils/tripPlan.mjs';
// Kept as literals here so the optional workspace code remains lazy-loaded.
type TripContextValue = {trip:TripState;setTrip:(next:SetStateAction<TripState>)=>boolean;persistTrip:(next:SetStateAction<TripState>)=>boolean;storageError:boolean;storageReadError:boolean};
const TripContext=createContext<TripContextValue|null>(null);
function start(){
 const localStorage=workspaceLocalStorage();try{return {trip:parseStoredTrip(localStorage.getItem(STORAGE)).trip,failed:false};}catch{return {trip:emptyTrip(),failed:true};}}
export function TripProvider({children}:{children:ReactNode}){
 const localStorage=workspaceLocalStorage();
 const [initial]=useState(start);
 const [trip,setState]=useState(initial.trip);
 const [storageError,setStorageError]=useState(initial.failed);
 const [storageReadError,setStorageReadError]=useState(initial.failed);
 useEffect(()=>{
  const read=()=>{
   try{setState(parseStoredTrip(localStorage.getItem(STORAGE)).trip);setStorageReadError(false);setStorageError(false);}
   catch{setStorageReadError(true);setStorageError(true);}
  };
  const readOtherTab=(event:StorageEvent)=>{if(event.storageArea===window.localStorage&&(workspaceStorageEventKey(event)===null||workspaceStorageEventKey(event)===STORAGE))read();};
  window.addEventListener('wander-workspace-applied',read);
  window.addEventListener('storage',readOtherTab);
  return()=>{window.removeEventListener('wander-workspace-applied',read);window.removeEventListener('storage',readOtherTab);};
 },[]);
 function persistTrip(value:SetStateAction<TripState>){
  let raw:string|null,parsed:ReturnType<typeof parseStoredTrip>;
  try{raw=localStorage.getItem(STORAGE);parsed=parseStoredTrip(raw);}
  catch{setStorageReadError(true);setStorageError(true);return false;}
  setStorageReadError(false);
  // Re-read the device immediately before applying a mutation so a different tab's
  // most recent changes are not replaced by an old rendered copy.
  const next=typeof value==='function'?value(parsed.trip):value;
  try{
   const encoded=JSON.stringify({...parsed.record,...next});
   if(raw!==encoded){localStorage.setItem(STORAGE,encoded);window.dispatchEvent(new Event('wander-device-travel-data-changed'));}
  }catch{setStorageError(true);return false;}
  setState(next);setStorageError(false);
  return true;
 }
 return <TripContext.Provider value={{trip,setTrip:persistTrip,persistTrip,storageError,storageReadError}}>{children}</TripContext.Provider>;
}
export const useTrip=()=>useContext(TripContext)!;
export function SavePlace({item,labelSuffix=""}: {item?: SavedPlace | null;labelSuffix?:string}){const {trip,persistTrip,storageReadError}=useTrip();if(!item)return null;const saved=trip.saved.some(x=>x.id===item.id);return <button type="button" className="ww-save-button" aria-pressed={saved} aria-label={(saved?'Unsave ':'Save ')+item.name+labelSuffix} title={storageReadError?'Original data could not be read; changes are paused.':undefined} disabled={storageReadError||(!saved&&trip.saved.length>=200)} onClick={()=>persistTrip(current=>toggleSaved(current,item))}><FiHeart aria-hidden="true" fill={saved?'currentColor':'none'}/><span>{saved?'Saved':'Save'}</span></button>;}
