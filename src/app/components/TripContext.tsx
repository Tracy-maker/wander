import React,{createContext,useContext,useState,useEffect} from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { SavedPlace, TripState } from '../../utils/tripPlan.mjs';
import {FiHeart} from 'react-icons/fi';
import {STORAGE,sanitizeTrip,emptyTrip,toggleSaved} from '../../utils/tripPlan.mjs';
type TripContextValue = { trip: TripState; setTrip: Dispatch<SetStateAction<TripState>>; storageError: boolean };
const TripContext=createContext<TripContextValue | null>(null);
export function TripProvider({children}: {children: ReactNode}){const [trip,setTrip]=useState(()=>{try{return sanitizeTrip(JSON.parse(localStorage.getItem(STORAGE)!));}catch{return emptyTrip();}}),[storageError,setStorageError]=useState(false);useEffect(()=>{try{localStorage.setItem(STORAGE,JSON.stringify(trip));setStorageError(false);}catch{setStorageError(true);}},[trip]);return <TripContext.Provider value={{trip,setTrip,storageError}}>{children}</TripContext.Provider>;}
export const useTrip=()=>useContext(TripContext)!;
export function SavePlace({item}: {item?: SavedPlace | null}){const {trip,setTrip}=useTrip();if(!item)return null;const saved=trip.saved.some(x=>x.id===item.id);return <button type="button" className="ww-save-button" aria-pressed={saved} aria-label={(saved?'Unsave ':'Save ')+item.name} disabled={!saved&&trip.saved.length>=200} onClick={()=>setTrip(t=>toggleSaved(t,item))}><FiHeart aria-hidden="true" fill={saved?'currentColor':'none'}/><span>{saved?'Saved':'Save'}</span></button>;}
