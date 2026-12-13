import {currencyDecimals} from './tripCurrency.mjs';

export const MAX_TRAVELERS=30;

export function tripTravelerCount(value:unknown):number{
 return typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=MAX_TRAVELERS?value:1;
}

export function perPersonBudget(plan:{travelerCount?:number;budget:number;currency:string},locale?:string):string|null{
 const people=tripTravelerCount(plan.travelerCount);
 if(people===1||!Number.isFinite(plan.budget)||plan.budget<=0)return null;
 const digits=currencyDecimals(plan.currency);
 const estimate=new Intl.NumberFormat(locale,{minimumFractionDigits:digits,maximumFractionDigits:digits}).format(plan.budget/people);
 return plan.currency+' '+estimate;
}
