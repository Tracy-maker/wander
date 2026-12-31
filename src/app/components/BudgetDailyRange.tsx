import {dailyBudgetRange,projectedDailyRange} from '../../utils/budgetDailyRange';
import {currencyDecimals} from '../../utils/tripCurrency.ts';
import {isOldReferenceRate} from '../../utils/exchangeRates.ts';
import type {BudgetCurrencyQuote} from './BudgetCurrencyProjection';
import './budget-daily-range.css';

type Row=Parameters<typeof dailyBudgetRange>[0];
function amount(value:number,code:string){
 const decimals=currencyDecimals(code);
 return new Intl.NumberFormat('en-AU',{minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(value);
}
/** One spendable planning target, not an estimated market-price range. */
export default function BudgetDailyRange({row,currency,quote}:{row:Row;currency:string;quote?:BudgetCurrencyQuote}){
 const range=dailyBudgetRange(row),factor=10**currencyDecimals(currency),target=quote?.target;
 const different=Boolean(target&&target!==currency);
 const converted=target&&different?projectedDailyRange(range,currency,target,quote?.snapshot??null):null;
 const shortfall=range.shortfall>0;
 const figures=(code:string,ceiling:number,label:string,approx=false)=><span className="ww-day-range-value tabular-nums font-bold text-sm">
  <span className="sr-only">{label} </span><b>{code}</b> {approx?'≈ ':''}{amount(ceiling,code)}
 </span>;
 return <section className="ww-day-range" aria-label="Daily spendable target">
  <div className="ww-small"><strong>Daily spendable target</strong>{' · '}
   <span className="ww-small">planning only</span></div>
  <div className="ww-day-range-values ww-trip-budget-top">
   {figures(currency,range.ceiling/factor,'Budget currency')}
   {target&&different&&(converted?figures(target,converted.ceiling,'Local currency',true):<span className="ww-day-range-value text-sm">{target} · {quote?.failed||quote?.snapshot?'Rate unavailable':'Loading rate…'} {quote?.failed&&<button className="ww-control" data-variant="secondary" type="button" onClick={quote.retry}>Retry rate</button>}</span>)}
  </div>
  {shortfall&&<p role="status" className="ww-small">Core targets and known estimates exceed this allowance by {currency} {amount(range.shortfall/factor,currency)}. Review your budget.</p>}
  <p className="ww-small">Reserve excluded: <b>{currency} {amount(range.reserve/factor,currency)}{target&&converted?` ≈ ${target} ${amount(converted.reserve,target)}`:''}</b>. {shortfall?'Review costs; this is not an affordable quote.':'Group allocation after reserve, not a predicted cost.'}</p>
  {different&&quote?.snapshot&&converted&&<p className="ww-small">ExchangeRate-API · {new Date(quote.snapshot.updated).toISOString().slice(0,16).replace('T',' ')} UTC{isOldReferenceRate(quote.snapshot)?' · older than 48 hours':''}</p>}{quote&&!target&&<p className="ww-small">Local currency not confirmed.</p>}
 </section>;
}
