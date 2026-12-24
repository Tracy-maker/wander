import {Link} from 'react-router-dom';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {localDay,money} from '../../utils/tripPlan.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';
import {isRecordedExpense} from '../../utils/tripInsights';

export function spendRows(entries:Expense[],field:'day'|'category'){
 const bins=new Map<string,number>();
 for(const e of entries)bins.set(e[field],(bins.get(e[field])||0)+e.amount);
 return Array.from(bins).sort(field==='day'?(a,b)=>a[0].localeCompare(b[0]):(a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
}

function saveCSV(entries:Expense[]){
 const csv=(v:string|number)=>'"'+String(v).replace(/^(\s*[=+\-@])/,"'$1").replace(/"/g,'""')+'"';
 const rows=[['Date','Description','Category','Amount','Currency'],...entries.map(e=>[e.day,e.name,e.category,(e.amount/10**currencyDecimals(e.currency)).toFixed(currencyDecimals(e.currency)),e.currency])];
 const url=URL.createObjectURL(new Blob([rows.map(row=>row.map(csv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const anchor=document.createElement('a');anchor.href=url;anchor.download='wanderwhiz-trip-spending.csv';document.body.append(anchor);anchor.click();anchor.remove();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function Bars({rows,label,currency}: {rows:[string,number][];label:string;currency:string}){
 const max=Math.max(1,...rows.map(row=>row[1]));
 return <section className="ww-money-breakdown" aria-label={label}><h4>{label}</h4>
  <ul>{rows.map(([name,n])=><li key={name}><span>{name}</span>
   <span className="ww-spend-bar" aria-hidden="true"><i style={{width:Math.round(n/max*100)+'%'}}/></span><strong>{money(n,currency)}</strong></li>)}</ul>
 </section>;
}
export default function TripSpendComparison({plan,expenses}: {plan:SavedItinerary;expenses:Expense[]}){
 const today=localDay(),tripEntries=expenses.filter(e=>e.itineraryId===plan.id);
 const linked=tripEntries.filter(e=>isRecordedExpense(e,today));
 const futureCount=tripEntries.filter(e=>!e.status&&e.day>today).length;
 const matching=linked.filter(e=>e.currency===plan.currency),other=linked.filter(e=>e.currency!==plan.currency);
 const otherTotals=Array.from(new Set(other.map(e=>e.currency))).map(currency=>[currency,other.filter(e=>e.currency===currency).reduce((sum,e)=>sum+e.amount,0)] as const);
 const spent=matching.reduce((sum,e)=>sum+e.amount,0),target=Math.round(plan.budget*10**currencyDecimals(plan.currency)),remaining=target-spent;
 const logTo='/trip?'+new URLSearchParams({plan:plan.id,expenseTrip:plan.id,spendingDate:today})+'#trip-log';
 return <section className="ww-trip-spend-comparison" aria-label="Budget compared with linked expenses">
  <h3>Actual spending for this trip</h3>
  {futureCount>0&&<p className="ww-small">{futureCount===1?'One future-dated entry is':futureCount+' future-dated entries are'} excluded from actual spending and export. Correct the date in the spending calendar.</p>}
  {!linked.length?<p className="ww-small">{futureCount?'No actual expenses linked yet.':'No expenses linked yet. When logging a payment, you can choose to link it to this itinerary.'}</p>:<>
   {matching.length>0?<p>Linked spending in {plan.currency}: <strong>{money(spent,plan.currency)}</strong>. {target>0&&<>{remaining<0?'Over the planned budget by':'Remaining against linked spending'}: <strong>{money(Math.abs(remaining),plan.currency)}</strong>. </>}</p>:
    <p className="ww-small">No linked spending in {plan.currency} yet.</p>}
   {otherTotals.length>0&&<p className="ww-small">Also logged: {otherTotals.map(([code,n])=>money(n,code)+' '+code).join(' · ')}. Different currencies are not converted or counted against this budget.</p>}
   {matching.length>0&&<details><summary>Spending breakdown · {plan.currency}</summary>
    <Bars rows={spendRows(matching,'category')} label="By category" currency={plan.currency}/>
    <Bars rows={spendRows(matching,'day')} label="By date" currency={plan.currency}/>
   </details>}
  </>}
  <div className="ww-trip-actions"><Link className="ww-link-button" to={logTo} aria-label={'Log an expense for this trip: '+plan.name}>Log an expense for this trip</Link>
   {linked.length>0&&<button type="button" className="ww-secondary" onClick={()=>saveCSV(linked)}>Download linked expenses CSV</button>}
  </div>
 </section>;
}
