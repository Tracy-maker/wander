import {MAX_DEFERRED_STOPS,tripDate,type DeferredKind,type DeferredStop,type EditableDay,type SavedItinerary} from './pipItinerary.ts';
export type {DeferredKind,DeferredStop} from './pipItinerary.ts';

export function withDeferredStops(plan:SavedItinerary,changedDays:EditableDay[],originalDayId:string,kind:DeferredKind):DeferredStop[]{
 const index=plan.days.findIndex(d=>d.id===originalDayId);
 const prior=plan.whatIfDeferred??[];
 if(index<0)throw Error('The saved day could not be found.');
 const kept=new Set(changedDays.flatMap(d=>d.items.map(s=>s.id)));
 const removed=plan.days[index].items.filter(s=>!kept.has(s.id));
 if(!removed.length)return prior;
 const next=[...prior,...removed.map(stop=>({stop:structuredClone(stop),originalDate:tripDate(plan.startDate,index),kind}))];
 if(next.length>MAX_DEFERRED_STOPS)throw Error('Your places for later list is full. The plan was not changed.');
 return next;
}

export const deferredStamp=(plan:Pick<SavedItinerary,'whatIfDeferred'>)=>JSON.stringify(plan.whatIfDeferred??[]);

/** undoScenario stamps the normalized itinerary; move the queue field to its
 * canonical position (after days, before id and createdAt). Caller MUST compare
 * deferredStamp of latest to the exact queue produced by the original Apply. */
export function restoreDeferredSnapshot(plan:SavedItinerary,prior:DeferredStop[]|undefined):SavedItinerary{
 const {whatIfDeferred:_,id,createdAt,...data}=plan;
 return {...data,...(prior?.length?{whatIfDeferred:prior}:{}),id,createdAt};
}

export function hideDeferredStop(plan:SavedItinerary,id:string,expectedStamp:string):DeferredStop[]|null {
 if(deferredStamp(plan)!==expectedStamp||!plan.whatIfDeferred?.some(item=>item.stop.id===id&&!item.hidden))return null;
 return plan.whatIfDeferred.map(item=>item.stop.id===id?{...item,hidden:true}:item);
}

export const deferReason:Readonly<Record<DeferredKind,string>>={
 rain:'Set aside for the weather.',sleep:'Set aside for a later start.',walk:'Set aside to make the walk shorter.',
 spend:'Set aside to spend less.',time:'Set aside to fit the available time.',skip:'Set aside at your request.',
};
