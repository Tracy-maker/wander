import FieldnotesPins from './FieldnotesPins';
import {isPinOutsideTripCity} from '../../utils/itineraryDestination';
import {ActionButton} from '../design/ActionButton';
import ScrollablePanel from './ScrollablePanel';
import {summarizeStayFinance} from '../../utils/stayFinance';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';
import StaySpending,{type SaveStayFinance} from './StaySpending';
import type {StayDraft} from '../../utils/stayDraft';
import StructuredTripBudget from './StructuredTripBudget';
import {readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import {TripSpendingFx} from './TripSpendingFx';
import {useState} from 'react';
import {ExpenseEditor,type ExpenseFormDraft} from './SpendingCalendar';
import {useTrip} from './TripContext';
import {inspectSavedItineraries} from '../../utils/pipItinerary.mjs';
import {FiArrowLeft,FiBookOpen,FiCalendar,FiCompass,FiCreditCard,FiGrid} from 'react-icons/fi';
import {Link,useLocation} from 'react-router-dom';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {actualExpenseDateError,localDay,money} from '../../utils/tripPlan.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import {isRecordedExpense,mixedTripCurrencyNote,tripReportBalanceLabel,tripReportHasOtherCurrencies,tripReportSpending} from '../../utils/tripInsights';
import {destinationBrief} from '../../utils/destinationBrief';
import {publicExploreLink} from '../../utils/pipDestination';
import {tripDiscoveryLink} from '../../utils/discoveryTrip';
import type {EventCity} from '../../utils/eventCities.mjs';
import './itinerary-workspace.css';

const workspaceSections=[
 {id:'overview',label:'Overview',Icon:FiGrid},
 {id:'plan',label:'My Plan',Icon:FiCalendar},
 {id:'what-if',label:'What If',Icon:FiCompass},
 {id:'spending',label:'My Spending',Icon:FiCreditCard},
 {id:'memories',label:'My Memories',Icon:FiBookOpen},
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
  <Link className="ww-workspace-back" to="/trip#trip-plans"><FiArrowLeft aria-hidden="true"/><span>All trips</span></Link>
  {workspaceSections.map(({id,label,Icon})=>{
   const next=new URLSearchParams(search);
   next.set('view',id);
   if(id!=='plan')next.delete('review');
   return <Link key={id} data-workspace-view={id} to={{pathname,search:next.toString()}} aria-current={active===id?'page':undefined}><Icon aria-hidden="true"/><span>{label}</span></Link>;
  })}
 </nav>;
}

export function ItineraryWorkspaceOverview({plan,dates,preview,stage,travelers,city}:{
 plan:SavedItinerary;dates:string[];preview:boolean;stage?:'planning'|'traveling'|'finished';travelers:number;city:EventCity|null;
}){
 const {pathname,search}=useLocation();
 const viewLink=(view:string)=>{const next=new URLSearchParams(search);next.set('view',view);return {pathname,search:next.toString()};};
 const brief=destinationBrief(city);
 const location=city?{...city,label:plan.destination}:null;
 const stopCount=plan.days.reduce((sum,day)=>sum+day.items.length,0);
 const status=preview?'Sample trip':stage==='finished'?'Archived':stage==='traveling'?'In progress':stage==='planning'?'Planning':'Unavailable on this device';
 return <section className="ww-panel ww-workspace-card ww-workspace-overview" aria-labelledby="trip-overview-heading">
  <h2 id="trip-overview-heading" data-workspace-heading tabIndex={-1}>Overview</h2>
  <div className="ww-fieldnotes-overview"><div><dl className="ww-workspace-overview-facts">
   <div><dt>Destination</dt><dd>{plan.destination}</dd></div>
   <div><dt>Travel dates</dt><dd>{dates[0]}{dates.length>1?' to '+dates[dates.length-1]:''}</dd></div>
   <div><dt>Travelers</dt><dd>{travelers} {travelers===1?'traveler':'travelers'}</dd></div>
   <div><dt>Trip status</dt><dd>{status}</dd></div>
  </dl>
  <p>{dates.length} {dates.length===1?'day':'days'} · {stopCount} planned {stopCount===1?'stop':'stops'}</p>
  {preview&&<p>Explore this sample before creating your own trip.</p>}
  </div><FieldnotesPins city={city} places={plan.days.flatMap(day=>day.items.flatMap(item=>item.place&&!isPinOutsideTripCity(city,item.place)?[{...item.place,id:item.id}]:[]))} label="Destination map"/></div>
  <div className="ww-overview-actions">
   <Link className="ww-control" data-variant="primary" to={viewLink('plan')}><FiCalendar aria-hidden="true"/>Open My Plan</Link>
   {!preview&&<Link className="ww-control" data-variant="secondary" to={viewLink('memories')}><FiBookOpen aria-hidden="true"/>Open My Memories</Link>}
   {!brief&&location&&<Link className="ww-control" data-variant="secondary" to={!preview&&dates[0]?tripDiscoveryLink('/attractions',location,dates[0],plan.id):publicExploreLink(location)}><FiCompass aria-hidden="true"/>Explore {city?.name.split(',')[0]}</Link>}
  </div>
  {brief?<section className="ww-trip-inline ww-workspace-date-tools" aria-labelledby="trip-destination-brief">
   <h3 id="trip-destination-brief">{brief.heading}</h3>
   <p>{brief.intro}</p>
   <details className="ww-workspace-breakdown">
    <summary>Local tips</summary>
    <dl>{brief.details.map(([label,tip,source])=><div key={label}>
     <dt><strong>{label}</strong></dt><dd>{tip} <a href={source} target="_blank" rel="noreferrer">Visitor guide</a></dd>
    </div>)}</dl>
   </details>
  </section>:null}

 </section>;
}

export type WorkspacePaymentEdit={creating:boolean;record:Expense;draft:{current:ExpenseFormDraft|null}};
export function ItinerarySpendingSummary({plan,day,expenses,sample=false,editing,setEditing,stays=[],stayRevision=null,onSaveStays,canWriteStays}:{
 stays?:readonly StayDraft[];stayRevision?:string|null;onSaveStays?:SaveStayFinance;canWriteStays?:()=>boolean;plan:SavedItinerary; day:string; expenses:readonly Expense[]|null; sample?:boolean; editing:WorkspacePaymentEdit|null; setEditing:(value:WorkspacePaymentEdit|null)=>void;
}){
 const {persistTrip}=useTrip();
 const [feedback,setFeedback]=useState('');
 const exists=()=>{const stored=inspectSavedItineraries();return !stored.unreadable&&stored.plans.some(row=>row.id===plan.id);};
 const same=(a:Expense,b:Expense)=>a.id===b.id&&a.itineraryId===b.itineraryId&&a.name===b.name&&a.amount===b.amount&&a.currency===b.currency&&a.category===b.category&&a.day===b.day;
 function saveExpense(next:Expense){
  if(sample||expenses===null||!editing||!exists()||editing.record.id!==next.id||next.itineraryId!==plan.id)return false;
  let applied=false;
  const saved=persistTrip(current=>{
   if(editing.creating?current.expenses.length>=500||current.expenses.some(row=>row.id===next.id):
    !current.expenses.some(row=>same(row,editing.record)))return current;
   applied=true;
   return {...current,expenses:editing.creating?[...current.expenses,next]:current.expenses.map(row=>row.id===next.id?next:row)};
  });
  if(!applied||!saved)return false;
  setEditing(null);setFeedback(editing.creating?'Payment added.':'Payment updated.');return true;
 }
 function deleteExpense(record:Expense){
  if(sample||expenses===null||!exists()||record.itineraryId!==plan.id||!window.confirm('Delete this expense? It will be removed from this trip and Daily Spending.'))return;
  let applied=false;
  const saved=persistTrip(current=>{
   if(!current.expenses.some(row=>same(row,record)))return current;
   applied=true;return {...current,expenses:current.expenses.filter(row=>row.id!==record.id)};
  });
  setFeedback(saved&&applied?'Payment deleted.':'Payment changed or could not be deleted. Review the latest record.');
 }
 const report=expenses===null?null:tripReportSpending(plan,expenses);
 const recorded=(expenses??[]).filter(item=>item.itineraryId===plan.id&&isRecordedExpense(item))
  .sort((a,b)=>b.day.localeCompare(a.day)||a.name.localeCompare(b.name));
 const activities=plan.days.flatMap(x=>x.items);
 const priced=activities.filter(x=>typeof x.estimate==='number'&&Number.isFinite(x.estimate)&&x.estimate>=0);
 const estimate=priced.reduce((sum,x)=>sum+(x.estimate??0),0);
 const displayEstimate=new Intl.NumberFormat('en-AU',{style:'currency',currency:plan.currency,currencyDisplay:'code'});
 const lodging=summarizeStayFinance(stays,expenses,plan.id);
 const forecast=new Map(lodging.estimated.map(row=>[row.currency,row.total]));
 const activityMinor=Math.round(estimate*10**currencyDecimals(plan.currency));
 if(priced.length&&Number.isSafeInteger(activityMinor))forecast.set(plan.currency,(forecast.get(plan.currency)??0)+activityMinor);
 const forecastRows=[...forecast].map(([currency,total])=>({currency,total}));
 const knownInBudgetCurrency=forecast.get(plan.currency);
 const partialForecast=lodging.unknownEstimate>0||priced.length<activities.length;
 const balance=tripReportBalanceLabel(report??{currencies:[]});
 const log='/trip?'+new URLSearchParams({plan:plan.id,expenseTrip:plan.id,spendingDate:day})+'#trip-log';
 return <section id="trip-workspace-spending" className="ww-panel ww-workspace-card" aria-labelledby="trip-workspace-spending-heading">
  <div className="ww-spend-workspace-header">
   <h2 id="trip-workspace-spending-heading" data-workspace-heading tabIndex={-1}>My Spending</h2>
   {!sample&&expenses!==null&&!editing&&<ActionButton variant="primary" onClick={()=>{setFeedback('');setEditing({creating:true,draft:{current:null},record:{id:globalThis.crypto?.randomUUID?.()||Date.now()+':'+Math.random(),name:'',day:actualExpenseDateError(day)?localDay():day,amount:0,currency:plan.currency,category:'Food',itineraryId:plan.id}});}}>Add a payment</ActionButton>}
  </div>
  <p>Actual payments for this trip. See all payments in Daily Spending.</p>
  <div className="ww-workspace-spending">
   <div><h3>Planned budget</h3>
    <p>{report?.budget?money(report.budget.planned,report.budget.currency)+" "+report.budget.currency:plan.budgetIntent==='free'?'No spending planned':report===null?'See budget in My Trip':plan.budgetIntent==='later'?'Decide later':'Not set'}</p>
   </div>
   <div><h3>Actual spending</h3>
    {report===null?<p>Spending is unavailable on this device right now.</p>:report.currencies.length?
      <ul aria-label="Actual spending for this trip">{report.currencies.map(row=><li key={row.currency}>{money(row.total,row.currency)} <small>{row.currency} · {row.count} {row.count===1?'payment':'payments'}</small></li>)}</ul>:
      <p>No payments linked to this trip yet.</p>}
   </div>
   <div className="ww-trip-balance-metric" data-over-limit={Boolean(report?.budget&&report.budget.balance!==undefined&&report.budget.balance<0)}>
    <h3>{balance||'Remaining budget'}</h3>
    {balance&&report?.budget&&report.budget.balance!==undefined?<p>{money(Math.abs(report.budget.balance),report.budget.currency)} {report.budget.currency}</p>:<p>{report?.budget?'No payments in budget currency':'Not available'}</p>}
   </div>
  </div>
  {!sample&&expenses!==null&&<StructuredTripBudget key={plan.id} plan={plan} expenses={expenses} stays={stays} editable={readTripLifecycle(plan.id).stage!=='finished'}/>}
  {!sample&&expenses!==null&&editing&&<div className="ww-workspace-expense-form">
   <ExpenseEditor key={editing.record.id} creating={editing.creating} draft={editing.draft} fixedTrip expense={editing.record} defaultCurrency={plan.currency} itineraries={[]} onSave={saveExpense} onCancel={()=>setEditing(null)}/>
  </div>}
  <section className="ww-trip-inline ww-spend-estimate" aria-label="Activity cost estimates"><div><h3>Estimated activity costs</h3>
    {priced.length?<p>{displayEstimate.format(estimate)}{priced.length<activities.length?' · partial estimate':''}</p>:<p>No activity estimates recorded.</p>}
    {priced.length>0&&<small>{priced.length} of {activities.length} activities priced. Not a full trip forecast.</small>}
   </div></section>
  {stays.length>0&&<>
   <section className="ww-trip-inline" aria-label="Budget planning estimates">
    <h3>Known trip cost estimates</h3>
    <p className="ww-small">Includes estimated activities and accommodation, not an additional expense or a full trip forecast{partialForecast?' · some estimates missing':''}.</p>
    {forecastRows.length?<ul>{forecastRows.map(row=><li key={row.currency}>{money(row.total,row.currency)} {row.currency}</li>)}</ul>:<p>No complete estimates recorded.</p>}
    {report?.budget&&knownInBudgetCurrency!==undefined&&<p>{knownInBudgetCurrency>report.budget.planned?'Known estimates exceed budget by':'Budget less known estimates'}: {money(Math.abs(report.budget.planned-knownInBudgetCurrency),plan.currency)} {plan.currency}{forecastRows.some(row=>row.currency!==plan.currency)?' · other currencies not included':''}.</p>}
    <TripSpendingFx currency={plan.currency} rows={forecastRows} purpose="planning"/>
   </section>
   <StaySpending key={plan.id} stays={stays} expenses={expenses} tripId={plan.id} currency={plan.currency} revision={stayRevision} canWriteScope={canWriteStays} onSave={!sample&&!editing?onSaveStays:undefined}/>
  </>}
  {report&&tripReportHasOtherCurrencies(report)&&<p className="ww-small">{mixedTripCurrencyNote}</p>}
  {!sample&&report&&<TripSpendingFx currency={plan.currency} rows={report.currencies}/>}
  {report?.currencies.length?<details className="ww-workspace-breakdown"><summary>Spending by category</summary>
   {report.currencies.map(row=><dl key={row.currency} aria-label={'Categories in '+row.currency}>
    {row.categories.map(([name,amount])=><div key={name}><dt>{name}</dt><dd>{money(amount,row.currency)}</dd></div>)}
   </dl>)}
  </details>:null}


  {feedback&&<p role="status">{feedback}</p>}
  {sample?<p>This sample doesn’t record any spending.</p>:<Link className="ww-workspace-log ww-spend-secondary-link" to={log}>Log an expense for this trip</Link>}
  <p className="ww-small">Payments retain their original currency. <Link to="/currency">Estimate a currency conversion</Link> without changing a payment.</p>
  {recorded.length>0&&<div className="ww-workspace-receipts">
   <h3>Recorded payments</h3>
   <ScrollablePanel label="Scrollable trip payments" initialItems={3} compactOnMobile resetKey={plan.id}>
   <ul aria-label="Payment records for this trip">{recorded.map(item=><li key={item.id} data-scroll-item>
    <div><strong>{item.name}</strong><small><time dateTime={item.day}>{item.day}</time> · {item.category}</small></div>
    <span>{money(item.amount,item.currency)} {item.currency}</span>
    {!sample&&expenses!==null&&<div className="ww-workspace-receipt-actions">
     <button type="button" className="ww-secondary" disabled={!!editing} aria-label={'Edit payment '+item.name} onClick={()=>{setFeedback('');setEditing({creating:false,record:item,draft:{current:null}});}}>Edit</button>
     <button type="button" className="ww-secondary" disabled={!!editing} aria-label={'Delete payment '+item.name} onClick={()=>deleteExpense(item)}>Delete</button>
    </div>}
   </li>)}</ul>
   </ScrollablePanel>
  </div>}
 </section>;
}
