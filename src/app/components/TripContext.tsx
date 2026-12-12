import React,{createContext,useContext,useState,useEffect} from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { SavedPlace, TripState } from '../../utils/tripPlan.mjs';
import {FiHeart} from 'react-icons/fi';
import {STORAGE,sanitizeTrip,emptyTrip,toggleSaved} from '../../utils/tripPlan.mjs';
// Kept as literals here so the optional workspace code remains lazy-loaded.
type TripContextValue = { trip: TripState; setTrip: Dispatch<SetStateAction<TripState>>; storageError: boolean };
const TripContext=createContext<TripContextValue | null>(null);
export function TripProvider({children}: {children: ReactNode}){const [trip,setTrip]=useState(()=>{try{return sanitizeTrip(JSON.parse(localStorage.getItem(STORAGE)!));}catch{return emptyTrip();}}),[storageError,setStorageError]=useState(false);useEffect(()=>{try{const next=JSON.stringify(trip);if(localStorage.getItem(STORAGE)!==next){localStorage.setItem(STORAGE,next);window.dispatchEvent(new Event('wander-device-travel-data-changed'));}setStorageError(false);}catch{setStorageError(true);}},[trip]);useEffect(()=>{const read=()=>{try{setTrip(sanitizeTrip(JSON.parse(localStorage.getItem(STORAGE)??'null')));}catch{setStorageError(true);}};window.addEventListener('wander-workspace-applied',read);return()=>window.removeEventListener('wander-workspace-applied',read);},[]);return <TripContext.Provider value={{trip,setTrip,storageError}}>{children}</TripContext.Provider>;}
export const useTrip=()=>useContext(TripContext)!;
export function SavePlace({item}: {item?: SavedPlace | null}){const {trip,setTrip}=useTrip();if(!item)return null;const saved=trip.saved.some(x=>x.id===item.id);return <button type="button" className="ww-save-button" aria-pressed={saved} aria-label={(saved?'Unsave ':'Save ')+item.name} disabled={!saved&&trip.saved.length>=200} onClick={()=>setTrip(t=>toggleSaved(t,item))}><FiHeart aria-hidden="true" fill={saved?'currentColor':'none'}/><span>{saved?'Saved':'Save'}</span></button>;}
