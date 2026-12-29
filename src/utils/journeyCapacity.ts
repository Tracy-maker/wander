import {readItineraries,tripDate,validDate,type SavedItinerary} from './pipItinerary.mjs';
import {readTripLifecycle} from './tripLifecycle.mjs';
import {tripDatesPassed} from './tripDatesPassed.ts';
import {tripDestinationCity} from './itineraryDestination.mjs';
import {workspaceLocalStorage} from './deviceWorkspaceScope.ts';

export const ACTIVE_JOURNEY_LIMIT=3;
type ReadStorage=Pick<Storage,'getItem'>;
type JourneyStatus='active'|'past'|'archived';
type JourneyStage=ReturnType<typeof readTripLifecycle>['stage'];

/** Past is derived, never a write to a trip, visit, or payment record. */
export function journeyDatesPassed(plan:SavedItinerary,storage?:ReadStorage,now=new Date()){
 if(!validDate(plan.startDate)||!plan.days.length)return false;
 const lastDay=tripDate(plan.startDate,plan.days.length-1);
 let local=storage;
 if(!local)try{local=workspaceLocalStorage();}catch{/* No browser storage. */}
 const zone=tripDestinationCity(plan,local)?.zone;
 // For a legacy city without a confirmed zone, wait until the last day
 // has ended even in UTC-12. Do not guess from the device's local date.
 return tripDatesPassed(lastDay,zone,now)||now.getTime()>=Date.parse(lastDay+'T00:00:00Z')+36*60*60*1000;
}
export function journeyStatus(plan:SavedItinerary,stage:JourneyStage,storage?:ReadStorage,now=new Date()):JourneyStatus{
 return stage==='finished'?'archived':journeyDatesPassed(plan,storage,now)?'past':'active';
}
export function activeJourneyCount(plans:readonly SavedItinerary[],storage?:ReadStorage,now=new Date()){
 return plans.reduce((count,plan)=>count+Number(journeyStatus(plan,readTripLifecycle(plan.id,storage).stage,storage,now)==='active'),0);
}
export function activeJourneysFull(storage?:ReadStorage){
 return activeJourneyCount(readItineraries(storage),storage)>=ACTIVE_JOURNEY_LIMIT;
}
export function activeJourneyLimitMessage({draft=false,chinese=false}={}){
 if(chinese)return '最多保留 3 趟活跃旅行。请先归档一趟。'+(draft?'你的草稿仍在。':'');
 return 'You can keep up to 3 active trips. Archive one in My Journeys to free a space.'+(draft?' Your draft is still here.':'');
}
export function assertActiveJourneySpace(storage:ReadStorage,options?:{draft?:boolean}){
 if(activeJourneysFull(storage))throw Error(activeJourneyLimitMessage(options));
}
/** Edits and restores must not turn a past record into a fourth active trip. Existing trips can still be edited. */
export function assertJourneyCanBecomeActive(previous:SavedItinerary|undefined,next:SavedItinerary,plans:readonly SavedItinerary[],storage:ReadStorage,now=new Date()){
 const stage=readTripLifecycle(next.id,storage).stage;
 if(journeyStatus(next,stage,storage,now)!=='active'||(previous&&journeyStatus(previous,stage,storage,now)==='active'))return;
 if(activeJourneyCount(plans.filter(plan=>plan.id!==next.id),storage,now)>=ACTIVE_JOURNEY_LIMIT)throw Error(activeJourneyLimitMessage());
}


// Validate the final set, not each row in isolation: a bulk import can add
// multiple journeys at once, and can change progress from archived to active.
// Previously stored excess journeys remain readable/editable; adding another
// active identity is blocked until enough space is available.
export function assertActiveJourneyTransition(before:ReadStorage,after:ReadStorage,now=new Date(),knownCloud?:ReadStorage){
 const activeIds=(storage:ReadStorage)=>readItineraries(storage).filter(p=>journeyStatus(p,readTripLifecycle(p.id,storage).stage,storage,now)==='active').map(p=>p.id);
 const next=activeIds(after);
 if(next.length<=ACTIVE_JOURNEY_LIMIT)return;
 const prior=new Set([...activeIds(before),...(knownCloud?activeIds(knownCloud):[])]);
 if(next.some(id=>!prior.has(id)))throw Error(activeJourneyLimitMessage()+' Your existing trips are unchanged.');
}
export function journeyStorageWithChanges(storage:ReadStorage,changes:ReadonlyMap<string,string|null>):ReadStorage{
 return {getItem:key=>changes.has(key)?changes.get(key)??null:storage.getItem(key)};
}
