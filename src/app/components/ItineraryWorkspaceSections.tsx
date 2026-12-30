import FieldnotesPins from './FieldnotesPins';
import {isPinOutsideTripCity} from '../../utils/itineraryDestination';
import {ActionButton} from '../design/ActionButton';
import ScrollablePanel from './ScrollablePanel';
import TripPlanningEstimates from './TripPlanningEstimates';
import StaySpending,{type SaveStayFinance} from './StaySpending';
import type {StayDraft} from '../../utils/stayDraft';
import StructuredTripBudget from './StructuredTripBudget';
import {readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import {TripSpendingFx} from './TripSpendingFx';
import {useEffect,useRef,useState} from 'react';
import {ExpenseEditor,type ExpenseFormDraft} from './SpendingCalendar';
import {useTrip} from './TripContext';
import {inspectSavedItineraries} from '../../utils/pipItinerary.mjs';
import {FiBookOpen,FiCalendar,FiCompass,FiCreditCard,FiGrid,FiMap} from 'react-icons/fi';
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
 {id:'plan',label:'My Itinerary',Icon:FiCalendar},
 {id:'routes',label:'My Routes',Icon:FiMap},
 {id:'what-if',label:'What If',Icon:FiCompass},
 {id:'spending',label:'My Spending',Icon:FiCreditCard},
 {id:'memories',label:'My Memories',Icon:FiBookOpen},
] as const;
type WorkspaceView=typeof workspaceSections[number]['id'];

export function itineraryWorkspaceView(search:string,hash:string):WorkspaceView{
 const legacy=workspaceSections.find(({id})=>hash==='#trip-workspace-'+id);
 const params=new URLSearchParams(search),view=params.get('view'),page=params.get('page');
 // Old shared links, saved bookmarks and Pip handoffs continue to resolve.
 const resolved=legacy?.id??workspaceSections.find(({id})=>id===view)?.id??'plan';
 if(resolved==='plan'&&page==='map')return 'routes';
 if(resolved==='plan'&&page==='settings')return 'overview';
 return resolved;
}

export function TripOverviewLink({active}:{active:WorkspaceView}){
 const {pathname,search}=useLocation();
 const next=new URLSearchParams(search);next.set('view','overview');next.delete('page');next.delete('review');
 return <Link className="ww-control" data-variant="secondary" to={{pathname,search:next.toString()}} aria-current={active==='overview'?'page':undefined}><FiGrid aria-hidden="true"/><span>Overview</span></Link>;
}

export function ItineraryWorkspaceNav({active}:{active:WorkspaceView}){
 const {pathname,search}=useLocation();
 const ref=useRef<HTMLElement>(null);
 useEffect(()=>{const nav=ref.current,chosen=nav?.querySelector<HTMLElement>('[aria-current=page]');if(!nav||!chosen)return;const n=nav.getBoundingClientRect(),c=chosen.getBoundingClientRect();if(c.left<n.left)nav.scrollLeft-=n.left-c.left;else if(c.right>n.right)nav.scrollLeft+=c.right-n.right;},[active]);
 return <nav ref={ref} className="ww-workspace-nav" aria-label="Trip workspace">
  {workspaceSections.filter(section=>section.id!=='overview').map(({id,label,Icon})=>{
   const next=new URLSearchParams(search);
   next.set('view',id);if(id==='plan')next.set('page','day');else next.delete('page');next.delete('review');
   return <Link key={id} data-workspace-view={id} to={{pathname,search:next.toString()}} aria-current={active===id?'page':undefined} aria-label={label}><Icon aria-hidden="true"/><span>{label.startsWith('My ')?<><span className="ww-workspace-prefix">My </span>{label.slice(3)}</>:label}</span></Link>;
  })}
 </nav>;
}

export function ItineraryWorkspaceOverview({plan,dates,preview,stage,travelers,city}:{
 plan:SavedItinerary;dates:string[];preview:boolean;stage?:'planning'|'traveling'|'finished';travelers:number;city:EventCity|null;
}){
 const {pathname,search}=useLocation();
 const viewLink=(view:string)=>{const next=new URLSearchParams(search);next.set('view',view);next.delete('page');next.delete('review');return {pathname,search:next.toString()};};
 const brief=destinationBrief(city);
 const location=city?{...city,label:plan.destination}:null;
 const stopCount=plan.days.reduce((sum,day)=>sum+day.items.length,0);
 const status=preview?'Sample trip':stage==='finished'?'Archived':stage==='traveling'?'In progress':stage==='planning'?'Planning':'Unavailable on this device';
 return <section className="ww-panel ww-workspace-card ww-workspace-overview" aria-labelledby="trip-overview-heading">
  <h2 id="trip-overview-heading" data-workspace-heading tabIndex={-1}>Overview</h2>
  <dl className="ww-workspace-overview-facts">
   <div><dt>Destination</dt><dd>{plan.destination}</dd></div>
   <div><dt>Travel dates</dt><dd>{dates[0]}{dates.length>1?' to '+dates[dates.length-1]:''}</dd></div>
   <div><dt>Travelers</dt><dd>{travelers} {travelers===1?'traveler':'travelers'}</dd></div>
   <div><dt>Trip status</dt><dd>{status}</dd></div>
  </dl>
  <div className="ww-fieldnotes-overview"><FieldnotesPins city={city} places={plan.days.flatMap(day=>day.items.flatMap(item=>item.place&&!isPinOutsideTripCity(city,item.place)?[{...item.place,id:item.id}]:[]))} label="Destination map"/><div>
  <p>{dates.length} {dates.length===1?'day':'days'} · {stopCount} planned {stopCount===1?'stop':'stops'}</p>
  {preview&&<p>Explore this sample before creating your own trip.</p>}
  <div className="ww-overview-actions">
   <Link className="ww-control" data-variant="primary" to={viewLink('plan')}><FiCalendar aria-hidden="true"/>Open My Itinerary</Link>
   {!preview&&<Link className="ww-control" data-variant="secondary" to={{...viewLink('overview'),search:new URLSearchParams({...Object.fromEntries(new URLSearchParams(search)),view:'overview',page:'settings'}).toString()}}>Trip settings</Link>}
   {!preview&&stage!=='finished'&&<Link className="ww-control" data-variant="secondary" to={{...viewLink('plan'),search:new URLSearchParams({...Object.fromEntries(new URLSearchParams(search)),view:'plan',page:'places'}).toString(),hash:'#trip-pip-actions'}}><FiCompass aria-hidden="true"/>Plan with Pip</Link>}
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

  </div></div>
 </section>;
}

export type WorkspacePaymentEdit={creating:boolean;record:Expense;draft:{current:ExpenseFormDraft|null}};
export function ItinerarySpendingSummary({plan,day,expenses,sample=false,editing,setEditing,stays=[],stayRevision=null,onSaveStays,canWriteStays}:{
 stays?:readonly StayDraft[]|null;stayRevision?:string|null;onSaveStays?:SaveStayFinance;canWriteStays?:()=>boolean;plan:SavedItinerary; day:string; expenses:readonly Expense[]|null; sample?:boolean; editing:WorkspacePaymentEdit|null; setEditing:(value:WorkspacePaymentEdit|null)=>void;
}){
 const {persistTrip}=useTrip();
 const [feedback,setFeedback]=useState('');
 const exists=()=>{const stored=inspectSavedItineraries();return !stored.unreadable&&stored.plans.some(row=>row.id===plan.id);};
 const same=(a:Expense,b:Expense)=>a.id===b.id&&a.itineraryId===b.itineraryId&&a.name===b.name&&a.amount===b.amount&&a.currency===b.currency&&a.category===b.category&&a.day===b.day&&a.status===b.status&&a.plannedAmount===b.plannedAmount;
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
 const balance=tripReportBalanceLabel(report??{currencies:[]});
 const dates=[...new Set(recorded.map(row=>row.day))].sort().reverse();
 const daily=dates.map(date=>({date,totals:(report?.currencies??[]).flatMap(row=>{
  const amount=row.days.find(([day])=>day===date)?.[1];return amount===undefined?[]:[{currency:row.currency,amount}];
 })}));
 const log='/trip?'+new URLSearchParams({plan:plan.id,expenseTrip:plan.id,spendingDate:day})+'#trip-log';
 return <section id="trip-workspace-spending" className="ww-panel ww-workspace-card" aria-labelledby="trip-workspace-spending-heading">
  <div className="ww-spend-workspace-header">
   <h2 id="trip-workspace-spending-heading" data-workspace-heading tabIndex={-1}>My Spending</h2>
   {!sample&&expenses!==null&&!editing&&<ActionButton variant="primary" onClick={()=>{setFeedback('');setEditing({creating:true,draft:{current:null},record:{id:globalThis.crypto?.randomUUID?.()||Date.now()+':'+Math.random(),name:'',day:actualExpenseDateError(day)?localDay():day,amount:0,currency:plan.currency,category:'Food',itineraryId:plan.id}});}}>Add expense</ActionButton>}
  </div>
  <div className="ww-workspace-spending">
   <div><h3>Planned budget</h3>
    <p>{report?.budget?money(report.budget.planned,report.budget.currency)+" "+report.budget.currency:plan.budgetIntent==='free'?'Free activities only':report===null?'See budget in My Trip':plan.budgetIntent==='later'?'Decide later':'Not set'}</p>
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
  {report&&tripReportHasOtherCurrencies(report)&&<p className="ww-small">{mixedTripCurrencyNote}</p>}
  <div className="ww-spending-workbench"><div>
  <section aria-label="Actual payments">
  <h3>Recorded payments</h3>
  {!sample&&expenses!==null&&editing&&<div className="ww-workspace-expense-form">
   <ExpenseEditor key={editing.record.id} creating={editing.creating} draft={editing.draft} fixedTrip expense={editing.record} defaultCurrency={plan.currency} itineraries={[]} onSave={saveExpense} onCancel={()=>setEditing(null)}/>
  </div>}
  {feedback&&<p role="status">{feedback}</p>}
  {sample?<p>This sample doesn’t record any spending.</p>:<Link className="ww-workspace-log ww-spend-secondary-link" to={log} aria-label="Log an expense for this trip">Record in Daily Spending</Link>}
  {recorded.length>0?<div className="ww-workspace-receipts">
   <ScrollablePanel label="Scrollable trip payments" initialItems={3} compactOnMobile resetKey={plan.id}>
   <ul aria-label="Payment records for this trip">{recorded.map(item=><li key={item.id} data-scroll-item>
    <div><strong>{item.name}</strong><small><time dateTime={item.day}>{item.day}</time> · {item.category}</small></div>
    <span>{money(item.amount,item.currency)} {item.currency}</span>
    {!sample&&expenses!==null&&<div className="ww-workspace-receipt-actions">
     <ActionButton variant="text" disabled={!!editing} aria-label={'Edit payment '+item.name} onClick={()=>{setFeedback('');setEditing({creating:false,record:item,draft:{current:null}});}}>Edit</ActionButton>
     <ActionButton variant="danger" disabled={!!editing} aria-label={'Delete payment '+item.name} onClick={()=>deleteExpense(item)}>Delete</ActionButton>
    </div>}
   </li>)}</ul>
   </ScrollablePanel>
  </div>:!sample&&expenses!==null&&<p className="ww-small">No actual payments recorded. Add an expense when you pay for something on this trip.</p>}
  {daily.length>0&&<details className="ww-workspace-breakdown"><summary>Spending by day</summary>
   <ScrollablePanel label="Daily payment totals" initialItems={4} compactOnMobile resetKey={plan.id}><dl>{daily.map(row=><div key={row.date} data-scroll-item><dt><time dateTime={row.date}>{row.date}</time></dt><dd>{row.totals.map(total=><span key={total.currency}>{money(total.amount,total.currency)} {total.currency}</span>)}</dd></div>)}</dl></ScrollablePanel>
  </details>}
  {report?.currencies.length?<details className="ww-workspace-breakdown"><summary>Spending by category</summary>
   {report.currencies.map(row=><dl key={row.currency} aria-label={'Categories in '+row.currency}>
    {row.categories.map(([name,amount])=><div key={name}><dt>{name}</dt><dd>{money(amount,row.currency)} {row.currency}</dd></div>)}
   </dl>)}
  </details>:null}
  {!sample&&report&&<TripSpendingFx currency={plan.currency} rows={report.currencies}/>}
  <p className="ww-small">Original currencies are kept. <Link to="/currency">Estimate a currency conversion</Link>.</p>
  </section>
  </div><div>
  <section aria-label="Planning costs">
   <h3>Planning costs</h3>
   <TripPlanningEstimates plan={plan} stays={stays}/>
   {!!stays?.length&&<StaySpending key={plan.id} stays={stays} expenses={expenses} tripId={plan.id} currency={plan.currency} revision={stayRevision} canWriteScope={canWriteStays} onSave={!sample&&!editing?onSaveStays:undefined}/>}
   {!sample&&expenses!==null&&<details className="ww-workspace-breakdown"><summary>Budget guidance and targets</summary><StructuredTripBudget key={plan.id} plan={plan} expenses={expenses} stays={stays} editable={readTripLifecycle(plan.id).stage!=='finished'}/></details>}
  </section>
  </div></div>
 </section>;
}
