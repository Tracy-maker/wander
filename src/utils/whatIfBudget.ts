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
type Options=Readonly<{confirmed?:ConfirmedOptionalCost;expenses:readonly Expense[];preferredIds?:readonly string[];ceiling?:number;percentage?:number}>;
type Ready=Readonly<{status:'ready';items:EditableActivity[];summary:string;details:string[];affected:string[];
 budget:{currency:string;target:number;savings:number;original:number;suggested:number;tripBudget:number|null};
 costEvidence:readonly {stopId:string;title:string;amount:number;currency:string;source:'saved-optional-unpaid'|'traveller-checked';removed:boolean}[]}>;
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

/** Compare bounded combinations of checked optional costs. Favor retained
 * saved interests, fewer removals and the smallest sufficient saving. Unknown
 * prices remain unpriced; the budget and historical ledger are never edited. */
export function proposeSpendLess(plan:SavedItinerary,life:Life,c:SimulationContext,target:number,options?:Options):SpendLessProposal{
 const selected=futureDay(plan,life,c);
 if(!selected)return un(protectedWhatIfDay);
 const {day}=selected;
 const percentage=options?.percentage;
 if(percentage!==undefined&&(!Number.isFinite(percentage)||percentage<=0||percentage>100||options?.ceiling!==undefined))return un('Enter a savings percentage between 0 and 100.');
 const targetMinor=costMinor(target,plan.currency)??(options?.ceiling!==undefined||percentage!==undefined?0:null);
 if(!/^[A-Z]{3}$/.test(plan.currency)||targetMinor===null)return un('Enter a positive savings goal in the trip currency.');
 if(!options)return un('No checked prices for optional, unpaid stops are available.');
 const choices=eligibleSpendLessStops(plan,life,c,options.expenses);
 if(!choices.length)return un('No optional, unpaid stop can be safely removed from this day.');
 const currency=plan.currency;
 const decimals=currencyDecimals(currency);
 const scale=10**decimals;
 const format=(value:number)=>currency+' '+new Intl.NumberFormat(undefined,{minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(value);
 const known=savedSpendLessChoices(plan,choices).sort((a,b)=>b.amountMinor-a.amountMinor||a.stop.id.localeCompare(b.stop.id));
 const confirmed=options.confirmed;
 if(confirmed){
  if(confirmed.optionalAndUnpaid!==true)return un('Confirm that the price is for an optional, unpaid stop.');
  const picked=choices.find(item=>item.id===confirmed.stopId);
  if(!picked)return un('That stop cannot be removed safely. Choose a different optional stop.');
  if(confirmed.currency!==currency||(picked.estimate!==null&&confirmed.amount!==picked.estimate)||
    costMinor(confirmed.amount,confirmed.currency)===null)return un('Check the exact amount in the trip currency. If a saved estimate exists, it must match.');
  if(!known.some(row=>row.stop.id===picked.id))known.push({stop:picked,amount:confirmed.amount,amountMinor:costMinor(confirmed.amount,currency)!});
 }
 const knownTotal=known.reduce((sum,row)=>sum+row.amountMinor,0);
 if(!known.length)return un('No checked prices are saved for this day. Add one to compare.');
 if(!Number.isSafeInteger(knownTotal))return un('Those prices cannot be reliably compared.');
 const ceiling=options.ceiling;
 const maxMinor=ceiling===undefined?null:minorUnits(ceiling,currency);
 if(ceiling!==undefined&&(maxMinor===null||maxMinor<0))return un('Enter a valid remaining cost ceiling.');
 const goal=percentage!==undefined?Math.ceil(knownTotal*(percentage/100)):maxMinor===null?targetMinor:knownTotal-maxMinor;
 if(goal<=0)return un('The known optional costs already fit this limit. Unpriced items and transport fares still need checking.');
 // Enumerate up to 12 known items. A bounded fallback still reports only
 // the actual subset saved, never a claim about the entire day or optimality.
 const preferred=new Set(options.preferredIds??[]);
 const bounded=known.slice(0,12);
 if(confirmed&&!bounded.some(row=>row.stop.id===confirmed.stopId))bounded[bounded.length-1]=known.find(row=>row.stop.id===confirmed.stopId)!;
 type Candidate={rows:typeof known;total:number;fav:number;meals:number};
 let best:Candidate|undefined;
 const better=(a:Candidate,b:Candidate)=>{
  const aMet=a.total>=goal,bMet=b.total>=goal;
  if(aMet!==bMet)return aMet;
  if(!aMet&&a.total!==b.total)return a.total>b.total;
  return a.fav!==b.fav?a.fav<b.fav:a.meals!==b.meals?a.meals<b.meals:a.rows.length!==b.rows.length?a.rows.length<b.rows.length:a.total<b.total;
 };
 for(let mask=1;mask<(1<<bounded.length);mask++){
  const rows=bounded.filter((_,i)=>mask&(1<<i));
  if(rows.length>=day.items.length||confirmed&&!rows.some(row=>row.stop.id===confirmed.stopId))continue;
  const candidate={rows,total:rows.reduce((s,r)=>s+r.amountMinor,0),fav:rows.filter(r=>preferred.has(r.stop.id)).length,
   meals:rows.filter(r=>/^(?:food|meal|breakfast|lunch|dinner|restaurant|cafe|café)$/i.test(r.stop.category.trim())).length};
  if(!best||better(candidate,best))best=candidate;
 }
 if(!best)return un('No combination can safely keep a usable day.');
 const savings=best.total/scale;
 const picked=new Set(best.rows.map(r=>r.stop.id));
 const labels=best.rows.map(r=>r.stop.title);
 // For automatic or combined comparisons show the total of all checked
 // optional costs before/after. A single manually checked price retains its
 // narrower comparison if no other confirmed prices exist.
 const comparison=compareEstimatedCosts(null,[{amount:knownTotal/scale,currency}],[{amount:(knownTotal-best.total)/scale,currency}],currency);
 if(comparison.status!=='ok')return un('Those prices cannot be reliably compared.');
 const summary=best.total>=goal?'Save an estimated '+format(savings)+' by skipping '+labels.join(', ')+'.':
  'Skipping '+labels.join(', ')+' may save '+format(savings)+', less than your '+format(goal/scale)+' goal.';
 return {status:'ready',items:day.items.filter(item=>!picked.has(item.id)),affected:labels,summary,
  costEvidence:known.map(row=>({stopId:row.stop.id,title:row.stop.title,amount:row.amountMinor/scale,currency,
   source:confirmed?.stopId===row.stop.id?'traveller-checked':'saved-optional-unpaid',removed:picked.has(row.stop.id)})),
  details:[
   confirmed?'Includes the optional, unpaid price you checked.':'Based on optional, unpaid estimates saved in My Itinerary.',
   known.length===1?'Only this activity cost is compared. Other costs and transport fares are not included.':
    'Only checked optional, unpaid activity costs are compared. Unknown costs and transport fares are not included.',
   ...(ceiling!==undefined?['The entered limit applies to checked optional costs only. The full remaining cost is not verified.']:[]),
   ...(percentage!==undefined?['The '+percentage+'% goal applies only to checked optional, unpaid costs. The full remaining cost is not verified.']:[]),
   'The trip budget, actual spending and payment records are unchanged.',
  ],budget:{currency,target:goal/scale,savings,original:comparison.before,suggested:comparison.after,tripBudget:plan.budget>0||plan.budgetIntent==='zero'?plan.budget:null}};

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
