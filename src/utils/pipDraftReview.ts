import {validateTripPreferences} from './pipTripPreferences.ts';
import {validateEditableItinerary} from './pipItinerary.mjs';
import type {EditableItinerary,ItineraryDraft} from './pipItinerary.mjs';
import type {TripPreferences} from './pipFillTrip';

export const pipDraftsChanged='wander:pip-drafts-changed';
export const pipDraftPrefix='wander.pip.review-draft.v1.';
export type PipReviewDraft={id:string;plan:EditableItinerary;kind:'guided'|'chat';preferences?:TripPreferences;updated:number;persistent:boolean};
const memory=new Map<string,PipReviewDraft>();
const removed=new Set<string>();
const safeId=(id:string)=>/^[a-zA-Z\d-]{1,80}$/.test(id);
export const pipDraftUrl=(id:string)=>'/trip/draft/'+encodeURIComponent(id);
const emit=()=>window.dispatchEvent(new Event(pipDraftsChanged));
function planOnly(plan:unknown):EditableItinerary{
 const {conversation:_,...clean}=validateEditableItinerary(plan);
 return clean;
}
export function keepPipDraft(plan:ItineraryDraft|EditableItinerary,kind:PipReviewDraft['kind'],preferences?:TripPreferences,id?:string,notify=true){
 const key=id??(window.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
 if(!safeId(key))throw Error('Draft could not be opened.');
 const savedPreferences=validateTripPreferences(preferences??plan.planningPreferences);
 const draft={id:key,kind,plan:planOnly({...plan,planningPreferences:savedPreferences}),updated:Date.now(),preferences:savedPreferences,persistent:true};
 removed.delete(key);
 try{window.localStorage.setItem(pipDraftPrefix+key,JSON.stringify(draft));memory.delete(key);}
 catch{draft.persistent=false;memory.set(key,draft);}
 if(notify)emit();
 return draft;
}
export function readPipDraft(id:string):PipReviewDraft|null{
 if(!safeId(id)||removed.has(id))return null;
 const inMemory=memory.get(id);
 if(inMemory)return inMemory;
 try{
  const row=JSON.parse(window.localStorage.getItem(pipDraftPrefix+id)??'null');
  if(!row||row.id!==id||(row.kind!=='guided'&&row.kind!=='chat')||!Number.isFinite(row.updated))return null;
  const preferences=validateTripPreferences(row.preferences??row.plan?.planningPreferences);
  return {...row,preferences,plan:planOnly({...row.plan,planningPreferences:preferences}),persistent:true};
 }catch{return null;}
}
export function listPipDrafts(){
 const ids=new Set(memory.keys());
 try{for(let i=0;i<window.localStorage.length;i++){const key=window.localStorage.key(i);if(key?.startsWith(pipDraftPrefix))ids.add(key.slice(pipDraftPrefix.length));}}
 catch{/* In-memory drafts remain available in this tab. */}
 return [...ids].map(readPipDraft).filter((draft):draft is PipReviewDraft=>draft!==null).sort((a,b)=>b.updated-a.updated);
}
export function removePipDraft(id:string){
 try{window.localStorage.removeItem(pipDraftPrefix+id);}
 catch{removed.add(id);}
 memory.delete(id);
 emit();
}
export function clearPipDraftMemory(){
 memory.clear();removed.clear();
 if(typeof window!=='undefined')emit();
}
