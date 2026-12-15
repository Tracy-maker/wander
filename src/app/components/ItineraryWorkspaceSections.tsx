import {FiArrowLeft,FiBookOpen,FiCalendar,FiCompass,FiCreditCard} from 'react-icons/fi';
import {Link} from 'react-router-dom';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {money} from '../../utils/tripPlan.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import {tripReportSpending} from '../../utils/tripInsights';
import './itinerary-workspace.css';

const workspaceSections=[
 {id:'trip-workspace-plan',label:'My Plan',Icon:FiCalendar},
 {id:'trip-workspace-what-if',label:'What If',Icon:FiCompass},
 {id:'trip-workspace-spending',label:'My Spending',Icon:FiCreditCard},
 {id:'trip-workspace-memories',label:'My Memories',Icon:FiBookOpen},
] as const;

export function ItineraryWorkspaceNav(){
 return <nav className="ww-workspace-nav" aria-label="Trip workspace">
  <Link className="ww-workspace-back" to="/trip#trip-plans"><FiArrowLeft aria-hidden="true"/>All trips</Link>
  {workspaceSections.map(({id,label,Icon})=><a key={id} href={'#'+id} onClick={event=>{
   if(event.defaultPrevented||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   const section=document.getElementById(id);
   if(!section)return;
   event.preventDefault();
   const heading=section.querySelector<HTMLElement>('[data-workspace-heading]');
   heading?.focus({preventScroll:true});
   section.scrollIntoView({block:'start'});
  }}><Icon aria-hidden="true"/>{label}</a>)}
 </nav>;
}

export function ItineraryWhatIf(){
 return <section id="trip-workspace-what-if" className="ww-panel ww-workspace-card ww-workspace-what-if" aria-labelledby="trip-workspace-what-if-heading">
  <p className="ww-workspace-kicker">Coming to this trip</p>
  <h2 id="trip-workspace-what-if-heading" data-workspace-heading tabIndex={-1}>What If</h2>
  <p>Compare a slower day or a different start before making changes. This preview shows where comparisons will live. Simulation is not available here yet.</p>
 </section>;
}

export function ItinerarySpendingSummary({plan,day,expenses,sample=false}:{
 plan:SavedItinerary; day:string; expenses:readonly Expense[]|null; sample?:boolean;
}){
 const report=expenses===null?null:tripReportSpending(plan,expenses);
 const log='/trip?'+new URLSearchParams({plan:plan.id,expenseTrip:plan.id,spendingDate:day})+'#trip-log';
 return <section id="trip-workspace-spending" className="ww-panel ww-workspace-card" aria-labelledby="trip-workspace-spending-heading">
  <h2 id="trip-workspace-spending-heading" data-workspace-heading tabIndex={-1}>My Spending</h2>
  <div className="ww-workspace-spending">
   <div><h3>Planned budget</h3>
    <p>{report?.budget?money(report.budget.planned,report.budget.currency)+" "+report.budget.currency:plan.budgetIntent==='free'?'No spending planned':report===null?'See budget in My Trip':'Not set'}</p>
   </div>
   <div><h3>Actual spending</h3>
    {report===null?<p>Spending is unavailable on this device right now.</p>:report.currencies.length?
      <ul aria-label="Actual spending for this trip">{report.currencies.map(row=><li key={row.currency}>{money(row.total,row.currency)} <small>{row.currency} · {row.count} {row.count===1?'payment':'payments'}</small></li>)}</ul>:
      <p>No payments linked to this trip yet.</p>}
   </div>
  </div>
  {report?.currencies.length?<details className="ww-workspace-breakdown"><summary>Spending by category</summary>
   {report.currencies.map(row=><dl key={row.currency} aria-label={'Categories in '+row.currency}>
    {row.categories.map(([name,amount])=><div key={name}><dt>{name}</dt><dd>{money(amount,row.currency)}</dd></div>)}
   </dl>)}
  </details>:null}
  {sample?<p>This sample doesn’t record any spending.</p>:<Link className="ww-link-button ww-workspace-log" to={log}>Log an expense for this trip</Link>}
 </section>;
}
