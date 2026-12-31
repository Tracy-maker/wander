import {isActualExpense} from './tripPlan.mjs';
import type {EditableItinerary} from './pipItinerary.mjs';
import type {Expense} from './tripPlan.mjs';
import type {StayDraft} from './stayDraft';
import {currencyDecimals} from './tripCurrency.mjs';
import {foreignActivityEstimate,sameCurrencyActivityEstimate} from './activityEstimate.ts';
import {stayCostEstimate} from './stayStorage.ts';
import {validateBudgetScope,type BudgetScope} from './budgetScope.ts';
import {summarizeStayFinance} from './stayFinance.ts';

export const budgetCategories=['Accommodation','Food & Drinks','Transportation','Attractions','Events & Activities','Shopping','Emergency Reserve','Other'] as const;
export type BudgetCategory=typeof budgetCategories[number];
export const budgetModes=['money-saver','balanced','comfort','custom'] as const;
export type BudgetMode=typeof budgetModes[number];
export type BudgetAllocation={mode:BudgetMode;weights?:Record<BudgetCategory,number>};
export const budgetModeLabels:Record<BudgetMode,string>={'money-saver':'Money Saver',balanced:'Balanced',comfort:'Comfort',custom:'Custom'};
const profiles={
 'money-saver':[30,25,12,8,5,3,12,5],
 balanced:[32,24,13,10,8,4,6,3],
 comfort:[38,25,18,6,5,3,4,1],
} as const;
export const defaultWeights=Object.fromEntries(budgetCategories.map((c,i)=>[c,profiles.balanced[i]])) as Record<BudgetCategory,number>;
export function validateBudgetAllocation(raw:unknown):BudgetAllocation|undefined{
 if(!raw||typeof raw!=='object')return;
 const {mode,weights}=raw as Partial<BudgetAllocation>;
 if(!mode||!budgetModes.includes(mode))return;
 if(mode!=='custom')return {mode};
 if(!weights||!budgetCategories.every(c=>Number.isInteger(weights[c])&&weights[c]>=0&&weights[c]<=100)||budgetCategories.reduce((n,c)=>n+weights[c],0)!==100)return;
 return {mode,weights:Object.fromEntries(budgetCategories.map(c=>[c,weights[c]])) as Record<BudgetCategory,number>};
}
export const plannedCategory=(raw:string):BudgetCategory=>{
 const word=raw.toLowerCase();
 if(/hotel|stay|accommodation|lodging/.test(word))return 'Accommodation';
 if(/food|meal|restaurant|drink|grocer|breakfast|lunch|dinner|cafe|café/.test(word))return 'Food & Drinks';
 if(/transport|fuel|train|flight|taxi|bus|travel fee|car hire/.test(word))return 'Transportation';
 if(/event|concert|festival|performance|show|activity/.test(word))return 'Events & Activities';
 if(/ticket|attraction|museum|sight|tour|gallery|culture|nature|outdoor/.test(word))return 'Attractions';
 if(/shop|souvenir/.test(word))return 'Shopping';
 if(/emergency/.test(word))return 'Emergency Reserve';
 return 'Other';
};
/** Largest remainder in minor units; every cent is assigned exactly once. */
export function splitBudget(total:number,weights:number[]):number[]{
 if(!weights.length)return [];
 const denominator=weights.reduce((a,b)=>a+b,0);
 if(denominator<=0)return weights.map(()=>0);
 const raw=weights.map(n=>total*n/denominator),out=raw.map(Math.floor);
 const order=raw.map((n,i)=>({i,r:n-out[i]})).sort((a,b)=>b.r-a.r||a.i-b.i);
 let remaining=total-out.reduce((n,c)=>n+c,0);
 for(let i=0;remaining>0&&i<order.length;i++,remaining--)out[order[i].i]++;
 return out;
}
/** All amounts here are minor-unit planning ceilings, never market prices. */
export function budgetEnvelope(total:number,mode:BudgetMode='balanced',people=1,scope?:BudgetScope,known:readonly number[]=[],weights?:number[]){
 const raw=[...(weights??profiles[mode==='custom'?'balanced':mode])];
 const excluded=scope?.accommodation==='excluded';
 const fixed=raw.map((_,i)=>i===6?(scope?.reserve?.minor??0):i===0&&!excluded?known[0]??0:0);
 if(excluded)raw[0]=0;
 // Preserve explicit custom percentages unless the traveler separately supplied an explicit reserve/exclusion.
 if(mode==='custom'&&!scope?.reserve&&!excluded)return {targets:splitBudget(total,raw),minimum:fixed.reduce((a,b)=>a+b,0),fixedShortfall:Math.max(0,fixed.reduce((a,b)=>a+b,0)-total)};
 const minimum=fixed.reduce((a,b)=>a+b,0);
 const priorities=raw.map((v,i)=>i===6&&scope?.reserve?0:i===0&&excluded?0:v*((i===1||i===3||i===4)?Math.min(1.5,1+(Math.max(1,people)-1)*.1):1));
 // Infeasible fixed costs are honestly flagged. A target never means a committed charge was reduced.
 const distributed=minimum>total?splitBudget(total,fixed):splitBudget(total-minimum,priorities.some(Boolean)?priorities:raw.map((_,i)=>i===7?1:0));
 const targets=minimum>total?distributed:distributed.map((n,i)=>n+fixed[i]);
 return {targets,minimum,fixedShortfall:Math.max(0,minimum-total)};
}
export function pipBudgetEnvelope(budget:{amount:number;currency:string},days:number,people:number,mode:BudgetMode='balanced',scope?:BudgetScope){
 const total=Math.round(budget.amount*10**currencyDecimals(budget.currency));
 const envelope=budgetEnvelope(total,mode,people,scope);
 const categories=Object.fromEntries(budgetCategories.map((category,i)=>[category,envelope.targets[i]]));
 const byDay=budgetCategories.map((category,i)=>splitBudget(envelope.targets[i],Array.from({length:days},(_,j)=>category==='Accommodation'?(days===1||j<days-1?1:0):category==='Transportation'?(j===0||j===days-1?2:1):1)));
 return {currency:budget.currency,groupTotalMinor:total,categoryTargetsMinor:categories,
  mealTargetsMinor:Object.fromEntries(['breakfast','lunch','dinner'].map((meal,i)=>[meal,splitBudget(categories['Food & Drinks'],[25,35,40])[i]])),
  dayTargetsMinor:Array.from({length:days},(_,day)=>byDay.reduce((sum,values)=>sum+values[day],0)),tripDays:days,travelers:people,mode,scope:scope??{},fixedShortfallMinor:envelope.fixedShortfall,
  basis:'Group planning ceilings for the whole trip; not quotes or prices. Unknown costs remain unknown. Scope not stated means ask/review, not zero.'};
}
const inScope=(category:BudgetCategory,title:string,scope?:BudgetScope)=>!(category==='Accommodation'&&scope?.accommodation==='excluded')&&!(category==='Transportation'&&scope?.airfare==='excluded'&&/\b(?:flight|airfare)\b|机票/iu.test(title));
const dayAt=(start:string,i:number)=>new Date(Date.parse(start+'T00:00:00Z')+86400000*i).toISOString().slice(0,10);
export function buildBudgetAllocation(plan:EditableItinerary,expenses:readonly Expense[]=[],stayRead:readonly StayDraft[]|null=[],allocation=plan.budgetAllocation,today=new Date().toISOString().slice(0,10),tripId?:string){
 const stays=stayRead??[],useStayEstimates=stayRead===null||stays.length>0;
 const preference=validateBudgetAllocation(allocation)??{mode:'balanced' as const};
 const factor=10**currencyDecimals(plan.currency),total=Math.round(plan.budget*factor);
 const scope=validateBudgetScope(plan.budgetScope,plan.currency,plan.travelerCount??1);
 const dates=plan.days.map((_,i)=>dayAt(plan.startDate,i));
 const rawWeights=preference.mode==='custom'?budgetCategories.map(c=>preference.weights![c]):[...profiles[preference.mode]];
 const seen=new Set<string>();
 const eligible=tripId?expenses.filter(e=>e.itineraryId===tripId&&isActualExpense(e,today)&&e.currency===plan.currency&&Number.isSafeInteger(e.amount)&&e.amount>0&&!seen.has(e.id)&&(seen.add(e.id),true)):[];
 const known=budgetCategories.map(()=>0),unknown=budgetCategories.map(()=>0),unverifiedZero=budgetCategories.map(()=>0);
 const nights=dates.map(d=>stays.filter(s=>s.checkIn&&s.checkOut&&d>=s.checkIn&&d<s.checkOut).length);
 const dayWeights=budgetCategories.map((category,index)=>dates.map((_,i)=>{
  const items=plan.days[i].items.filter(s=>plannedCategory(s.category)===category);
  if(category==='Accommodation')return stays.length?(nights[i]||0):(dates.length===1||i<dates.length-1?1:0);
  if(category==='Food & Drinks')return 3+items.length;
  if(category==='Transportation')return (i===0||i===dates.length-1?2:1)+items.length;
  if(category==='Emergency Reserve')return 1;
  return 1+items.length*(index===3||index===4?2:1);
 }));
 for(const d of plan.days)for(const s of d.items){
  const i=budgetCategories.indexOf(plannedCategory(s.category));
  // Structured stays, not a second lodging activity line, are the source of hotel cost.
  if(i===0&&useStayEstimates||!inScope(budgetCategories[i],s.title,scope))continue;
  const estimate=sameCurrencyActivityEstimate(s,plan.currency);
  if(estimate===null)unknown[i]++;else if(estimate===0)unverifiedZero[i]++;else known[i]+=Math.round(estimate*factor);
 }
 if(stayRead===null&&scope?.accommodation!=='excluded')unknown[0]++;
 for(const s of stays){
  if(scope?.accommodation==='excluded')continue;
  const cost=stayCostEstimate(s);
  if(cost.totalMinor===null||cost.currency!==plan.currency){unknown[0]++;continue;}
  known[0]+=cost.totalMinor;
 }
 // Preset targets respond to the party and priced itinerary. Custom percentages
 // are explicit user instructions and are never adjusted automatically.
 const people=Math.max(1,plan.travelerCount??1);
 const weightSum=rawWeights.reduce((n,v)=>n+v,0);
 const adjustedWeights=rawWeights.map((weight,i)=>{
  if(preference.mode==='custom')return weight;
  const priceShare=total>0?Math.min(100,known[i]*weightSum/total):0;
  return Math.max(weight,priceShare);
 });
 // A known structured stay and a linked payment refer to the same lodging, not two costs.
 const stayFinance=summarizeStayFinance(stays,expenses,tripId??'',today);
 const committed=stayFinance.rows.reduce((sum,row)=>sum+Math.max(row.estimate?.currency===plan.currency?row.estimate.total:0,row.paid.find(p=>p.currency===plan.currency)?.total??0),0);
 const floor=[...known];floor[0]=Math.max(known[0],committed);
 const envelope=budgetEnvelope(total,preference.mode,people,scope,floor,adjustedWeights);
 const targets=envelope.targets;
 const days=dates.map((date,i)=>{
  const stops=plan.days[i].items.filter(stop=>(!useStayEstimates||plannedCategory(stop.category)!=='Accommodation')&&inScope(plannedCategory(stop.category),stop.title,scope));
  const costs=budgetCategories.map(category=>stops.filter(stop=>plannedCategory(stop.category)===category).map(stop=>sameCurrencyActivityEstimate(stop,plan.currency)));
  const knownByCategory=costs.map(rows=>rows.reduce<number>((sum,n)=>sum+Math.round((n??0)*factor),0));
  // A legacy numerical zero with no admission evidence is not confirmation of a free activity.
  const unknownByCategory=costs.map(rows=>rows.filter(n=>n===null||n===0).length);
  return {date,allocation:0,actual:eligible.filter(e=>e.day===date).reduce((n,e)=>n+e.amount,0),
   known:knownByCategory.reduce((a,b)=>a+b,0),unknown:costs.flat().filter(n=>n===null).length,fullKnown:knownByCategory.reduce((a,b)=>a+b,0),fullUnknown:unknownByCategory.reduce((a,b)=>a+b,0),knownByCategory,unknownByCategory,activities:plan.days[i].items.length,
   categoryTargets:budgetCategories.map(()=>0),cumulativeKnown:0,remainingKnown:0};
 });
 let unassignedStayKnown=0,unassignedStayUnknown=stayRead===null&&scope?.accommodation!=='excluded'?1:0;
 for(const stay of stays){
  if(scope?.accommodation==='excluded')continue;
  const cost=stayCostEstimate(stay);
  const count=cost.nights,indices=dates.flatMap((d,i)=>stay.checkIn&&stay.checkOut&&d>=stay.checkIn&&d<stay.checkOut?[i]:[]);
  if(cost.totalMinor===null||cost.currency!==plan.currency){if(indices.length){days[indices[0]].fullUnknown++;days[indices[0]].unknownByCategory[0]++;}else unassignedStayUnknown++;continue;}
  if(count===null||!indices.length){unassignedStayKnown+=cost.totalMinor;continue;}
  const nightly=Math.floor(cost.totalMinor/count),remainder=cost.totalMinor%count;
  let assigned=0;
  const origin=Date.parse(stay.checkIn!);
  for(const j of indices){const index=(Date.parse(dates[j])-origin)/86400000,n=nightly+(index<remainder?1:0);days[j].fullKnown+=n;days[j].knownByCategory[0]+=n;assigned+=n;}
  unassignedStayKnown+=cost.totalMinor-assigned;
 }
 const categories=budgetCategories.map((category,i)=>{
  const weights=dayWeights[i],split=splitBudget(targets[i],weights.some(Boolean)?weights:dates.map(()=>1));
  split.forEach((n,j)=>{days[j].allocation+=n;days[j].categoryTargets[i]=n;});
  const actual=eligible.filter(e=>plannedCategory(e.category)===category).reduce((n,e)=>n+e.amount,0);
  return {category,target:targets[i],known:known[i],unknown:unknown[i],unverifiedZero:unverifiedZero[i],actual,necessary:i<=2||i===6};
 });
 let cumulative=0;
 for(const day of days){cumulative+=day.fullKnown;day.cumulativeKnown=cumulative;day.remainingKnown=total-cumulative;}
 const spent=eligible.reduce((n,e)=>n+e.amount,0);
 const totalKnown=known.reduce((a,b)=>a+b,0),reserve=targets[6];
 const scopeSpent=eligible.filter(e=>inScope(plannedCategory(e.category),e.name,scope)).reduce((n,e)=>n+e.amount,0);
 const futureDays=dates.filter(d=>d>=today).length;
 const accommodationExcluded=scope?.accommodation==='excluded';
 const hasLegacyLodging=!useStayEstimates&&(known[0]>0||unknown[0]>0||unverifiedZero[0]>0);
 const pendingAccommodation=accommodationExcluded?0:stayRead===null||hasLegacyLodging?null:
  stayFinance.rows.every(row=>row.estimatedPending?.currency===plan.currency)?stayFinance.rows.reduce((n,row)=>n+(row.estimatedPending?.total??0),0):null;
 // An unassigned payment might already cover part of an estimated stay. Until the
 // traveler links it, subtracting both the payment and the unpaid estimate as if
 // separate charges can understate the remaining budget. Missing, mixed-currency
 // or unreadable lodging must also never be silently treated as zero unpaid cost.
 const linkedPaymentIds=new Set(stays.flatMap(stay=>stay.paymentIds??[]));
 const unlinkedLodging=Boolean(tripId&&stays.length&&expenses.some(e=>e.itineraryId===tripId&&e.category==='Accommodation'&&isActualExpense(e,today)&&!linkedPaymentIds.has(e.id)));
 const foreignInScope=Boolean(tripId&&expenses.some(e=>e.itineraryId===tripId&&isActualExpense(e,today)&&e.currency!==plan.currency&&Number.isSafeInteger(e.amount)&&e.amount>0&&inScope(plannedCategory(e.category),e.name,scope)));
 const remainingDailyTargetReason=!futureDays?null:foreignInScope?'mixed-payments':accommodationExcluded?null:stayRead===null?'lodging-unavailable':
  hasLegacyLodging?'legacy-lodging':pendingAccommodation===null?'lodging-uncertain':
  unlinkedLodging&&pendingAccommodation>0?'unlinked-payment':null;
 const scopeWarning=scope?.accommodation==='prepaid'||scope?.airfare==='prepaid';
 return {preference,total,categories,days,spent,balance:total-spent,scope,scopeWarning,known:totalKnown,knownBalance:total-totalKnown,reserve,
  fixedShortfall:envelope.fixedShortfall,commitment:scope?.accommodation==='excluded'?0:floor[0],scopeSpent,scopeBalance:total-scopeSpent,knownReserveShortfall:Math.max(0,totalKnown-known[6]+reserve-total),unassignedStayKnown,unassignedStayUnknown,pendingAccommodation,
  remainingDailyTarget:futureDays&&pendingAccommodation!==null&&!remainingDailyTargetReason?Math.floor(Math.max(0,total-scopeSpent-reserve-pendingAccommodation)/futureDays):null,remainingDailyTargetReason,
  foreignEstimateCount:plan.days.flatMap(day=>day.items).filter(stop=>(!useStayEstimates||plannedCategory(stop.category)!=='Accommodation')&&foreignActivityEstimate(stop,plan.currency)).length,foreignCount:tripId?expenses.filter(e=>e.itineraryId===tripId&&isActualExpense(e,today)&&e.currency!==plan.currency).length:0};
}

/** Category and forecast estimates both use a structured stay when present.
 * A missing account-scoped read is not the same as an empty stay collection.
 * No inferred currency conversion or actual payment is included. */
export function budgetPlanningForecast(plan:EditableItinerary,stayRead:readonly StayDraft[]|null){
 const stays=stayRead??[],useStayEstimates=stayRead===null||stays.length>0;
 const scope=validateBudgetScope(plan.budgetScope,plan.currency,plan.travelerCount??1);
 const activity=plan.days.flatMap(day=>day.items).filter(stop=>(!useStayEstimates||plannedCategory(stop.category)!=='Accommodation')&&inScope(plannedCategory(stop.category),stop.title,scope));
 const amounts=activity.map(stop=>sameCurrencyActivityEstimate(stop,plan.currency));
 const priced=amounts.filter((n):n is number=>n!==null&&n>0);
 const activityMinor=priced.reduce((sum,n)=>sum+Math.round(n*10**currencyDecimals(plan.currency)),0);
 const totals=new Map<string,number>();
 if(priced.length&&Number.isSafeInteger(activityMinor))totals.set(plan.currency,activityMinor);
 let missingStay=stayRead===null&&scope?.accommodation!=='excluded'?1:0;
 for(const stay of stays){
  if(scope?.accommodation==='excluded')continue;
  const cost=stayCostEstimate(stay);
  if(cost.totalMinor===null||!cost.currency){missingStay++;continue;}
  totals.set(cost.currency,(totals.get(cost.currency)??0)+cost.totalMinor);
 }
 return {activityCount:activity.length,pricedCount:priced.length,activityMinor,foreignCount:activity.filter(stop=>foreignActivityEstimate(stop,plan.currency)).length,
  rows:[...totals].map(([currency,total])=>({currency,total})),knownInBudgetCurrency:totals.get(plan.currency),
  staysUnavailable:stayRead===null,structuredStays:stays.length>0,partial:missingStay>0||priced.length<activity.length};
}
