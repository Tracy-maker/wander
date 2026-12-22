// Shared labels for What If previews and route comparisons; preserve existing formatting.
import {dayTimeSlot} from './tripClockTime';
import {isUnpinnedMealSlot} from './whatIfMealWindows';
import type {EditableActivity} from './pipItinerary.mjs';
import type {WalkMetric} from './walkLessSimulation';

export const usesGeoapify=(...metrics:(WalkMetric|null|undefined)[])=>metrics.some(metric=>metric?.sources.includes('geoapify'));
export const lastEnd=(items:EditableActivity[])=>dayTimeSlot(items.filter(item=>!isUnpinnedMealSlot(item)).at(-1)?.time??'')?.until;
export const clockLabel=(value:number)=>[Math.floor(value/60),value%60].map(part=>String(part).padStart(2,'0')).join(':');
export const amountLabel=(value:number,currency:string)=>new Intl.NumberFormat('en-AU',{style:'currency',currency,currencyDisplay:'code'}).format(value);
export const km=(metres:number)=>(metres/1000).toFixed(2)+' km';
export const min=(seconds:number)=>Math.ceil(seconds/60)+' min';
