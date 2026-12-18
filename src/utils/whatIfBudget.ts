import {compareEstimatedCosts} from './exchangeRates.ts';
import {tripDate,validDate,type EditableActivity,type SavedItinerary} from './pipItinerary.ts';
import {currencyDecimals} from './tripCurrency.mjs';
import {minorUnits,type Expense} from './tripPlan.mjs';
import type {TripLifecycle} from './tripLifecycle.ts';
import {canAdjust} from './whatIfReview.ts';
import type {SimulationContext} from './whatIfSimulation.ts';

type Life=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type ConfirmedOptionalCost=Readonly<{stopId:string;amount:number;currency:string;optionalAndUnpaid:true}>;
type Options=Readonly<{confirmed?:ConfirmedOptionalCost;expenses:readonly Expense[]}>;
type Ready=Readonly<{status:'ready';items:EditableActivity[];summary:string;details:string[];affected:string[];
 budget:{currency:string;target:number;savings:number;original:number;suggested:number;tripBudget:number|null}}>;
export type SpendLessProposal=Ready|Readonly<{status:'unavailable';reason:string}>;

const un=(reason:string)=>({status:'unavailable',reason} as const);
const protectedCategory=/\b(?:events?|tickets?|reservations?|bookings?|appointments?|accommodation|hotel|lodging|transport|airport|flights?|trains?|transfer)\b/i;
const paidCategory=/^(?:Tickets|Accommodation|Travel fees|Transport)$/;
const words=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const sameTitle=(a:string,b:string)=>a.length>0&&b.length>0&&(a===b||
 (a.length>=4&&(' '+b+' ').includes(' '+a+' '))||(b.length>=4&&(' '+a+' ').includes(' '+b+' ')));

function protectedFromSpendLess(stop:EditableActivity,plan:SavedItinerary,life:Life,c:SimulationContext,expenses:readonly Expense[]){
 if(!canAdjust(stop,life,c.lockedIds)||protectedCategory.test(stop.category.trim()))return true;
 const name=words(stop.title);
 return expenses.some(expense=>
   (!expense.itineraryId||expense.itineraryId===plan.id)&&
   // Ledger records do not contain a stop ID. A related payment or an
   // ambiguous reservation/ticket from this trip is not evidence of no payment.
   (sameTitle(name,words(expense.name))||paidCategory.test(expense.category))
 );
}

function futureDay(plan:SavedItinerary,life:Life,c:SimulationContext){
 const index=plan.days.findIndex(day=>day.id===c.dayId);
 if(index<0||!validDate(plan.startDate)||!validDate(c.localToday))return null;
 const date=tripDate(plan.startDate,index);
 const day=plan.days[index];
 if(!validDate(date)||life.stage!=='planning'||date<=c.localToday||life.reviewedDates.includes(date)||
    (plan.arrival?.date===date&&!plan.arrival.planThatDay)||
    new Set(plan.days.map(d=>d.id)).size!==plan.days.length||
    new Set(day.items.map(stop=>stop.id)).size!==day.items.length)return null;
 return day;
}

function costMinor(value:number|null,currency:string){
 return typeof value==='number'&&Number.isFinite(value)&&value>0?minorUnits(value,currency):null;
}

export function eligibleSpendLessStops(plan:SavedItinerary,life:Life,c:SimulationContext,expenses:readonly Expense[]){
 const day=futureDay(plan,life,c);
 if(!day||day.items.length<2||!/^[A-Z]{3}$/.test(plan.currency))return [];
 return day.items.filter(stop=>(!stop.optionalUnpaidEstimateCurrency||stop.optionalUnpaidEstimateCurrency===plan.currency)&&
  (stop.estimate===null||costMinor(stop.estimate,plan.currency)!==null)&&!protectedFromSpendLess(stop,plan,life,c,expenses));
}

export function savedSpendLessChoices(plan:SavedItinerary,choices:readonly EditableActivity[]){
 return choices.flatMap(stop=>{
  if(stop.optionalUnpaidEstimateCurrency!==plan.currency||stop.estimate===null)return [];
  const amountMinor=costMinor(stop.estimate,plan.currency);
  return amountMinor===null?[]:[{stop,amount:stop.estimate,amountMinor}];
 });
}

/** Prefer the smallest single adjustment that reaches the requested goal.
 * Otherwise show the largest proven saving and say that it falls short.
 * Prices without explicit same-currency, unpaid/optional provenance are not assumed. */
export function proposeSpendLess(plan:SavedItinerary,life:Life,c:SimulationContext,target:number,options?:Options):SpendLessProposal{
 const day=futureDay(plan,life,c);
 if(!day)return un('Choose a future day that is still in planning.');
 const targetMinor=costMinor(target,plan.currency);
 if(!/^[A-Z]{3}$/.test(plan.currency)||targetMinor===null)return un('Enter a positive savings goal in the trip currency.');
 if(!options)return un('No checked prices for optional, unpaid stops are available.');
 const choices=eligibleSpendLessStops(plan,life,c,options.expenses);
 if(!choices.length)return un('No optional, unpaid stop can be safely removed from this day.');
 let picked:EditableActivity|undefined,amount:number|undefined;
 const confirmed=options.confirmed;
 if(confirmed){
  if(confirmed.optionalAndUnpaid!==true)return un('Confirm that the price is for an optional, unpaid stop.');
  picked=choices.find(item=>item.id===confirmed.stopId);
  if(!picked)return un('That stop cannot be removed safely. Choose a different optional stop.');
  if(confirmed.currency!==plan.currency||(picked.estimate!==null&&confirmed.amount!==picked.estimate)||
    costMinor(confirmed.amount,confirmed.currency)===null)return un('Check the exact amount in the trip currency. If a saved estimate exists, it must match.');
  amount=confirmed.amount;
 }else{
  const known=savedSpendLessChoices(plan,choices).sort((a,b)=>a.amountMinor-b.amountMinor||a.stop.id.localeCompare(b.stop.id));
  const candidate=known.find(row=>row.amountMinor>=targetMinor)??known.at(-1);
  picked=candidate?.stop;
  amount=candidate?.amount;
  if(!picked||amount===undefined)return un('No checked prices are saved for this day. Add one to compare.');
 }
 const comparison=compareEstimatedCosts(null,[{amount,currency:plan.currency}],[{amount:0,currency:plan.currency}],plan.currency);
 if(comparison.status!=='ok')return un('That price cannot be reliably compared.');
 const savings=comparison.before-comparison.after;
 const currency=plan.currency;
 const decimals=currencyDecimals(currency);
 const format=(value:number)=>currency+' '+new Intl.NumberFormat(undefined,{minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(value);
 const summary=savings>=target?'Save an estimated '+format(savings)+' by skipping '+picked.title+'.':'Skipping '+picked.title+' may save '+format(savings)+', less than your '+format(target)+' goal.';
 return {status:'ready',items:day.items.filter(item=>item.id!==picked.id),affected:[picked.title],summary,
  details:[
   confirmed?'Based on the optional, unpaid price you checked.':'Based on the optional, unpaid estimated cost saved in My Plan.',
   'Only this activity cost is compared. Other costs and transport fares are not included.',
   'The trip budget, actual spending and payment records are unchanged.',
  ],budget:{currency,target,savings,original:comparison.before,suggested:comparison.after,tripBudget:plan.budget>0?plan.budget:null}};
}
