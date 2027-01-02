// Shared labels for What If previews and route comparisons; preserve existing formatting.
import {dayTimeSlot} from './tripClockTime.ts';
import {isUnpinnedMealSlot} from './whatIfMealWindows.ts';
import {compareEstimatedCosts} from './exchangeRates.ts';
import {foreignActivityEstimate,sameCurrencyActivityEstimate} from './activityEstimate.ts';
import type {EditableActivity} from './pipItinerary.mjs';
import type {WalkMetric} from './walkLessSimulation';

export const usesGeoapify=(...metrics:(WalkMetric|null|undefined)[])=>metrics.some(metric=>metric?.sources.includes('geoapify'));
export const lastEnd=(items:EditableActivity[])=>{const slot=dayTimeSlot(items.filter(item=>!isUnpinnedMealSlot(item)).at(-1)?.time??'');return slot&&slot.until>slot.from?slot.until:undefined;};
export const clockLabel=(value:number)=>[Math.floor(value/60),value%60].map(part=>String(part).padStart(2,'0')).join(':');
export const amountLabel=(value:number,currency:string)=>new Intl.NumberFormat('en-AU',{style:'currency',currency,currencyDisplay:'code'}).format(value);
export const km=(metres:number)=>(metres/1000).toFixed(2)+' km';
/** Readable durations without implying measurement precision beyond whole minutes. */
export function durationLabel(minutes:number){
 const rounded=Math.max(0,Math.round(minutes));
 if(rounded<60)return rounded+' min';
 const hours=Math.floor(rounded/60),rest=rounded%60;
 return hours+'h'+(rest?' '+rest+'m':'');
}
export const min=(seconds:number)=>durationLabel(Math.ceil(seconds/60));

/** Do not relabel a saved estimate in another currency as this trip's
 * currency. Legacy/imported records can carry an explicit different
 * optional/unpaid estimate currency. Without a verified shared FX snapshot,
 * show only comparable costs and identify the others separately. */
export function savedEstimateLabel(items:readonly EditableActivity[],currency:string,separator=' · '){
 const comparable:{amount:number;currency:string}[]=[];
 let unpriced=0,differentCurrency=0;
 for(const item of items){
  if(typeof item.estimate!=='number'||!Number.isFinite(item.estimate)||item.estimate<0){unpriced++;continue;}
  if(foreignActivityEstimate(item,currency)){differentCurrency++;continue;}
  const amount=sameCurrencyActivityEstimate(item,currency);
  if(amount===null){unpriced++;continue;}
  comparable.push({amount,currency});
 }
 const total=comparable.length?compareEstimatedCosts(null,comparable,comparable,currency):null;
 if(!differentCurrency&&!comparable.length)return 'Not recorded';
 const value=total?.status==='ok'?amountLabel(total.before,currency):'Not comparable';
 return [value,...(unpriced?[unpriced+' unpriced']:[]),...(differentCurrency?[differentCurrency+' different-currency '+(differentCurrency===1?'estimate':'estimates')]:[])].join(separator);
}


// Compare by stable activity ID. A removed or newly added item must not also
// count as kept/adjusted. Relative order ignores index shifts caused by removal.
export function journeyChanges(original:readonly EditableActivity[],alternative:readonly EditableActivity[]){
 const previous=new Map(original.map(item=>[item.id,item]));
 const next=new Map(alternative.map(item=>[item.id,item]));
 const originalOrder=original.filter(item=>next.has(item.id)).map(item=>item.id);
 const alternativeOrder=alternative.filter(item=>previous.has(item.id)).map(item=>item.id);
 const changed=new Set(alternative.filter(item=>{
  const old=previous.get(item.id);
  return !!old&&(JSON.stringify(old)!==JSON.stringify(item)||originalOrder.indexOf(item.id)!==alternativeOrder.indexOf(item.id));
 }).map(item=>item.id));
 const added=new Set(alternative.filter(item=>!previous.has(item.id)).map(item=>item.id));
 const skipped=new Set(original.filter(item=>!next.has(item.id)).map(item=>item.id));
 return {kept:originalOrder.length-changed.size,changed,added,skipped};
}
