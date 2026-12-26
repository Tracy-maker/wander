import {isActualExpense,CATEGORIES,CURRENCIES,localDay,money,shiftMonth,validDay} from './tripPlan.mjs';
import {currencyDecimals} from './tripCurrency.mjs';
import type {Expense,ExpenseCategory} from './tripPlan.mjs';
import type {SavedItinerary} from './pipItinerary.mjs';
import type {TripLifecycle} from './tripLifecycle.mjs';
import {coordinate} from './mapData.mjs';
import {exactDestinationCity,isPinOutsideTripCity} from './itineraryDestination.ts';

export function tripHistory(plans:readonly SavedItinerary[],states:ReadonlyMap<string,TripLifecycle>){
 const archived=plans.flatMap(plan=>{
  const life=states.get(plan.id);
  if(life?.stage!=='finished'||!life.report)return [];
  const {from,to,days,planned,unconfirmed}=life.report;
  const reviewed=new Set(life.reviewedDates.filter(day=>day>=from&&day<=to)).size;
  return [{id:plan.id,name:plan.name,destination:plan.destination,from,to,finishedOn:life.finishedOn,
   days,reviewed,planned,confirmed:planned-unconfirmed,visits:life.visits.length}];
 }).sort((a,b)=>b.finishedOn.localeCompare(a.finishedOn)||b.from.localeCompare(a.from)||a.id.localeCompare(b.id));
 const sum=(pick:(entry:typeof archived[number])=>number)=>archived.reduce((total,entry)=>total+pick(entry),0);
 const traveling=plans.filter(plan=>states.get(plan.id)?.stage==='traveling').length;
 return {saved:plans.length,traveling,planning:plans.length-archived.length-traveling,
  archived,plannedStops:sum(row=>row.planned),confirmedStops:sum(row=>row.confirmed),
  visits:sum(row=>row.visits),days:sum(row=>row.days),reviewed:sum(row=>row.reviewed)};
}

export const isRecordedExpense=(expense:Expense,today=localDay())=>CURRENCIES.includes(expense.currency)&&CATEGORIES.includes(expense.category)
 && Number.isSafeInteger(expense.amount)&&expense.amount>0&&isActualExpense(expense,today);

const budgetIntent=(plan:SavedItinerary)=>plan.budget===0?plan.budgetIntent:undefined;
export const plannedBudgetIntentLabel=(intent:SavedItinerary['budgetIntent'])=>intent==='free'?'Free activities only':intent==='later'?'Decide later':'';

function plannedMinorUnits(plan:SavedItinerary){
 const amount=Math.round(plan.budget*10**currencyDecimals(plan.currency));
 return Number.isSafeInteger(amount)&&(amount>0||amount===0&&plan.budgetIntent==='zero')&&CURRENCIES.includes(plan.currency)?amount:undefined;
}

export function insightCurrencies(plans:readonly SavedItinerary[],expenses:readonly Expense[],today=localDay()){
 const codes=new Set(expenses.filter(expense=>isRecordedExpense(expense,today)).map(expense=>expense.currency));
 for(const plan of plans)if(plannedMinorUnits(plan)!==undefined)codes.add(plan.currency);
 return [...codes].sort();
}

export function availableMonths(expenses:readonly Expense[],currency:string,today=localDay()){
 return [...new Set(expenses.filter(row=>row.currency===currency&&isRecordedExpense(row,today)).map(row=>row.day.slice(0,7)))].sort().reverse();
}

export function spendingInsights(
 plans:readonly SavedItinerary[],expenses:readonly Expense[],currency:string,endingMonth:string,category?:ExpenseCategory,today=localDay(),
){
 const recorded=expenses.filter(expense=>expense.currency===currency&&isRecordedExpense(expense,today));
 const linked=new Map<string,{spent:number;count:number}>();
 const categories=new Map<ExpenseCategory,number>(),byMonth=new Map<string,number>();
 for(const item of recorded){
  const month=item.day.slice(0,7);
  if(item.itineraryId){
   const row=linked.get(item.itineraryId)??{spent:0,count:0};
   linked.set(item.itineraryId,{spent:row.spent+item.amount,count:row.count+1});
  }
  if(month===endingMonth)categories.set(item.category,(categories.get(item.category)??0)+item.amount);
  if(!category||item.category===category)byMonth.set(month,(byMonth.get(month)??0)+item.amount);
 }
 const months=validDay(endingMonth+'-01')
  ?Array.from({length:6},(_,index)=>shiftMonth(endingMonth,index-5))
   .filter(month=>validDay(month+'-01')).map(month=>({month,amount:byMonth.get(month)??0}))
  :[];
 const comparison=plans.flatMap(plan=>{
  const target=plan.currency===currency?plannedMinorUnits(plan):undefined;
  const row=linked.get(plan.id);
  const intent=plan.currency===currency?budgetIntent(plan):undefined;
  return target===undefined&&!row?[]:[{id:plan.id,name:plan.name,budget:target,budgetIntent:intent,spent:row?.spent,count:row?.count??0,
   balance:target!==undefined&&row?target-row.spent:undefined}];
 }).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 return {
  months,comparison,
  categories:[...categories].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])),
 };
}


type CurrencyBreakdown={currency:string;total:number;count:number;categories:[ExpenseCategory,number][];days:[string,number][]};
export type TripReportSpending={
 budget?:{currency:string;planned:number;recorded?:number;balance?:number};
 budgetIntent?:SavedItinerary['budgetIntent'];
 currencies:CurrencyBreakdown[];
};

// Only linked, validated ledger records count, including advance purchases.
// Historical zero budgets had no intent. Only display an explicit choice for new plans.
export function tripReportSpending(plan:SavedItinerary,expenses:readonly Expense[],today=localDay()):TripReportSpending{
 const byCode=new Map<string,{total:number;count:number;categories:Map<ExpenseCategory,number>;days:Map<string,number>}>();
 for(const expense of expenses){
  if(expense.itineraryId!==plan.id||!isRecordedExpense(expense,today))continue;
  const row=byCode.get(expense.currency)??{total:0,count:0,categories:new Map<ExpenseCategory,number>(),days:new Map<string,number>()};
  row.total+=expense.amount;
  row.count++;
  row.categories.set(expense.category,(row.categories.get(expense.category)??0)+expense.amount);
  row.days.set(expense.day,(row.days.get(expense.day)??0)+expense.amount);
  byCode.set(expense.currency,row);
 }
 const currencies=[...byCode].sort(([a],[b])=>a.localeCompare(b)).map(([currency,row])=>({
  currency,total:row.total,count:row.count,categories:[...row.categories].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])),
  days:[...row.days].sort(([a],[b])=>a.localeCompare(b)),
 }));
 const planned=plannedMinorUnits(plan);
 const recorded=byCode.get(plan.currency)?.total;
 const intent=budgetIntent(plan);
 return {currencies,...(planned!==undefined?{budget:{currency:plan.currency,planned,...(recorded!==undefined?{recorded,balance:planned-recorded}:{})}}:intent?{budgetIntent:intent}:{})};
}

export function tripReportHasOtherCurrencies(report:TripReportSpending){
 return !!report.budget&&report.currencies.some(row=>row.currency!==report.budget?.currency);
}

export function tripReportBalanceLabel(report:TripReportSpending){
 const budget=report.budget;
 if(!budget||budget.balance===undefined)return null;
 if(budget.balance<0)return 'Over budget in '+budget.currency;
 return tripReportHasOtherCurrencies(report)?'Difference before other currencies':'Remaining against recorded payments';
}

export const mixedTripCurrencyNote='Other currencies are not included in this budget comparison. It is not a total trip balance.';

export function tripReportSpendingText(report:TripReportSpending){
 const amount=(n:number,c:string)=>money(n,c)+' '+c;
 const budget=report.budget;
 return [
  'Budget and linked payments:',
  'Only linked payments are included. Currency amounts are not converted.',
  budget?'Planned budget: '+amount(budget.planned,budget.currency):report.budgetIntent?'Planned budget: '+plannedBudgetIntentLabel(report.budgetIntent):'No budget set.',
  ...(budget?[budget.recorded===undefined?'No linked payments in the budget currency.':'Recorded against budget: '+amount(budget.recorded,budget.currency)]:[]),
  ...(budget&&budget.balance!==undefined?[tripReportBalanceLabel(report)+': '+amount(Math.abs(budget.balance),budget.currency)]:[]),
  ...(tripReportHasOtherCurrencies(report)?[mixedTripCurrencyNote]:[]),
  ...report.currencies.flatMap(row=>[
   'Linked payments in '+row.currency+': '+amount(row.total,row.currency),
   ...row.categories.map(([label,total])=>label+': '+amount(total,row.currency)),
   'By payment date (days with records only):',
   ...row.days.map(([day,total])=>day+': '+amount(total,row.currency)),
  ]),
  ...(!report.currencies.length?['No linked payments recorded.']:[]),
 ].join('\n');
}


// Visits provide the proof of arrival. Pin only an exact saved stop and place
// match; a title match, an unchecked itinerary pin or a deleted/replaced stop
// is not sufficient evidence. The coordinates come from the saved pin, not GPS.
export function tripReportVisitMap(plan:SavedItinerary,life:TripLifecycle){
 const stops=new Map(plan.days.flatMap(day=>day.items.map(stop=>[stop.id,stop] as const)));
 const city=plan.destinationCity??exactDestinationCity(plan.destination);
 const visits=life.stage==='finished'?[...life.visits].sort((a,b)=>a.date.localeCompare(b.date)):[];
 const points=visits.flatMap((visit,index)=>{
  const pin=stops.get(visit.id)?.place;
  const point=pin&&visit.placeId===pin.id&&!isPinOutsideTripCity(city,pin)?coordinate(pin.latitude,pin.longitude):null;
  return point?[{...point,id:visit.id,title:visit.title,date:visit.date,n:index+1}]:[];
 });
 return {points,unmapped:visits.length-points.length};
}

export function tripReportDailyBars(days:ReadonlyArray<readonly [string,number]>){
 const maximum=Math.max(0,...days.map(([,amount])=>amount));
 return days.map(([date,amount])=>({date,amount,percent:maximum>0?100*amount/maximum:0}));
}
