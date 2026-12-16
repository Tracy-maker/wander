import {useEffect,useMemo,useState} from 'react';
import type {CSSProperties} from 'react';
import {Link} from 'react-router-dom';
import {lifecycleEvent,lifecycleKeyPrefix,readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {CATEGORIES,localDay,money} from '../../utils/tripPlan.mjs';
import type {Expense,ExpenseCategory} from '../../utils/tripPlan.mjs';
import {availableMonths,insightCurrencies,plannedBudgetIntentLabel,spendingInsights,tripHistory} from '../../utils/tripInsights';
import ScrollablePanel from './ScrollablePanel';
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

function shareOfTotal(amount:number,total:number){
 if(!amount||!total)return '0%';
 if(amount===total)return '100%';
 const percent=Math.round(amount/total*100);
 return percent>=100?'>99%':percent<1?'<1%':percent+'%';
}

function MonthlySpendingColumns({rows,currency,category}:{rows:ReturnType<typeof spendingInsights>['months'];currency:string;category?:ExpenseCategory}){
 const max=Math.max(1,...rows.map(row=>row.amount));
 const total=rows.reduce((sum,row)=>sum+row.amount,0);
 return <section aria-label="Monthly recorded spending" className="ww-month-trend">
  <h4>Monthly Spending Trend</h4>
  {total===0?<p className="ww-small">No spending for this selection.</p>:<>
   <p className="ww-small">Share of the total shown{category?' · '+category:''}</p>
   <ul className="ww-month-columns" aria-label="Monthly amounts and shares" style={{'--ww-month-count':rows.length} as CSSProperties}>
    {rows.map(({month,amount},index)=><li key={month} data-current-month={index===rows.length-1}>
     <span className="ww-month-well" aria-hidden="true">
      {amount>0&&<span className="ww-month-column" style={{blockSize:100*amount/max+'%'}}/>}
     </span>
     <time dateTime={month}>{monthLabel(month)}</time>
     <strong>{amount?money(amount,currency):'None logged'}</strong>
     <span className="ww-month-share">{shareOfTotal(amount,total)}</span>
    </li>)}
   </ul>
  </>}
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
 const start=insights.months.findIndex(row=>row.amount>0);
 const trend=start<0?[]:insights.months.slice(start);
 return <section className="ww-panel ww-trip-insights ww-spending-insights" aria-label="Spending insights">
  <header className="ww-insight-header"><h3>Spending Breakdown</h3>
   <p className="ww-small">See where your money went, one currency at a time. No amounts are converted.</p></header>
   {!currency?<p>Record an expense to see a breakdown.</p>:<>
    <div className="ww-insight-filters">
     <label>Currency<select aria-label="Insight currency" value={currency} onChange={event=>{setChoice(event.target.value);setChosenMonth('');}}>
      {codes.map(code=><option key={code}>{code}</option>)}
     </select></label>
     {months.length>0&&<>
      <label>Month<select aria-label="Trend ending month" value={end} onChange={event=>setChosenMonth(event.target.value)}>
       {months.map(month=><option key={month} value={month}>{monthLabel(month)}</option>)}
      </select></label>
      <label>Trend category<select aria-label="Trend category" value={category||''} onChange={event=>{
       const selected=CATEGORIES.find(value=>value===event.target.value);
       setCategory(selected);
      }}><option value="">All categories</option>{CATEGORIES.map(value=><option key={value}>{value}</option>)}</select></label>
     </>}
    </div>
    {end?<div className="ww-insight-charts">
     <MonthlySpendingColumns currency={currency} rows={trend} category={category}/>
     <CategoryTable month={end} currency={currency} rows={insights.categories}/>
    </div>:<p>No actual expenses recorded in {currency} yet.</p>}
   </>}
 </section>;
}
function CategoryTable({month,currency,rows}:{month:string;currency:string;rows:[ExpenseCategory,number][]}) {
 const total=rows.reduce((sum,[,amount])=>sum+amount,0);
 return <section className="ww-insight-category" aria-label={'Spending by category · '+monthLabel(month)}>
  <h4>Spending by category</h4><p className="ww-small">{monthLabel(month)} · All categories</p>
  {rows.length===0?<p>No spending for this month.</p>:<table>
   <caption className="ww-insight-sr-only">Spending by category in {monthLabel(month)}, {currency}</caption>
   <thead><tr><th scope="col">Category</th><th scope="col">Spent</th><th scope="col">Share</th></tr></thead>
   <tbody>{rows.map(([name,amount])=><tr key={name}><th scope="row">{name}</th><td>{money(amount,currency)}</td><td>{shareOfTotal(amount,total)}</td></tr>)}</tbody>
   <tfoot><tr><th scope="row">Total</th><td>{money(total,currency)}</td><td>100%</td></tr></tfoot>
  </table>}
 </section>;
}
export function TripBudgetComparison({plans,expenses,preferredCurrency}:{plans:SavedItinerary[];expenses:Expense[];preferredCurrency:string}){
 const today=localDay();
 const codes=useMemo(()=>insightCurrencies(plans,expenses,today),[plans,expenses,today]);
 const [choice,setChoice]=useState('');
 const currency=codes.includes(choice)?choice:codes.includes(preferredCurrency)?preferredCurrency:codes[0]||'';
 const {comparison}=useMemo(()=>spendingInsights(plans,expenses,currency,'',undefined,today),[plans,expenses,currency,today]);
 return <section aria-label="Cross-trip budget comparison" className="ww-panel ww-trip-insights ww-insight-comparisons">
  <div className="ww-insight-comparison-head"><div><h3>Budgets vs. actual spending</h3>
   <p className="ww-small">All dates. Only payments linked to a trip count against its budget. Currencies are not converted.</p></div>
   {currency&&<label>Currency<select aria-label="Budget comparison currency" value={currency} onChange={event=>setChoice(event.target.value)}>
    {codes.map(code=><option key={code}>{code}</option>)}
   </select></label>}
  </div>
  {!currency?<p>Add a trip budget or link an expense to see the comparison.</p>:<>
     {comparison.length===0?<p>No linked trip spending or budgets in {currency}.</p>:<ScrollablePanel label="Trip budget comparison list" initialItems={4} resetKey={currency}><ul className="ww-insight-trips">
      {comparison.map(row=><li key={row.id} data-scroll-item>
       <h4><Link to={'/trip?plan='+encodeURIComponent(row.id)+'#trip-budget'}>{row.name}</Link></h4>
       <dl><div><dt>Planned budget</dt><dd>{row.budget===undefined?(plannedBudgetIntentLabel(row.budgetIntent)||'Not set in this currency'):money(row.budget,currency)}</dd></div>
        <div><dt>Linked actual</dt><dd>{row.spent===undefined?'None logged':money(row.spent,currency)}</dd></div>
        {row.balance!==undefined&&<div><dt>{row.balance<0?'Over budget':'Remaining'}</dt><dd>{money(Math.abs(row.balance),currency)}</dd></div>}
       </dl>
      </li>)}
     </ul></ScrollablePanel>}
  </>}
 </section>;
}
