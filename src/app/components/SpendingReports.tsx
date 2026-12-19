import {useMemo,useState} from 'react';
import {money,localDay,validDay,CATEGORIES} from '../../utils/tripPlan.mjs';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {spendingReport} from '../../utils/spendingReports';
import type {SpendingScope} from '../../utils/spendingReports';
import './spending-reports.css';

const dateLabel=(date:string)=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
function downloadReport(entries:Expense[],name:string){
 const csv=(value:string)=>'"'+value.replace(/^([\s]*[=+\-@\t\r])/,"'$1").replace(/"/g,'""')+'"';
 const rows=[['Date','Description','Category','Currency','Amount'],...entries.map(e=>[
  e.day,e.name,e.category,e.currency,(e.amount/(10**currencyDecimals(e.currency))).toFixed(currencyDecimals(e.currency)),
 ])];
 const url=URL.createObjectURL(new Blob([rows.map(row=>row.map(csv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download='wanderwhiz-'+name+'-spending.csv';
 document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export default function SpendingReports({plans,expenses,selectedDay}:{plans:SavedItinerary[];expenses:Expense[];selectedDay:string}){
 const [period,setPeriod]=useState<SpendingScope['period']>('month'),[date,setDate]=useState(''),[planId,setPlanId]=useState('');
 const [category,setCategory]=useState(''),[currency,setCurrency]=useState('');
 const today=localDay();
 const anchor=validDay(date)&&date<=today?date:validDay(selectedDay)&&selectedDay<=today?selectedDay:today;
 const trip=plans.find(plan=>plan.id===planId);
 const scope:SpendingScope=period==='trip'?{period,id:trip?.id||''}:{period,anchor};
 const codes=useMemo(()=>Array.from(new Set(expenses.map(e=>e.currency))).sort(),[expenses]);
 const activeCurrency=codes.includes(currency)?currency:'';
 const report=useMemo(()=>spendingReport(expenses.filter(e=>(!category||e.category===category)&&(!activeCurrency||e.currency===activeCurrency)),scope,today),[expenses,period,trip?.id,anchor,today,category,activeCurrency]);
 return <section className="ww-panel ww-trip-panel ww-spending-reports" aria-label="Spending reports">
  <h3>Spending Reports</h3>
   <div className="ww-spending-report-tools ww-trip-form">
    <label>Report <select aria-label="Report period" value={period} onChange={event=>setPeriod(event.target.value as SpendingScope['period'])}>
     <option value="week">Weekly</option><option value="month">Monthly</option><option value="trip">By trip</option>
    </select></label>
    {period==='trip'?<label>Trip <select aria-label="Trip for report" value={trip?.id||''} onChange={event=>setPlanId(event.target.value)}>
     <option value="">{plans.length?'Choose a trip':'No saved trips'}</option>
     {plans.map(plan=><option key={plan.id} value={plan.id}>{plan.name} · {plan.destination}</option>)}
    </select></label>:<label>{period==='week'?'Any date in the week':'Any date in the month'} <input type="date" aria-label="Report date" value={anchor} max={today} onChange={event=>setDate(event.target.value)}/></label>}
    <label>Category <select aria-label="Report category" value={category} onChange={event=>setCategory(event.target.value)}>
     <option value="">All categories</option>{CATEGORIES.map(value=><option key={value}>{value}</option>)}
    </select></label>
    <label>Currency <select aria-label="Report currency" value={activeCurrency} onChange={event=>setCurrency(event.target.value)}>
     <option value="">All currencies</option>{codes.map(code=><option key={code}>{code}</option>)}
    </select></label>
   </div>
   {period==='trip'&&!trip?<p className="ww-small">Select a saved trip to see the payments linked to it.</p>:<>
    <p className="ww-small">{trip&&period==='trip'?trip.name:report.dates?dateLabel(report.dates.start)+' – '+dateLabel(report.dates.end):''} · {period==='trip'?'Linked payments only':'Includes everyday and trip spending'}.</p>
    <div aria-live="polite" aria-atomic="true">{report.totals.length?<dl className="ww-spending-report-totals" aria-label="Report totals by currency">
     {report.totals.map(({currency,amount,count})=><div key={currency}><dt>{currency} <small>· {count} {count===1?'payment':'payments'}</small></dt><dd>{money(amount,currency)}</dd></div>)}
    </dl>:<p>No recorded payments for this report.</p>}</div>
    {report.totals.length>0&&<div className="ww-trip-actions"><button className="ww-secondary" type="button" onClick={()=>downloadReport(report.records,period==='trip'?'trip':period+'-'+anchor)}>Download report CSV</button></div>}
    <p className="ww-small">Each currency is shown separately. No exchange rates are applied.</p>
   </>}
 </section>;
}
