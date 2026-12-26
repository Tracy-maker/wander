import {compareEstimatedCosts} from './exchangeRates.ts';
import {type EditableActivity,type SavedItinerary} from './pipItinerary.ts';
import {currencyDecimals} from './tripCurrency.mjs';
import {isActualExpense,isPlannedExpense,minorUnits,type Expense} from './tripPlan.mjs';
import type {TripLifecycle} from './tripLifecycle.ts';
import {stopChangeProtection} from './whatIfStops.ts';
import {whatIfDay,protectedWhatIfDay} from './whatIfDay.ts';
import type {SimulationContext} from './whatIfSimulation.ts';

type Life=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
export type ConfirmedOptionalCost=Readonly<{stopId:string;amount:number;currency:string;optionalAndUnpaid:true}>;
type Options=Readonly<{confirmed?:ConfirmedOptionalCost;expenses:readonly Expense[];preferredIds?:readonly string[]}>;
type Ready=Readonly<{status:'ready';items:EditableActivity[];summary:string;details:string[];affected:string[];
 budget:{currency:string;target:number;savings:number;original:number;suggested:number;tripBudget:number|null}}>;
export type SpendLessProposal=Ready|Readonly<{status:'unavailable';reason:string}>;

const un=(reason:string)=>({status:'unavailable',reason} as const);
const protectedCategory=/\b(?:events?|tickets?|reservations?|bookings?|appointments?|accommodation|hotel|lodging|transport|airport|flights?|trains?|transfer)\b/i;
const paidCategory=/^(?:Tickets|Accommodation|Travel fees|Transport)$/;
const words=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const sameTitle=(a:string,b:string)=>a.length>0&&b.length>0&&(a===b||
 (a.length>=4&&(' '+b+' ').includes(' '+a+' '))||(b.length>=4&&(' '+a+' ').includes(' '+b+' ')));

function protectedFromSpendLess(stop:EditableActivity,plan:SavedItinerary,life:Life,c:SimulationContext,date:string,expenses:readonly Expense[]){
 if(stopChangeProtection(stop,life,c,plan,date,expenses)||protectedCategory.test(stop.category.trim()))return true;
 const name=words(stop.title);
 return expenses.some(expense=>
   !isPlannedExpense(expense)&&(!expense.itineraryId||expense.itineraryId===plan.id)&&
   // Ledger records do not contain a stop ID. A related payment or an
   // ambiguous reservation/ticket from this trip is not evidence of no payment.
   (sameTitle(name,words(expense.name))||paidCategory.test(expense.category)&&!(expense.category==='Accommodation'&&expense.itineraryId===plan.id&&c.stay?.names?.some(hotel=>sameTitle(words(hotel),words(expense.name)))))
 );
}

function futureDay(plan:SavedItinerary,life:Life,c:SimulationContext){
 const selected=whatIfDay(plan,life,c);
 if(!selected||new Set(plan.days.map(d=>d.id)).size!==plan.days.length||
    new Set(selected.day.items.map(stop=>stop.id)).size!==selected.day.items.length)return null;
 return selected;
}

function costMinor(value:number|null,currency:string){
 return typeof value==='number'&&Number.isFinite(value)&&value>0?minorUnits(value,currency):null;
}

export function eligibleSpendLessStops(plan:SavedItinerary,life:Life,c:SimulationContext,expenses:readonly Expense[]){
 const selected=futureDay(plan,life,c);
 if(!selected||selected.day.items.length<2||!/^[A-Z]{3}$/.test(plan.currency))return [];
 return selected.day.items.filter(stop=>(!stop.optionalUnpaidEstimateCurrency||stop.optionalUnpaidEstimateCurrency===plan.currency)&&
  (stop.estimate===null||costMinor(stop.estimate,plan.currency)!==null)&&!protectedFromSpendLess(stop,plan,life,c,selected.date,expenses));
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
 const selected=futureDay(plan,life,c);
 if(!selected)return un(protectedWhatIfDay);
 const {day}=selected;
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
  const preferred=new Set(options.preferredIds??[]);
  const known=savedSpendLessChoices(plan,choices).sort((a,b)=>a.amountMinor-b.amountMinor||Number(preferred.has(a.stop.id))-Number(preferred.has(b.stop.id))||a.stop.id.localeCompare(b.stop.id));
  const reaching=known.filter(row=>row.amountMinor>=targetMinor);
  const candidate=reaching.find(row=>!preferred.has(row.stop.id))??reaching[0]??[...known].sort((a,b)=>b.amountMinor-a.amountMinor||Number(preferred.has(a.stop.id))-Number(preferred.has(b.stop.id)))[0];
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
  ],budget:{currency,target,savings,original:comparison.before,suggested:comparison.after,tripBudget:plan.budget>0||plan.budgetIntent==='zero'?plan.budget:null}};
}

/** Actual payments are not adjusted by a simulated itinerary. Count only
 * linked, recorded receipts; other currencies stay unknown without evidence. */
export function whatIfActualBudget(plan:Pick<SavedItinerary,'id'|'budget'|'currency'|'budgetIntent'>,expenses:readonly Expense[],localToday:string){
 const target=plan.budgetIntent==='zero'?0:costMinor(plan.budget,plan.currency);
 if(target===null)return null;
 const linked=expenses.filter(e=>e.itineraryId===plan.id&&isActualExpense(e,localToday)&&Number.isSafeInteger(e.amount)&&e.amount>0);
 if(!linked.length)return null;
 const seen=new Set<string>();
 const distinct=linked.filter(e=>{if(seen.has(e.id))return false;seen.add(e.id);return true;});
 const known=distinct.filter(e=>e.currency===plan.currency);
 const spent=known.reduce((sum,e)=>sum+e.amount,0);
 if(!Number.isSafeInteger(spent))return null;
 const otherCurrencies=distinct.length-known.length;
 return {currency:plan.currency,spentMinor:spent,remainingMinor:target-spent,otherCurrencies,comparable:known.length};
}
