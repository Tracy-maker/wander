import type {EditableItinerary} from './pipItinerary.mjs';
import type {Expense} from './tripPlan.mjs';
import type {StayDraft} from './stayDraft';
import {currencyDecimals} from './tripCurrency.mjs';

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
 if(/ticket|attraction|museum|sight|tour|gallery/.test(word))return 'Attractions';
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
const dayAt=(start:string,i:number)=>new Date(Date.parse(start+'T00:00:00Z')+86400000*i).toISOString().slice(0,10);
export function buildBudgetAllocation(plan:EditableItinerary,expenses:readonly Expense[]=[],stays:readonly StayDraft[]=[],allocation=plan.budgetAllocation,today=new Date().toISOString().slice(0,10),tripId?:string){
 const preference=validateBudgetAllocation(allocation)??{mode:'balanced' as const};
 const factor=10**currencyDecimals(plan.currency),total=Math.round(plan.budget*factor);
 const dates=plan.days.map((_,i)=>dayAt(plan.startDate,i));
 const rawWeights=preference.mode==='custom'?budgetCategories.map(c=>preference.weights![c]):[...profiles[preference.mode]];
 const seen=new Set<string>();
 const eligible=tripId?expenses.filter(e=>e.itineraryId===tripId&&e.day<=today&&e.currency===plan.currency&&Number.isSafeInteger(e.amount)&&e.amount>0&&!seen.has(e.id)&&(seen.add(e.id),true)):[];
 const known=budgetCategories.map(()=>0),unknown=budgetCategories.map(()=>0);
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
  if(i===0&&stays.length)continue;
  if(s.estimate===null)unknown[i]++;else known[i]+=Math.round(s.estimate*factor);
 }
 for(const s of stays){
  if(!s.estimate||s.estimate.currency!==plan.currency){unknown[0]++;continue;}
  const n=s.estimate.basis==='night'&&s.checkIn&&s.checkOut?Math.round((Date.parse(s.checkOut)-Date.parse(s.checkIn))/86400000):1;
  if(s.estimate.basis==='night'&&(!s.checkIn||!s.checkOut||n<1)){unknown[0]++;continue;}
  known[0]+=s.estimate.amountMinor*n;
 }
 // Preset targets respond to the party and priced itinerary. Custom percentages
 // are explicit user instructions and are never adjusted automatically.
 const people=Math.max(1,plan.travelerCount??1);
 const weightSum=rawWeights.reduce((n,v)=>n+v,0);
 const adjustedWeights=rawWeights.map((weight,i)=>{
  if(preference.mode==='custom')return weight;
  const demand=(i===1||i===3||i===4)?Math.min(1.5,1+(people-1)*0.1):1;
  const priceShare=total>0?Math.min(100,known[i]*weightSum/total):0;
  return Math.max(weight*demand,priceShare);
 });
 const targets=splitBudget(total,adjustedWeights);
 const days=dates.map((date,i)=>{
  const stops=plan.days[i].items.filter(stop=>!stays.length||plannedCategory(stop.category)!=='Accommodation');
  return {date,allocation:0,actual:eligible.filter(e=>e.day===date).reduce((n,e)=>n+e.amount,0),
   known:stops.reduce((sum,stop)=>sum+Math.round((stop.estimate??0)*factor),0),unknown:stops.filter(stop=>stop.estimate===null).length,activities:plan.days[i].items.length};
 });
 const categories=budgetCategories.map((category,i)=>{
  const weights=dayWeights[i],split=splitBudget(targets[i],weights.some(Boolean)?weights:dates.map(()=>1));
  split.forEach((n,j)=>days[j].allocation+=n);
  const actual=eligible.filter(e=>plannedCategory(e.category)===category).reduce((n,e)=>n+e.amount,0);
  return {category,target:targets[i],known:known[i],unknown:unknown[i],actual,necessary:i<=2||i===6};
 });
 const spent=eligible.reduce((n,e)=>n+e.amount,0);
 return {preference,total,categories,days,spent,balance:total-spent,foreignCount:tripId?expenses.filter(e=>e.itineraryId===tripId&&e.day<=today&&e.currency!==plan.currency).length:0};
}
