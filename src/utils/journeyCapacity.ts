import {readItineraries,type SavedItinerary} from './pipItinerary.mjs';
import {readTripLifecycle} from './tripLifecycle.mjs';

export const ACTIVE_JOURNEY_LIMIT=3;
type ReadStorage=Pick<Storage,'getItem'>;
export function activeJourneyCount(plans:readonly SavedItinerary[],storage?:ReadStorage){
 return plans.reduce((count,plan)=>count+Number(readTripLifecycle(plan.id,storage).stage!=='finished'),0);
}
export function activeJourneysFull(storage?:ReadStorage){
 return activeJourneyCount(readItineraries(storage),storage)>=ACTIVE_JOURNEY_LIMIT;
}
export function activeJourneyLimitMessage({draft=false,chinese=false}={}){
 if(chinese)return '最多保留 3 趟未归档的旅行。请先归档一趟。'+(draft?'你的草稿仍在。':'');
 return 'You can keep up to 3 active trips. Archive one in My Journeys to free a space.'+(draft?' Your draft is still here.':'');
}
export function assertActiveJourneySpace(storage:ReadStorage,options?:{draft?:boolean}){
 if(activeJourneysFull(storage))throw Error(activeJourneyLimitMessage(options));
}
