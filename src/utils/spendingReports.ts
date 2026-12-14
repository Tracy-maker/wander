import {tripDate} from './pipItinerary.mjs';
import type {SavedItinerary} from './pipItinerary.mjs';
import {localDay,shiftDay,shiftMonth,validDay} from './tripPlan.mjs';
import type {Expense,ExpenseCategory} from './tripPlan.mjs';
import {isRecordedExpense} from './tripInsights.ts';

export const plansForExpenseDay=(plans:readonly SavedItinerary[],day:unknown)=>validDay(day)
 ?plans.filter(plan=>plan.days.length>0&&day>=plan.startDate&&day<=tripDate(plan.startDate,plan.days.length-1))
 :[];

export function expenseAttribution(plans:readonly SavedItinerary[],day:string,choice:string|null,allowAutomatic=true){
 const candidates=plansForExpenseDay(plans,day);
 if(choice!==null&&(choice===''||plans.some(plan=>plan.id===choice)))return {candidates,selection:choice,needsChoice:false,automatic:false};
 if(candidates.length>1||(!allowAutomatic&&plans.length>0))return {candidates,selection:'',needsChoice:true,automatic:false};
 return {candidates,selection:candidates[0]?.id||'',needsChoice:false,automatic:candidates.length===1};
}

export type ReportPeriod='week'|'month';
export type SpendingScope={period:ReportPeriod;anchor:string}|{period:'trip';id:string};
export function spendingReportDates(period:ReportPeriod,day:string){
 if(!validDay(day))return null;
 if(period==='week'){
  const weekday=new Date(day+'T12:00:00Z').getUTCDay();
  const start=shiftDay(day,-((weekday+6)%7));
  return {start,end:shiftDay(start,6)};
 }
 const month=day.slice(0,7);
 return {start:month+'-01',end:shiftDay(shiftMonth(month,1)+'-01',-1)};
}
export function spendingReport(expenses:readonly Expense[],scope:SpendingScope,today=localDay()){
 const dates=scope.period==='trip'?null:spendingReportDates(scope.period,scope.anchor);
 const seen=new Set<string>();
 const totals=new Map<string,{amount:number;count:number;categories:Map<ExpenseCategory,number>}>();
 const records=expenses.filter(expense=>{
  if(seen.has(expense.id)||!isRecordedExpense(expense,today))return false;
  const matches=scope.period==='trip'?!!scope.id&&expense.itineraryId===scope.id:
   !!dates&&expense.day>=dates.start&&expense.day<=dates.end;
  if(!matches)return false;
  seen.add(expense.id);
  const row=totals.get(expense.currency)??{amount:0,count:0,categories:new Map()};
  row.amount+=expense.amount;row.count++;
  row.categories.set(expense.category,(row.categories.get(expense.category)??0)+expense.amount);
  totals.set(expense.currency,row);
  return true;
 }).sort((a,b)=>a.day.localeCompare(b.day));
 return {dates,records,totals:[...totals].sort(([a],[b])=>a.localeCompare(b)).map(([currency,row])=>({currency,...row}))};
}
