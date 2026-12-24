import {budgetPlanningForecast} from '../../utils/budgetAllocation';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import type {StayDraft} from '../../utils/stayDraft';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';
import {TripSpendingFx} from './TripSpendingFx';

/** Shared read-only planning summary. Never includes the actual payment ledger. */
export default function TripPlanningEstimates({plan,stays}:{plan:SavedItinerary;stays:readonly StayDraft[]|null}){
 const forecast=budgetPlanningForecast(plan,stays);
 const planned=Math.round(plan.budget*10**currencyDecimals(plan.currency));
 const formatted=(amount:number,currency:string)=>{const digits=currencyDecimals(currency);return new Intl.NumberFormat('en-AU',{style:'currency',currency,currencyDisplay:'code',minimumFractionDigits:digits,maximumFractionDigits:digits}).format(amount/10**digits);};
 const activityAmount=new Intl.NumberFormat('en-AU',{style:'currency',currency:plan.currency,currencyDisplay:'code'}).format(forecast.activityMinor/10**currencyDecimals(plan.currency));
 const separateTotal=forecast.structuredStays||forecast.staysUnavailable;
 const budgetLine=planned>0&&Number.isSafeInteger(planned)&&forecast.knownInBudgetCurrency!==undefined?<p>{forecast.knownInBudgetCurrency>planned?'Known estimates exceed budget by':'Budget less known estimates'}: <strong>{formatted(Math.abs(planned-forecast.knownInBudgetCurrency),plan.currency)}</strong>{forecast.rows.some(row=>row.currency!==plan.currency)?' · other currencies not included':''}.</p>:null;
 return <>
  <section className="ww-trip-inline ww-spend-estimate" aria-label="Activity cost estimates"><div><h3>Estimated activity costs</h3>
    {forecast.pricedCount?<p>{activityAmount}{forecast.pricedCount<forecast.activityCount?' · partial estimate':''}</p>:<p>No comparable activity estimates recorded.</p>}
    {forecast.pricedCount>0&&<small>{forecast.pricedCount} of {forecast.activityCount} activities priced in {plan.currency}. Not a full trip forecast.</small>}
    {forecast.foreignCount>0&&<small>{forecast.foreignCount} estimate(s) saved in another currency are excluded; original amounts are unchanged.</small>}
    {forecast.structuredStays&&<small>Accommodation estimates are counted from saved stays, not repeated activity entries.</small>}
    {!separateTotal&&budgetLine}
   </div></section>
  {separateTotal&&<section className="ww-trip-inline" aria-label="Budget planning estimates">
    <h3>Known trip cost estimates</h3>
    {plan.budgetScope?.accommodation==='excluded'&&<p className="ww-small">Accommodation outside this budget is excluded from planning totals; stay records and actual payments remain unchanged.</p>}
    <p className="ww-small">Includes estimated activities and accommodation, not an additional expense or a full trip forecast{forecast.partial?' · some estimates missing':''}.</p>
    {forecast.staysUnavailable&&<p role="status">Saved accommodation could not be read in this account scope. Accommodation estimates are unknown and excluded.</p>}
    {forecast.rows.length?<ul>{forecast.rows.map(row=><li key={row.currency}>{formatted(row.total,row.currency)}</li>)}</ul>:<p>No complete estimates recorded.</p>}
    {budgetLine}
    <TripSpendingFx currency={plan.currency} rows={forecast.rows} purpose="planning"/>
  </section>}
 </>;
}
