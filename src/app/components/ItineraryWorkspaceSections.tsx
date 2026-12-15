import {FiArrowLeft,FiBookOpen,FiCalendar,FiCompass,FiCreditCard,FiGrid} from 'react-icons/fi';
import {Link,useLocation} from 'react-router-dom';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {money} from '../../utils/tripPlan.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import {isRecordedExpense,mixedTripCurrencyNote,tripReportBalanceLabel,tripReportHasOtherCurrencies,tripReportSpending} from '../../utils/tripInsights';
import './itinerary-workspace.css';

const workspaceSections=[
 {id:'overview',label:'Overview',compact:'Summary',Icon:FiGrid},
 {id:'plan',label:'My Plan',compact:'Plan',Icon:FiCalendar},
 {id:'what-if',label:'What If',compact:'What If',Icon:FiCompass},
 {id:'spending',label:'My Spending',compact:'Spending',Icon:FiCreditCard},
 {id:'memories',label:'My Memories',compact:'Memories',Icon:FiBookOpen},
] as const;
type WorkspaceView=typeof workspaceSections[number]['id'];

export function itineraryWorkspaceView(search:string,hash:string):WorkspaceView{
 const legacy=workspaceSections.find(({id})=>hash==='#trip-workspace-'+id);
 const view=new URLSearchParams(search).get('view');
 return legacy?.id??workspaceSections.find(({id})=>id===view)?.id??'plan';
}

export function ItineraryWorkspaceNav({active}:{active:WorkspaceView}){
 const {pathname,search}=useLocation();
 return <nav className="ww-workspace-nav" aria-label="Trip workspace">
  <Link className="ww-workspace-back" to="/trip#trip-plans" aria-label="All trips"><FiArrowLeft aria-hidden="true"/><span>Trips</span></Link>
  {workspaceSections.map(({id,label,compact,Icon})=>{
   const next=new URLSearchParams(search);
   next.set('view',id);
   if(id!=='plan')next.delete('review');
   return <Link key={id} data-workspace-view={id} to={{pathname,search:next.toString()}} aria-label={label} aria-current={active===id?'page':undefined}><Icon aria-hidden="true"/><span className="ww-workspace-full-label">{label}</span><span className="ww-workspace-short-label">{compact}</span></Link>;
  })}
 </nav>;
}

export function ItineraryWorkspaceOverview({plan,dates,preview}:{plan:SavedItinerary; dates:string[]; preview:boolean}){
 const {pathname,search}=useLocation();
 const next=new URLSearchParams(search);
 next.set('view','plan');
 const stopCount=plan.days.reduce((sum,day)=>sum+day.items.length,0);
 return <section className="ww-panel ww-workspace-card ww-workspace-overview" aria-labelledby="trip-overview-heading">
  <h2 id="trip-overview-heading" data-workspace-heading tabIndex={-1}>Overview</h2>
  <p>{dates[0]}{dates.length>1?' to '+dates[dates.length-1]:''} · {dates.length} {dates.length===1?'day':'days'} · {stopCount} planned {stopCount===1?'stop':'stops'}</p>
  <p>{preview?'Explore this sample before creating your own trip.':'See the day-by-day itinerary to check the map, add stops, or adjust your plans.'}</p>
  <Link className="ww-link-button ww-workspace-log" to={{pathname,search:next.toString()}}>Open My Plan</Link>
 </section>;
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
 const recorded=(expenses??[]).filter(item=>item.itineraryId===plan.id&&isRecordedExpense(item))
  .sort((a,b)=>b.day.localeCompare(a.day)||a.name.localeCompare(b.name));
 const activities=plan.days.flatMap(x=>x.items);
 const priced=activities.filter(x=>typeof x.estimate==='number'&&Number.isFinite(x.estimate)&&x.estimate>=0);
 const estimate=priced.reduce((sum,x)=>sum+(x.estimate??0),0);
 const displayEstimate=new Intl.NumberFormat('en-AU',{style:'currency',currency:plan.currency,currencyDisplay:'code'});
 const balance=tripReportBalanceLabel(report??{currencies:[]});
 const log='/trip?'+new URLSearchParams({plan:plan.id,expenseTrip:plan.id,spendingDate:day})+'#trip-log';
 return <section id="trip-workspace-spending" className="ww-panel ww-workspace-card" aria-labelledby="trip-workspace-spending-heading">
  <h2 id="trip-workspace-spending-heading" data-workspace-heading tabIndex={-1}>My Spending</h2>
  <p>Actual payments shown here are linked to this trip. Daily Spending in My Trip includes all payments.</p>
  <div className="ww-workspace-spending">
   <div><h3>Planned budget</h3>
    <p>{report?.budget?money(report.budget.planned,report.budget.currency)+" "+report.budget.currency:plan.budgetIntent==='free'?'No spending planned':report===null?'See budget in My Trip':plan.budgetIntent==='later'?'Decide later':'Not set'}</p>
   </div>
   <div><h3>Estimated activity costs</h3>
    {priced.length?<p>{displayEstimate.format(estimate)}{priced.length<activities.length?' · partial estimate':''}</p>:<p>No activity estimates recorded.</p>}
    {priced.length>0&&<small>{priced.length} of {activities.length} activities priced. Not a full trip forecast.</small>}
   </div>
   <div><h3>Actual spending</h3>
    {report===null?<p>Spending is unavailable on this device right now.</p>:report.currencies.length?
      <ul aria-label="Actual spending for this trip">{report.currencies.map(row=><li key={row.currency}>{money(row.total,row.currency)} <small>{row.currency} · {row.count} {row.count===1?'payment':'payments'}</small></li>)}</ul>:
      <p>No payments linked to this trip yet.</p>}
   </div>
  </div>
  {balance&&report?.budget&&report.budget.balance!==undefined&&<p>{balance}: {money(Math.abs(report.budget.balance),report.budget.currency)} {report.budget.currency}</p>}
  {report&&tripReportHasOtherCurrencies(report)&&<p className="ww-small">{mixedTripCurrencyNote}</p>}
  {report?.currencies.length?<details className="ww-workspace-breakdown"><summary>Spending by category</summary>
   {report.currencies.map(row=><dl key={row.currency} aria-label={'Categories in '+row.currency}>
    {row.categories.map(([name,amount])=><div key={name}><dt>{name}</dt><dd>{money(amount,row.currency)}</dd></div>)}
   </dl>)}
  </details>:null}
  {recorded.length>0&&<div className="ww-workspace-receipts">
   <h3>Recorded payments</h3>
   <ul aria-label="Payment records for this trip">{recorded.map(item=><li key={item.id}>
    <div><strong>{item.name}</strong><small><time dateTime={item.day}>{item.day}</time> · {item.category}</small></div>
    <span>{money(item.amount,item.currency)} {item.currency}</span>
   </li>)}</ul>
  </div>}
  <p className="ww-small">Payments retain their original currency. <Link to="/currency">Estimate a currency conversion</Link> without changing a payment.</p>
  {sample?<p>This sample doesn’t record any spending.</p>:<Link className="ww-link-button ww-workspace-log" to={log}>Log an expense for this trip</Link>}
 </section>;
}
