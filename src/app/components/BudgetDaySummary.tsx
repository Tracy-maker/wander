import {budgetCategories,splitBudget,type buildBudgetAllocation} from '../../utils/budgetAllocation';
import {money} from '../../utils/tripPlan.mjs';
import BudgetDailyRange from './BudgetDailyRange';
import type {BudgetCurrencyQuote} from './BudgetCurrencyProjection';

type Row=ReturnType<typeof buildBudgetAllocation>['days'][number];
/** One shared cost presentation for draft cards and the saved budget. */
export default function BudgetDaySummary({row,currency,actual=false,details=true,quote,showRange=true}:{row:Row;currency:string;actual?:boolean;details?:boolean;quote?:BudgetCurrencyQuote;showRange?:boolean}){
 const cash=(n:number)=>money(n,currency)+' '+currency;
 return <>
  {showRange&&<BudgetDailyRange row={row} currency={currency} quote={quote}/>}
  <p className="ww-small"><strong>{cash(row.allocation)} target (includes reserve)</strong> · {row.fullKnown?cash(row.fullKnown)+' known estimate':'No priced costs recorded'}{row.fullUnknown?' · '+row.fullUnknown+' unpriced / unknown':''}{actual?' · '+cash(row.actual)+' recorded in budget currency':''}</p>
  <p className="ww-small">Cumulative known estimates: {cash(row.cumulativeKnown)} · {row.remainingKnown<0?'Known estimates over budget by':'Budget less known estimates'}: {cash(Math.abs(row.remainingKnown))}. Not a final forecast.</p>
  {details&&<details><summary>Category and meal breakdown</summary>
   <ul>{budgetCategories.map((category,i)=><li key={category}>{category}: {cash(row.categoryTargets[i])} target{row.knownByCategory[i]?' · '+cash(row.knownByCategory[i])+' known estimate':''}{row.unknownByCategory[i]?' · '+row.unknownByCategory[i]+' unpriced':''}</li>)}</ul>
   <p className="ww-small">Meal targets (not food prices): {splitBudget(row.categoryTargets[1],[25,35,40]).map((n,i)=>['Breakfast','Lunch','Dinner'][i]+': '+cash(n)).join(' · ')}.</p>
  </details>}
 </>;
}
