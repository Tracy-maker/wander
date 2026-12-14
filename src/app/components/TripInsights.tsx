import {useEffect,useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import {lifecycleEvent,lifecycleKeyPrefix,readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {CATEGORIES,localDay,money} from '../../utils/tripPlan.mjs';
import type {Expense,ExpenseCategory} from '../../utils/tripPlan.mjs';
import {availableMonths,insightCurrencies,plannedBudgetIntentLabel,spendingInsights,tripHistory} from '../../utils/tripInsights';
import './tripInsights.css';

const count=(n:number,noun:string)=>`${n} ${noun}${n===1?'':'s'}`;
const monthFormat=new Intl.DateTimeFormat('en',{year:'numeric',month:'short',timeZone:'UTC'});
const monthLabel=(value:string)=>monthFormat.format(new Date(value+'-01T12:00:00Z'));

export function TripHistoryInsights({plans}:{plans:SavedItinerary[]}){
 const read=()=>new Map(plans.map(plan=>[plan.id,readTripLifecycle(plan.id)]));
 const [life,setLife]=useState(read);
 useEffect(()=>{
  const refresh=(event?:Event)=>{
   if(event instanceof StorageEvent&&event.key!==null&&!event.key.startsWith(lifecycleKeyPrefix))return;
   setLife(new Map(plans.map(plan=>[plan.id,readTripLifecycle(plan.id)])));
  };
  refresh();
  window.addEventListener('storage',refresh);
  window.addEventListener(lifecycleEvent,refresh);
  return()=>{window.removeEventListener('storage',refresh);window.removeEventListener(lifecycleEvent,refresh);};
 },[plans]);
 const history=useMemo(()=>tripHistory(plans,life),[plans,life]);
 if(!history.saved)return null;
 return <section className="ww-panel ww-trip-insights ww-trip-history-insights" aria-label="Trip history">
  <details>
   <summary>Trip history</summary>
   <p className="ww-small">A review of saved trips on this device. Dates passing do not mark a trip complete.</p>
   <p><strong>{history.archived.length} of {history.saved} saved trips finished</strong> · {history.traveling} in progress · {history.planning} still planning</p>
   {history.archived.length===0?<p>No trips finished yet. End and archive a trip to review it here.</p>:<>
    <ul className="ww-insight-facts" aria-label="Completed trip totals">
     <li>{history.confirmedStops} of {history.plannedStops} planned stops marked visited</li>
     <li>{history.reviewed} of {history.days} planned days reviewed</li>
     <li>{count(history.visits,'visit')} recorded</li>
    </ul>
    <ul className="ww-insight-trips" aria-label="Completed trips">
     {history.archived.map(row=><li key={row.id}>
      <h4><Link to={'/trip/pip/'+encodeURIComponent(row.id)}>{row.name}</Link></h4>
      <p className="ww-small">{row.destination} · {row.from} to {row.to}</p>
      <p>{row.confirmed} of {row.planned} planned stops marked visited · {row.reviewed} of {row.days} planned days reviewed</p>
     </li>)}
    </ul>
   </>}
  </details>
 </section>;
}

type BarRow={id:string;label:string;amount:number};
function InsightBars({label,rows,currency}:{label:string;rows:BarRow[];currency:string}){
 const max=rows.reduce((top,row)=>Math.max(top,row.amount),1);
 return <section aria-label={label} className="ww-insight-bars">
  <h4>{label}</h4>
  {rows.length===0?<p className="ww-small">No spending for this selection.</p>:<ul>{rows.map(row=><li key={row.id}>
   <span>{row.label}</span>
   <span className="ww-insight-track" aria-hidden="true"><span style={{width:100*row.amount/max+'%'}}/></span>
   <strong>{row.amount ? money(row.amount,currency) : 'None logged'}</strong>
  </li>)}</ul>}
 </section>;
}
export function SpendingInsights({plans,expenses,preferredCurrency}:{plans:SavedItinerary[];expenses:Expense[];preferredCurrency:string}){
 const today=localDay();
 const codes=useMemo(()=>insightCurrencies(plans,expenses,today),[plans,expenses,today]);
 const [choice,setChoice]=useState(''),[chosenMonth,setChosenMonth]=useState(''),[category,setCategory]=useState<ExpenseCategory>();
 const currency=codes.includes(choice)?choice:codes.includes(preferredCurrency)?preferredCurrency:codes[0]||'';
 const months=useMemo(()=>availableMonths(expenses,currency,today),[expenses,currency,today]);
 const end=months.includes(chosenMonth)?chosenMonth:months[0]||'';
 const insights=useMemo(()=>spendingInsights(plans,expenses,currency,end,category,today),[plans,expenses,currency,end,category,today]);
 const summaryMonth=today.slice(0,7);
 const summaryCurrency=preferredCurrency||currency;
 const monthTotals=useMemo(()=>codes.flatMap(code=>{
  const amount=spendingInsights([],expenses,code,summaryMonth,undefined,today).months.at(-1)?.amount??0;
  return amount>0?[{code,amount}]:[];
 }),[codes,expenses,summaryMonth,today]);
 const start=insights.months.findIndex(row=>row.amount>0);
 const trend=start<0?[]:insights.months.slice(start);
 return <section className="ww-panel ww-trip-insights ww-spending-insights" aria-label="Spending insights">
  <div className="ww-spending-insight-summary">
   <div><h3>Spent this month</h3><p className="ww-small">{monthLabel(summaryMonth)} · Recorded payments (not trip estimates)</p></div>
   <div aria-label="Recorded totals in original currencies" role="group" aria-live="polite" aria-atomic="true">
    {monthTotals.length?monthTotals.map(row=><p key={row.code}><strong>{money(row.amount,row.code)}</strong> <span>{row.code}</span></p>):<strong>{summaryCurrency?money(0,summaryCurrency):'—'}</strong>}
   </div>
  </div>
  <details>
   <summary>View spending breakdown</summary>
   <p className="ww-small">Spending is shown one currency at a time. No amounts are converted.</p>
   {!currency?<p>Set a trip budget or log an expense to see a breakdown.</p>:<>
    <div className="ww-insight-filters">
     <label>Insight currency<select aria-label="Insight currency" value={currency} onChange={event=>{setChoice(event.target.value);setChosenMonth('');}}>
      {codes.map(code=><option key={code}>{code}</option>)}
     </select></label>
     {months.length>0&&<>
      <label>Trend ending month<select aria-label="Trend ending month" value={end} onChange={event=>setChosenMonth(event.target.value)}>
       {months.map(month=><option key={month} value={month}>{monthLabel(month)}</option>)}
      </select></label>
      <label>Trend category<select aria-label="Trend category" value={category||''} onChange={event=>{
       const selected=CATEGORIES.find(value=>value===event.target.value);
       setCategory(selected);
      }}><option value="">All categories</option>{CATEGORIES.map(value=><option key={value}>{value}</option>)}</select></label>
     </>}
    </div>
    {months.length>0?<div className="ww-insight-charts">
     <InsightBars label="Monthly recorded spending" currency={currency} rows={trend.map(row=>({id:row.month,label:monthLabel(row.month),amount:row.amount}))}/>
     <InsightBars label={`Categories in ${monthLabel(end)}`} currency={currency} rows={insights.categories.map(([name,amount])=>({id:name,label:name,amount}))}/>
    </div>:<p>No actual expenses recorded in {currency} yet.</p>}
    <section aria-label="Cross-trip budget comparison" className="ww-insight-comparisons">
     <h4>Trip budgets and actual spending · {currency}</h4>
     <p className="ww-small">All dates. Only payments linked to a trip count against its budget. Everyday spending still appears in the charts above.</p>
     {insights.comparison.length===0?<p>No linked trip spending or budgets in {currency}.</p>:<ul className="ww-insight-trips">
      {insights.comparison.map(row=><li key={row.id}>
       <h5><Link to={'/trip?plan='+encodeURIComponent(row.id)+'#trip-budget'}>{row.name}</Link></h5>
       <dl><div><dt>Planned budget</dt><dd>{row.budget===undefined?(plannedBudgetIntentLabel(row.budgetIntent)||'Not set in this currency'):money(row.budget,currency)}</dd></div>
        <div><dt>Linked actual</dt><dd>{row.spent===undefined?'None logged':money(row.spent,currency)}</dd></div>
        {row.balance!==undefined&&<div><dt>{row.balance<0?'Over budget':'Remaining'}</dt><dd>{money(Math.abs(row.balance),currency)}</dd></div>}
       </dl>
      </li>)}
     </ul>}
    </section>
   </>}
  </details>
 </section>;
}
