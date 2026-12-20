import {coordinate} from './mapData.mjs';
import {dayTimeSlot} from './tripClockTime.ts';
import type {EditableActivity} from './pipItinerary.ts';

type MealItem=Pick<EditableActivity,'title'|'category'|'place'|'time'|'eventListing'>;
const mealLabel=/^(?:breakfast|lunch|dinner)(?:\s*[·•]\s*place to choose|\s+break)$/i;
const mealCategory=/^(?:food|meal|breakfast|lunch|dinner)$/i;

/** Recognize generated meal slots, not ordinary food stops with missing pins. */
export function isUnpinnedMealSlot(item:MealItem){
 return !item.eventListing&&!coordinate(item.place?.latitude,item.place?.longitude)&&
  mealCategory.test(item.category.trim())&&mealLabel.test(item.title.trim());
}

/** A point-only meal reserves an estimated half-hour for feasibility checks.
 * Never write this estimate into the saved activity or infer opening hours. */
export function itinerarySlot(item:MealItem){
 const slot=dayTimeSlot(item.time);
 return slot&&isUnpinnedMealSlot(item)&&slot.from===slot.until?
  {from:slot.from,until:Math.min(1440,slot.until+30)}:slot;
}

export const mealDetourNote='Meal breaks stay in the plan. Walking totals cover known stops only; meal detours are not included.';

export function minutesOutsideMeals(items:readonly MealItem[],from:number,until:number){
 let available=until-from;
 for(const item of items){
  if(!isUnpinnedMealSlot(item))continue;
  const slot=itinerarySlot(item);
  if(!slot)return null;
  available-=Math.max(0,Math.min(until,slot.until)-Math.max(from,slot.from));
 }
 return available;
}
