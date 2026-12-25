import {workspaceLocalStorage,type WorkspaceStorage} from './deviceWorkspaceScope.ts';
import {tripCityLabel} from './itineraryDestination.ts';
import {validateTripPreferences} from './pipTripPreferences.ts';
import {validateEditableItinerary} from './pipItinerary.mjs';
import type {EditableItinerary,ItineraryDraft} from './pipItinerary.mjs';
import type {TripPreferences} from './pipFillTrip';

export const pipDraftsChanged='wander:pip-drafts-changed';
export const pipDraftPrefix='wander.pip.review-draft.v1.';
export type PipReviewDraft={id:string;plan:EditableItinerary;kind:'guided'|'chat';preferences?:TripPreferences;confirmedOrigin?:string;updated:number;persistent:boolean};
const memory=new Map<string,PipReviewDraft>();
const removed=new Set<string>();
const scopedId=(store:WorkspaceStorage,id:string)=>JSON.stringify([store.temporaryId,store.ownerId,id]);
const safeId=(id:string)=>/^[a-zA-Z\d-]{1,80}$/.test(id);
export const pipDraftUrl=(id:string)=>'/trip/draft/'+encodeURIComponent(id);
const emit=()=>window.dispatchEvent(new Event(pipDraftsChanged));
function planOnly(plan:unknown):EditableItinerary{
 const {conversation:_,...clean}=validateEditableItinerary(plan);
 return clean;
}
export function keepPipDraft(plan:ItineraryDraft|EditableItinerary,kind:PipReviewDraft['kind'],preferences?:TripPreferences,id?:string,notify=true,store=workspaceLocalStorage(),confirmedOrigin?:string){
 store.assertWritable();
 const key=id??(window.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
 if(!safeId(key))throw Error('Draft could not be opened.');
 const savedPreferences=validateTripPreferences(preferences??plan.planningPreferences);
 const origin=tripCityLabel(confirmedOrigin??(id?readPipDraft(id,store)?.confirmedOrigin:undefined)??'');
 const draft={id:key,kind,...(origin?{confirmedOrigin:origin}:{}),plan:planOnly({...plan,planningPreferences:savedPreferences}),updated:Date.now(),preferences:savedPreferences,persistent:true};
 const scoped=scopedId(store,key);removed.delete(scoped);
 try{store.setItem(pipDraftPrefix+key,JSON.stringify(draft));memory.delete(scoped);}
 catch{store.assertWritable();draft.persistent=false;memory.set(scoped,draft);}
 if(notify)emit();
 return draft;
}
export function parseStoredReviewDraft(id:string,value:string):PipReviewDraft|null{
 if(!safeId(id))return null;
 try{const row=JSON.parse(value);
  if(!row||row.id!==id||(row.kind!=='guided'&&row.kind!=='chat')||!Number.isFinite(row.updated))return null;
  const preferences=validateTripPreferences(row.preferences??row.plan?.planningPreferences);
  const confirmedOrigin=tripCityLabel(row.confirmedOrigin??'')||undefined;
  return {...row,confirmedOrigin,preferences,plan:planOnly({...row.plan,planningPreferences:preferences}),persistent:true};
 }catch{return null;}
}
export function readPipDraft(id:string,store=workspaceLocalStorage()):PipReviewDraft|null{
 try{store.assertCurrent();const key=scopedId(store,id);if(!safeId(id)||removed.has(key))return null;
  const inMemory=memory.get(key);if(inMemory)return inMemory;
  return parseStoredReviewDraft(id,store.getItem(pipDraftPrefix+id)??'null');
 }catch{return null;}
}
export function listPipDrafts(store=workspaceLocalStorage()){
 try{store.assertCurrent();}catch{return [];}
 const ids=new Set([...memory.keys()].map(k=>JSON.parse(k) as [string|null,string|null,string]).filter(([temp,uid])=>temp===store.temporaryId&&uid===store.ownerId).map(([,,id])=>id));
 try{for(let i=0;i<store.length;i++){const key=store.key(i);if(key?.startsWith(pipDraftPrefix))ids.add(key.slice(pipDraftPrefix.length));}}
 catch{/* In-memory drafts remain available in this tab. */}
 return [...ids].map(id=>readPipDraft(id,store)).filter((draft):draft is PipReviewDraft=>draft!==null).sort((a,b)=>b.updated-a.updated);
}
export function removePipDraft(id:string,store=workspaceLocalStorage()){
 store.assertWritable();const key=scopedId(store,id);
 try{store.removeItem(pipDraftPrefix+id);}
 catch{store.assertWritable();removed.add(key);}
 memory.delete(key);
 emit();
}
export function clearPipDraftMemory(){
 memory.clear();removed.clear();
 if(typeof window!=='undefined')emit();
}

export function accountMemoryDraftEntries(store:WorkspaceStorage):[string,string][]{
 store.assertCurrent();return [...memory.entries()].filter(([key])=>(JSON.parse(key) as [string|null,string|null,string])[0]===store.temporaryId&&(JSON.parse(key) as [string|null,string|null,string])[1]===store.ownerId)
  .map(([,draft])=>[pipDraftPrefix+draft.id,JSON.stringify({...draft,persistent:true})]);
}
