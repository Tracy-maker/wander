import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {useEffect,useRef,useState} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {auth} from '../../firebase';
import {adoptGuestTripStays,exportTripStays,readTripStays,saveTripStays,tripStaysChanged,tripStaysStorageKey} from '../../utils/stayStorage';
import type {StayDraft} from '../../utils/stayDraft';
import {accommodationSeed,type StayRead} from './AccommodationEditor';
import {useStayScope} from './useStayScope';

/** Own the storage scope and explicit guest/backup actions. Nothing here uploads stays. */
export function useItineraryAccommodation({id,preview,onError}:{id:string;preview:boolean;onError:(message:string)=>void}){
 const localStorage=workspaceLocalStorage();
 const location=useLocation(),navigate=useNavigate();
 const stayScope=useStayScope();
 const usableStayScope=preview||stayScope.ready&&!stayScope.unavailable;
 const stayScopeKey=preview?'sample':usableStayScope?(stayScope.ownerId?'user:'+stayScope.ownerId:'guest'):'unavailable';
 const activeScope=useRef(stayScopeKey);activeScope.current=stayScopeKey;
 const ownerId=stayScope.ownerId;
 const currentScope=()=>!preview&&usableStayScope&&activeScope.current===stayScopeKey&&
  (localStorage.temporary|| (auth?auth.currentUser?.uid===ownerId||ownerId===null&&!auth.currentUser:ownerId===null));
 const readStays=():StayRead=>{
  try{return preview?{ok:true,stays:[],dayChoices:{},revision:null}:currentScope()?readTripStays(localStorage,id,ownerId):{ok:false,reason:'storage'};}
  catch{return {ok:false,reason:'storage'};}
 };
 const [staySnapshot,setStaySnapshot]=useState<{scope:string;result:StayRead}>(()=>({scope:stayScopeKey,result:readStays()}));
 const stayResult:StayRead=staySnapshot.scope===stayScopeKey?staySnapshot.result:readStays();
 useEffect(()=>{
  const refresh=()=>setStaySnapshot({scope:stayScopeKey,result:readStays()});refresh();
  window.addEventListener(tripStaysChanged,refresh);window.addEventListener('storage',refresh);
  return()=>{window.removeEventListener(tripStaysChanged,refresh);window.removeEventListener('storage',refresh);};
 },[id,preview,stayScopeKey]);
 const stayChoices=stayResult.ok?stayResult.dayChoices:{};
 // Never put the raw accommodation row/notes into the UI key.
 const stayRevisionKey=stayResult.ok?String((stayResult.revision??'').split('').reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)|0,2166136261)):'unavailable';
 const saveStays=(rows:StayDraft[],allowOverlap:boolean,revision:string|null):ReturnType<typeof saveTripStays>=>{
  if(!currentScope())return {ok:false,reason:'conflict'};
  try{const result=saveTripStays(localStorage,id,rows,{ownerId,allowOverlap,expectedRevision:revision});if(result.ok)window.dispatchEvent(new Event(tripStaysChanged));return result;}
  catch{return {ok:false,reason:'storage'};}
 };
 const hasGuestStayCopy=()=>{try{return Boolean(currentScope()&&ownerId&&stayResult.ok&&stayResult.revision===null&&window.localStorage.getItem(tripStaysStorageKey(id,null)!));}catch{return false;}};
 function copyGuestStays(){
  if(!ownerId||!currentScope()||!hasGuestStayCopy())return;
  if(!window.confirm('Copy the accommodation saved in guest mode on this browser into your signed-in account? Only continue if these are your own records. The original guest copy is kept.'))return;
  localStorage.assertCurrent();
  const guestKey=tripStaysStorageKey(id,null)!;
  const explicitGuestCopy={getItem:(key:string)=>{localStorage.assertCurrent();return key===guestKey?window.localStorage.getItem(key):localStorage.getItem(key);},setItem:(key:string,value:string)=>localStorage.setItem(key,value),removeItem:(key:string)=>localStorage.removeItem(key)};
  const result=adoptGuestTripStays(explicitGuestCopy,id,ownerId);
  if(result.ok)window.dispatchEvent(new Event(tripStaysChanged));else onError('Guest accommodation could not be copied. Nothing was changed.');
 }
 const incomingStay=preview?undefined:accommodationSeed(location.state?.accommodationSeed);
 function clearStayHandoff(){
  if(!incomingStay)return;
  const {accommodationSeed:ignored,...state}=location.state??{};
  navigate({pathname:location.pathname,search:location.search,hash:location.hash},{replace:true,state,preventScrollReset:true});
 }
 function downloadStayBackup(){
  try{
   if(!currentScope())return;
   const result=exportTripStays(localStorage,id,ownerId);
   if(!result.ok){onError('Accommodation backup could not be read.');return;}
   const url=URL.createObjectURL(new Blob([result.text],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download='wanderwhiz-accommodation.json';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{onError('Accommodation backup could not be downloaded.');}
 }
 return {stayScope,usableStayScope,stayScopeKey,ownerId,currentScope,readStays,stayResult,stayChoices,stayRevisionKey,saveStays,
  hasGuestStayCopy,copyGuestStays,incomingStay,clearStayHandoff,downloadStayBackup};
}
