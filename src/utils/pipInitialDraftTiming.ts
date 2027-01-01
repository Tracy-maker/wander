import {suggestInitialItineraryDay,type ItineraryTimeDraft,type TimeDraftEvidence} from './itineraryTimeEntry.ts';
import {assertArrivalChanges,assertScheduledEventChanges,tripDate,type EditableItinerary} from './pipItinerary.ts';
import type {EventCity} from './eventCities.mjs';
import {draftProtectedTimeIds,type PipReviewDraft} from './pipDraftReview.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import {visitPlanningWindow} from './itineraryVisitFeasibility.ts';

export type InitialDraftTiming={plan:EditableItinerary;days:{dayId:string;date:string;draft:ItineraryTimeDraft}[];basis:string;changed:boolean;needsReview:boolean};
export const initialDraftTimingBasis=(draft:PipReviewDraft)=>JSON.stringify([draft.plan,draft.timingReview??null]);

/** A preview only. Existing legacy clocks, explicitly edited rows, bookings and
 * events are anchors; model clocks can be replaced only by the reviewed result.
 * No provider calls or writes. Unplaced activities remain in the original day. */
export function initialDraftTiming(draft:PipReviewDraft,options:{city:EventCity|null;localToday:string;localMinute?:number;evidence?:TimeDraftEvidence}):InitialDraftTiming{
 const basis=initialDraftTimingBasis(draft);
 if(draft.kind!=='chat')return {plan:draft.plan,days:[],basis,changed:false,needsReview:false};
 const protectedIds=new Set(draftProtectedTimeIds(draft));
 const days:InitialDraftTiming['days']=[];
 const next={...draft.plan,days:draft.plan.days.map((day,index)=>{
  const machine=day.items.filter(stop=>!protectedIds.has(stop.id)).map(stop=>stop.id);
  const date=tripDate(draft.plan.startDate,index);
  if(date<options.localToday||!machine.length)return day;
  const proposal=suggestInitialItineraryDay(draft.plan,day.id,machine,{...options,start:540});
  // Defensive guard: only the exact known IDs may appear, without duplication.
  const byId=new Map(day.items.map(stop=>[stop.id,stop]));
  if(proposal.order.length!==day.items.length||new Set(proposal.order).size!==day.items.length||proposal.order.some(id=>!byId.has(id)))throw Error('The draft stops changed. Review the original itinerary again.');
  const unplaced=new Set(proposal.clearIds);
  const items=proposal.order.map(id=>{
   const stop=byId.get(id)!;
   if(protectedIds.has(id))return stop;
   const time=proposal.times[id]??(unplaced.has(id)?'':stop.time);
   return time===stop.time?stop:{...stop,time};
  });
  days.push({dayId:day.id,date,draft:proposal});
  return {...day,items};
 })};
 assertScheduledEventChanges(draft.plan,next);assertArrivalChanges(draft.plan,next);
 const needsReview=!!draft.timingReview&&!draft.timingReview.reviewed&&days.some(({dayId,draft:proposal})=>{
  const before=draft.plan.days.find(day=>day.id===dayId)!.items;
  return before.some(stop=>{
   if(protectedIds.has(stop.id)||!stop.time.trim()||!Object.hasOwn(proposal.times,stop.id)&&!proposal.clearIds.includes(stop.id))return false;
   const prior=dayTimeSlot(stop.time),window=visitPlanningWindow(stop);
   return !!prior&&(proposal.clearIds.includes(stop.id)||prior.from<window.opens||prior.until>window.closes||before.some(other=>{const slot=dayTimeSlot(other.time);return other.id!==stop.id&&slot&&prior.from<slot.until&&slot.from<prior.until;}));
  });
 });
 return {plan:next,days,basis,changed:JSON.stringify(next.days)!==JSON.stringify(draft.plan.days),needsReview};
}
