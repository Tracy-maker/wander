import {workspaceLocalStorage} from './deviceWorkspaceScope.ts';
// Shared snapshot/protection boundary for What If previews. The saved itinerary is re-read before applying changes.
import {favoriteTripCity,withLegacyEventDates} from './itineraryFavorites';
import {destinationSavedEvents} from './itineraryDestination';
import {inspectTripCopy,readItineraries,tripDate,type SavedItinerary} from './pipItinerary.mjs';
import {parseStoredTrip,STORAGE} from './tripPlan.mjs';
import {lifecycleKey,readTripLifecycleForWrite} from './tripLifecycle.mjs';
import type {SimulationContext} from './whatIfSimulation';
import type {StaySimulation} from './whatIfStayEvidence';
import type {ScenarioUndo} from './whatIfReview';
import type {DeferredStop} from './whatIfDeferred';
import {stopChangeProtection} from './whatIfStops';
import type {confirmWalkLess,WalkLookup} from './walkLessSimulation';
import {walkNetworkLookup} from './walkingNetworkEvidence';
import {destinationClock} from '../app/components/TripAdjustment';

export type Undo=({kind:'walk';token:NonNullable<ReturnType<typeof confirmWalkLess>>['undo']}|{kind:'scenario';token:ScenarioUndo;deferred?:{before:DeferredStop[]|undefined;after:string}})&{selection:SimulationContext;ledger:string|null};
export type StaySelection={stay?:StaySimulation;readCurrentStaySimulation?:()=>StaySimulation|undefined};
export type Selection=Pick<SimulationContext,'dayId'|'movableIds'>&StaySelection&{userLocks?:readonly string[]};

export function freshContext(plan:SavedItinerary,selection:Selection,storage=workspaceLocalStorage()){
 storage.assertCurrent();
 const zone=favoriteTripCity(plan)?.zone;
 if(!zone)throw Error('Confirm the destination city in My Itinerary so we can use the correct local date.');
 const raw=storage.getItem(lifecycleKey(plan.id));
 const life=readTripLifecycleForWrite(plan.id,storage);
 if(raw!==null){
  const record=JSON.parse(raw);
  if(!record||!['planning','traveling','finished'].includes(record.stage)||
   (Array.isArray(record.visits)&&record.visits.length!==life.visits.length)||
   (Array.isArray(record.reviewedDates)&&record.reviewedDates.length!==life.reviewedDates.length))
   throw Error('Saved trip progress could not be checked safely.');
 }
 const ledger=storage.getItem(STORAGE);
 const {saved,expenses}=parseStoredTrip(ledger).trip;
 const legacy=withLegacyEventDates(plan,plan.days,destinationSavedEvents(favoriteTripCity(plan),saved));
 const {date:localToday,minute:localMinute}=destinationClock(zone);
 const {readCurrentStaySimulation,...provided}=selection;
 if(readCurrentStaySimulation&&JSON.stringify(provided.stay??null)!==JSON.stringify(readCurrentStaySimulation()??null))throw Error('Accommodation settings changed. Compare this day again.');
 const context={...provided,localToday,localMinute,lockedIds:[...new Set(selection.userLocks??[])]};
 context.lockedIds=legacy.flatMap((d,index)=>d.items.filter(i=>stopChangeProtection(i,life,context,plan,tripDate(plan.startDate,index),expenses)).map(i=>i.id));
 return {life,context,expenses,ledger,saved};
}

// Share the walking gateway budget between the rain candidate search and
// review. Cache both verified and missing links for this comparison only.
export function comparisonLookup(onDailyLimit?:()=>void):WalkLookup{
 const lookup=walkNetworkLookup(undefined,onDailyLimit);
 const legs=new Map<string,ReturnType<WalkLookup>>();
 return (query,signal)=>{
  signal.throwIfAborted();
  const key=JSON.stringify([query.origin,query.destination,query.date,query.time]);
  const cached=legs.get(key);
  if(cached)return cached;
  if(legs.size>=12)return Promise.resolve(null);
  const pending=lookup(query,signal);
  legs.set(key,pending);
  return pending;
 };
}
export function readForReview(plan:SavedItinerary,selection:Selection,storage=workspaceLocalStorage()){
 storage.assertCurrent();
 const raw=inspectTripCopy(storage,plan.id);
 const latest=readItineraries(storage).find(item=>item.id===plan.id);
 if(!latest)throw Error('This trip is no longer available on this device.');
 return {raw,latest,...freshContext(latest,selection,storage)};
}
