import {workspaceLocalStorage,type WorkspaceStorage} from './deviceWorkspaceScope.ts';
import {tripCityLabel} from './itineraryDestination.ts';
import {validateTripPreferences} from './pipTripPreferences.ts';
import {validateEditableItinerary} from './pipItinerary.mjs';
import type {EditableItinerary,ItineraryDraft} from './pipItinerary.mjs';
import type {TripPreferences} from './pipFillTrip';

export const pipDraftsChanged='wander:pip-drafts-changed';
export const pipDraftPrefix='wander.pip.review-draft.v1.';
export type PipDraftTimingReview={protectedIds:string[];reviewed?:true};
export type PipReviewDraft={id:string;plan:EditableItinerary;kind:'guided'|'chat';preferences?:TripPreferences;confirmedOrigin?:string;timingReview?:PipDraftTimingReview;updated:number;persistent:boolean};
const memory=new Map<string,PipReviewDraft>();
const removed=new Set<string>();
const scopedId=(store:WorkspaceStorage,id:string)=>JSON.stringify([store.temporaryId,store.ownerId,id]);
const safeId=(id:string)=>/^[a-zA-Z\d-]{1,80}$/.test(id);
export const pipDraftUrl=(id:string)=>'/trip/draft/'+encodeURIComponent(id);
const emit=()=>window.dispatchEvent(new Event(pipDraftsChanged));
function timingOnly(value:unknown,plan:EditableItinerary):PipDraftTimingReview|undefined{
 const row=value as Partial<PipDraftTimingReview>|null;
 if(!row||!Array.isArray(row.protectedIds))return;
 const ids=new Set(plan.days.flatMap(day=>day.items.map(stop=>stop.id)));
 return {protectedIds:[...new Set(row.protectedIds.filter(id=>typeof id==='string'&&ids.has(id)))],...(row.reviewed===true?{reviewed:true as const}:{})};
}
// Existing chat drafts without provenance may contain human-edited clocks.
// Protect them on upgrade instead of guessing which came from the model.
export const draftProtectedTimeIds=(draft:PipReviewDraft)=>draft.timingReview?.protectedIds??draft.plan.days.flatMap(day=>day.items.filter(stop=>!!stop.time.trim()).map(stop=>stop.id));
function retainTiming(previous:PipReviewDraft|undefined,next:EditableItinerary,explicit?:PipDraftTimingReview){
 if(explicit)return timingOnly(explicit,next);
 if(!previous)return;
 const protectedIds=new Set(draftProtectedTimeIds(previous));
 const prior=new Map(previous.plan.days.flatMap(day=>day.items.map((stop,index)=>[stop.id,{stop,index,dayId:day.id}] as const)));
 for(const day of next.days)for(const [index,stop] of day.items.entries()){
  const old=prior.get(stop.id);
  if(!old||old.dayId!==day.id||old.index!==index||JSON.stringify(old.stop)!==JSON.stringify(stop))protectedIds.add(stop.id);
 }
 return timingOnly({protectedIds:[...protectedIds],...(previous.timingReview?.reviewed?{reviewed:true}:{})},next);
}
function planOnly(plan:unknown):EditableItinerary{
 const {conversation:_,...clean}=validateEditableItinerary(plan);
 return clean;
}
export function keepPipDraft(plan:ItineraryDraft|EditableItinerary,kind:PipReviewDraft['kind'],preferences?:TripPreferences,id?:string,notify=true,store=workspaceLocalStorage(),confirmedOrigin?:string,timingReview?:PipDraftTimingReview){
 store.assertWritable();
 const key=id??(window.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
 if(!safeId(key))throw Error('Draft could not be opened.');
 const savedPreferences=validateTripPreferences(preferences??plan.planningPreferences);
 const previous=id?readPipDraft(id,store)??undefined:undefined;
 const origin=tripCityLabel(confirmedOrigin??previous?.confirmedOrigin??'');
 const clean=planOnly({...plan,planningPreferences:savedPreferences});
 const timing=kind==='chat'?retainTiming(previous,clean,timingReview):undefined;
 const draft={id:key,kind,...(origin?{confirmedOrigin:origin}:{}),...(timing?{timingReview:timing}:{}),plan:clean,updated:Date.now(),preferences:savedPreferences,persistent:true};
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
  const plan=planOnly({...row.plan,planningPreferences:preferences});
  return {...row,confirmedOrigin,preferences,plan,timingReview:row.kind==='chat'?timingOnly(row.timingReview,plan):undefined,persistent:true};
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
