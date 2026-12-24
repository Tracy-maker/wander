import type {StayDraft} from './stayDraft.ts';
import {stayCostEstimate} from './stayStorage.ts';
import {isRecordedExpense} from './tripInsights.ts';
import {localDay,money,type Expense} from './tripPlan.mjs';

export type StayCurrencyTotal={currency:string;total:number};
function totals(rows:readonly StayCurrencyTotal[]){
 const grouped=new Map<string,number>();
 for(const {currency,total} of rows)grouped.set(currency,(grouped.get(currency)??0)+total);
 return [...grouped].sort(([a],[b])=>a.localeCompare(b)).map(([currency,total])=>({currency,total}));
}
export function validAccommodationExpense(expense:Expense,tripId:string,today=localDay()){
 return expense.itineraryId===tripId&&expense.category==='Accommodation'&&isRecordedExpense(expense,today);
}
/** Only a ledger entry already associated with the same trip is linkable, and at most once. */
export function eligibleStayPayments(stays:readonly StayDraft[],expenses:readonly Expense[],tripId:string,today=localDay()){
 const assigned=new Set(stays.flatMap(stay=>stay.paymentIds??[]));
 return expenses.filter(expense=>validAccommodationExpense(expense,tripId,today)&&!assigned.has(expense.id));
}
export function linkStayPayment(stays:readonly StayDraft[],stayId:string,payment:Expense,tripId:string,today=localDay()):StayDraft[]|null{
 const target=stays.find(stay=>stay.id===stayId);
 if(!target||!validAccommodationExpense(payment,tripId,today)||!eligibleStayPayments(stays,[payment],tripId,today).length||(target.paymentIds?.length??0)>=100)return null;
 return stays.map(stay=>stay.id===stayId?{...stay,paymentIds:[...(stay.paymentIds??[]),payment.id]}:stay);
}
export function unlinkStayPayment(stays:readonly StayDraft[],stayId:string,paymentId:string){
 return stays.map(stay=>stay.id===stayId?{...stay,paymentIds:(stay.paymentIds??[]).filter(id=>id!==paymentId)}:stay);
}
/** A retry of the same actual payment should attach, not create a second ledger entry.
 * A legitimate same-day identical payment can still be logged separately in Daily Spending. */
export function duplicateStayPayment(expenses:readonly Expense[],candidate:Expense){
 return expenses.find(expense=>expense.id===candidate.id||(!expense.status&&
  expense.itineraryId===candidate.itineraryId&&expense.category==='Accommodation'&&candidate.category==='Accommodation'&&
  expense.day===candidate.day&&expense.currency===candidate.currency&&expense.amount===candidate.amount&&
  expense.name.trim().toLocaleLowerCase()===candidate.name.trim().toLocaleLowerCase()));
}
/** Planning amounts and actuals are separately aggregated in original units. A foreign or missing
 * receipt prevents inferring a balance; current exchange rates never become recorded payments. */
export function summarizeStayFinance(stays:readonly StayDraft[],expenses:readonly Expense[]|null,tripId:string,today=localDay()){
 const available=new Map((expenses??[]).filter(expense=>validAccommodationExpense(expense,tripId,today)).map(expense=>[expense.id,expense]));
 const seen=new Set<string>();
 const rows=stays.map(stay=>{
  const cost=stayCostEstimate(stay);
  const payments:Expense[]=[],missingPaymentIds:string[]=[];
  for(const id of stay.paymentIds??[]){
   const expense=available.get(id);
   if(expense&&!seen.has(id)){seen.add(id);payments.push(expense);}else missingPaymentIds.push(id);
  }
  const paid=totals(payments.map(expense=>({currency:expense.currency,total:expense.amount})));
  const estimate=cost.totalMinor!==null&&cost.currency?{currency:cost.currency,total:cost.totalMinor}:null;
  const canEstimatePending=expenses!==null&&!missingPaymentIds.length&&estimate!==null&&paid.every(row=>row.currency===estimate.currency);
  const estimatedPending=canEstimatePending?{currency:estimate!.currency,total:Math.max(0,estimate!.total-(paid[0]?.total??0))}:null;
  return {id:stay.id,name:stay.name,checkIn:stay.checkIn,checkOut:stay.checkOut,nights:cost.nights,estimate,paid,payments,missingPaymentIds,estimatedPending};
 });
 return {rows,estimated:totals(rows.flatMap(row=>row.estimate?[row.estimate]:[])),recorded:totals(rows.flatMap(row=>row.paid)),estimatedPending:totals(rows.flatMap(row=>row.estimatedPending?[row.estimatedPending]:[])),unknownEstimate:rows.filter(row=>row.estimate===null).length,unknownPending:rows.filter(row=>row.estimatedPending===null).length,actualsAvailable:expenses!==null};
}
export type StayFinance=ReturnType<typeof summarizeStayFinance>;
const fmt=(row:StayCurrencyTotal)=>money(row.total,row.currency)+' '+row.currency;
/** Report-safe lodging summary. Never include addresses, map pins, notes, payment IDs or booking details. */
export function stayFinanceReportText(summary:StayFinance){
 if(!summary.rows.length)return '';
 return ['Accommodation (saved plans, not proof of check-in):',
  ...summary.rows.flatMap(row=>[`${row.name} · ${row.checkIn??'Check-in not set'} to ${row.checkOut??'Checkout not set'} · ${row.nights===null?'Nights not set':row.nights+' '+(row.nights===1?'night':'nights')}`,
   row.estimate?'Estimated lodging: '+fmt(row.estimate):'No complete lodging estimate.',
   summary.actualsAvailable?(row.paid.length?'Linked actual payments: '+row.paid.map(fmt).join(' + '):'No linked actual payment recorded.'):'Actual payment records unavailable.',
   ...(row.estimatedPending?['Estimated amount not covered by linked payments: '+fmt(row.estimatedPending)]:[]),
   ...(row.missingPaymentIds.length?['Some linked payments cannot be verified.']:[])]),
  'Lodging amounts are planning estimates and linked ledger records only. Actuals are already included in trip spending, not additional charges.',
 ].join('\n');
}
