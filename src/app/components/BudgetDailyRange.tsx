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
/** A compact note below a day's itinerary, not a separate currency panel. */
export default function BudgetDailyRange({row,currency,quote}:{row:Row;currency:string;quote?:BudgetCurrencyQuote}){
 const range=dailyBudgetRange(row),factor=10**currencyDecimals(currency),target=quote?.target;
 const different=Boolean(target&&target!==currency);
 const converted=target&&different?projectedDailyRange(range,currency,target,quote?.snapshot??null):null;
 const shortfall=range.shortfall>0;
 const figures=(code:string,core:number,ceiling:number,label:string,approx=false)=><span className={'ww-day-range-value'+(approx?' ww-day-range-local':'')}>
  <span className="ww-day-range-sr">{label} </span><b>{code}</b> {approx?'≈ ':''}{shortfall?`${amount(ceiling,code)} ceiling`:amount(core,code)+(core===ceiling?'':'–'+amount(ceiling,code))}
 </span>;
 return <section className="ww-day-range" aria-label="Suggested daily spending range">
  <div className="ww-day-range-heading"><strong>Suggested daily spending</strong>{' · '}
   <span className="ww-day-range-caption">planning only</span></div>
  <div className="ww-day-range-values">
   {figures(currency,range.core/factor,range.ceiling/factor,'Budget currency')}
   {target&&different&&(converted?figures(target,converted.core,converted.ceiling,'Local currency',true):<span className="ww-day-range-value ww-day-range-local">{target} · {quote?.failed||quote?.snapshot?'Rate unavailable':'Loading rate…'} {quote?.failed&&<button className="ww-secondary" type="button" onClick={quote.retry}>Retry rate</button>}</span>)}
  </div>
  {shortfall&&<p role="status" className="ww-day-range-warning">Core targets and known estimates exceed today's ceiling by {currency} {amount(range.shortfall/factor,currency)}. Review your budget.</p>}
  <p className="ww-day-range-meta">Reserve excluded: <b>{currency} {amount(range.reserve/factor,currency)}{target&&converted?` ≈ ${target} ${amount(converted.reserve,target)}`:''}</b>. {shortfall?'No affordable range is implied.':'Core targets/known costs to spendable ceiling, not quoted prices.'}</p>
  {different&&quote?.snapshot&&converted&&<p className="ww-day-range-meta">ExchangeRate-API · {new Date(quote.snapshot.updated).toISOString().slice(0,16).replace('T',' ')} UTC{isOldReferenceRate(quote.snapshot)?' · older than 48 hours':''}</p>}{quote&&!target&&<p className="ww-day-range-meta">Local currency not confirmed.</p>}
 </section>;
}
