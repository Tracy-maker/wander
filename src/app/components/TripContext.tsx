import React,{createContext,useContext,useState,useEffect} from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { SavedPlace, TripState } from '../../utils/tripPlan.mjs';
import {FiHeart} from 'react-icons/fi';
import {STORAGE,sanitizeTrip,emptyTrip,toggleSaved} from '../../utils/tripPlan.mjs';
// Kept as literals here so the optional workspace code remains lazy-loaded.
type TripContextValue = {trip:TripState;setTrip:Dispatch<SetStateAction<TripState>>;persistTrip:(next:TripState)=>boolean;storageError:boolean;storageReadError:boolean};
const TripContext=createContext<TripContextValue|null>(null);
function readRecord(raw:string|null):unknown{
 if(raw===null)return null;
 const data:unknown=JSON.parse(raw);
 if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Unrecognized local trip record');
 const record=data as Record<string,unknown>;
 const known=['saved','expenses','days','currency','currencyManual','budget','budgets'];
 if((Object.keys(record).length>0&&!known.some(key=>Object.hasOwn(record,key)))||
    ['saved','expenses'].some(key=>Object.hasOwn(record,key)&&!Array.isArray(record[key]))||
    ['days','budgets'].some(key=>Object.hasOwn(record,key)&&(!record[key]||typeof record[key]!=='object'||Array.isArray(record[key])))){
  throw new Error('Unrecognized local trip record');
 }
 return record;
}
function start(){try{return {trip:sanitizeTrip(readRecord(localStorage.getItem(STORAGE))),failed:false};}catch{return {trip:emptyTrip(),failed:true};}}
export function TripProvider({children}:{children:ReactNode}){
 const [initial]=useState(start);
 const [trip,setTrip]=useState(initial.trip);
 const [storageError,setStorageError]=useState(initial.failed);
 const [storageReadError,setStorageReadError]=useState(initial.failed);
 useEffect(()=>{
  let raw:string|null;
  try{raw=localStorage.getItem(STORAGE);readRecord(raw);}
  catch{setStorageReadError(true);setStorageError(true);return;}
  setStorageReadError(false);
  try{
   const next=JSON.stringify(trip);
   if(raw!==next){localStorage.setItem(STORAGE,next);window.dispatchEvent(new Event('wander-device-travel-data-changed'));}
   setStorageError(false);
  }catch{setStorageError(true);}
 },[trip]);
 useEffect(()=>{
  const read=()=>{
   try{setTrip(sanitizeTrip(readRecord(localStorage.getItem(STORAGE))));setStorageReadError(false);}
   catch{setStorageReadError(true);setStorageError(true);}
  };
  const readOtherTab=(event:StorageEvent)=>{if(event.storageArea===window.localStorage&&(event.key===null||event.key===STORAGE))read();};
  window.addEventListener('wander-workspace-applied',read);
  window.addEventListener('storage',readOtherTab);
  return()=>{window.removeEventListener('wander-workspace-applied',read);window.removeEventListener('storage',readOtherTab);};
 },[]);
 function persistTrip(next:TripState){
  let raw:string|null;
  try{raw=localStorage.getItem(STORAGE);readRecord(raw);}
  catch{setStorageReadError(true);setStorageError(true);return false;}
  setStorageReadError(false);
  try{
   const encoded=JSON.stringify(next);
   if(raw!==encoded){localStorage.setItem(STORAGE,encoded);window.dispatchEvent(new Event('wander-device-travel-data-changed'));}
  }catch{setStorageError(true);return false;}
  setTrip(next);setStorageError(false);
  return true;
 }
 return <TripContext.Provider value={{trip,setTrip,persistTrip,storageError,storageReadError}}>{children}</TripContext.Provider>;
}
export const useTrip=()=>useContext(TripContext)!;
export function SavePlace({item}: {item?: SavedPlace | null}){const {trip,persistTrip,storageReadError}=useTrip();if(!item)return null;const saved=trip.saved.some(x=>x.id===item.id);return <button type="button" className="ww-save-button" aria-pressed={saved} aria-label={(saved?'Unsave ':'Save ')+item.name} title={storageReadError?'Original data could not be read; changes are paused.':undefined} disabled={storageReadError||(!saved&&trip.saved.length>=200)} onClick={()=>persistTrip(toggleSaved(trip,item))}><FiHeart aria-hidden="true" fill={saved?'currentColor':'none'}/><span>{saved?'Saved':'Save'}</span></button>;}
