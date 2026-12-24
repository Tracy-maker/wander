import {budgetCategories,type BudgetCategory} from './budgetAllocation.ts';
import {convertAmount,type RateSnapshot} from './exchangeRates.ts';
import {currencyDecimals} from './tripCurrency.ts';

const essential=new Set<BudgetCategory>(['Accommodation','Food & Drinks','Transportation']);
/** A budgeting band, not a market-price estimate or a payment. Minor units throughout. */
export function dailyBudgetRange(row:{allocation:number;categoryTargets:readonly number[];knownByCategory:readonly number[]}){
 const reserveIndex=budgetCategories.indexOf('Emergency Reserve');
 const reserve=row.categoryTargets[reserveIndex]??0;
 const ceiling=Math.max(0,row.allocation-reserve);
 const core=budgetCategories.reduce((total,category,i)=>category==='Emergency Reserve'?total:total+Math.max(essential.has(category)?(row.categoryTargets[i]??0):0,row.knownByCategory[i]??0),0);
 return {core,ceiling,reserve,shortfall:Math.max(0,core-ceiling)};
}
/** Reference conversion only; never changes the budget or expense ledger. */
export function projectedDailyRange(range:{core:number;ceiling:number;reserve:number},currency:string,target:string,snapshot:RateSnapshot|null){
 const factor=10**currencyDecimals(currency);
 const project=(minor:number)=>convertAmount(snapshot?.rates,minor/factor,currency,target)?.total;
 const core=project(range.core),ceiling=project(range.ceiling),reserve=project(range.reserve);
 return core===undefined||ceiling===undefined||reserve===undefined?null:{core,ceiling,reserve};
}
