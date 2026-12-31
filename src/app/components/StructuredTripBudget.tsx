import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {useState} from 'react';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {updateItinerary} from '../../utils/pipItinerary.mjs';
import {budgetModeLabels,budgetModes,budgetCategories,defaultWeights,buildBudgetAllocation,validateBudgetAllocation,type BudgetMode,type BudgetAllocation} from '../../utils/budgetAllocation';
import {money,localDay} from '../../utils/tripPlan.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import type {StayDraft} from '../../utils/stayDraft';
import BudgetCurrencyProjection,{useBudgetCurrencyQuote,type BudgetCurrencyQuote} from './BudgetCurrencyProjection';
import BudgetDaySummary from './BudgetDaySummary';
import BudgetScopeEditor from './BudgetScopeEditor';

const modeAdvice:Record<BudgetMode,string>={
 'money-saver':'Consider confirmed free sights, economical meals and confirmed travel costs. Keep essential stays, meals, rest and a reserve.',
 balanced:'Balance experiences, convenient journeys, meals and a reserve.',
 comfort:'Allow more for convenient transportation and accommodation; avoid unnecessary walking.',
 custom:'Set your own category percentages, including any reserve you need.',
};
export default function StructuredTripBudget({plan,expenses,stays=[],editable=true,quote,showOverviewTotals=true}:{plan:SavedItinerary;expenses:readonly Expense[];stays?:readonly StayDraft[]|null;editable?:boolean;quote?:BudgetCurrencyQuote;showOverviewTotals?:boolean}){
 const localStorage=workspaceLocalStorage();
 const localQuote=useBudgetCurrencyQuote({amount:plan.budget,currency:plan.currency,destination:plan.destination,enabled:!quote}),budgetQuote=quote??localQuote;
 const current=validateBudgetAllocation(plan.budgetAllocation)??{mode:'balanced' as const};
 const [choice,setChoice]=useState<BudgetAllocation|null>(null),[status,setStatus]=useState('');
 const pending=choice??current;
 const [base,setBase]=useState('');
 const valid=validateBudgetAllocation(pending);
 const calculation=buildBudgetAllocation(plan,expenses,stays,valid??current,localDay(),plan.id);
 const cash=(n:number)=>money(n,plan.currency)+' '+plan.currency;
 function propose(mode:BudgetMode){setChoice({mode,...(mode==='custom'?{weights:current.weights??defaultWeights}:{})});setBase(JSON.stringify(plan.budgetAllocation??null));setStatus('');}
 return <section className="ww-trip-inline" aria-label="Structured trip budget">
  <h3>Budget plan</h3>
  <BudgetCurrencyProjection amount={plan.budget} currency={plan.currency} destination={plan.destination} quote={budgetQuote}/>
  {plan.budget<=0?<p className="ww-small">{plan.budgetIntent==='zero'?'Explicit zero budget: no monetary allowance. Unpriced activity, lodging and transport costs remain unknown.':'Set a budget amount to allocate spending targets.'}</p>:<>
   <p className="ww-small">Suggested spending targets, not local prices or payments. Actual and known estimated costs are separate. Grand totals are for the traveling party.</p>
   {editable?<><label>Budget mode <select value={pending.mode} onChange={event=>propose(event.target.value as BudgetMode)}>{budgetModes.map(mode=><option key={mode} value={mode}>{budgetModeLabels[mode]}</option>)}</select></label>
    <p className="ww-small">{modeAdvice[pending.mode]}</p>
    {pending.mode==='custom'&&<details open={choice?.mode==='custom'||undefined}><summary>Category priorities (%)</summary>
     {budgetCategories.map(category=><label key={category}>{category} <input type="number" min="0" max="100" step="1" aria-label={category+' budget percentage'} value={pending.weights?.[category]??0} onChange={event=>{if(!choice)setBase(JSON.stringify(plan.budgetAllocation??null));setChoice({mode:'custom',weights:{...(pending.weights??defaultWeights),[category]:Number(event.target.value)}});setStatus('');}}/></label>)}
     {!valid&&<p role="alert">Category percentages must total 100%.</p>}
    </details>}
    {choice&&<div className="ww-trip-actions"><p className="ww-small">Review the proposed targets below. Saving these priorities will not change any activities, reservations or payments.</p><button type="button" disabled={!valid} onClick={()=>{
     try{updateItinerary(localStorage,plan.id,latest=>{if(JSON.stringify(latest.budgetAllocation??null)!==base||latest.currency!==plan.currency||latest.budget!==plan.budget)throw Error();return {budgetAllocation:valid};});setChoice(null);setStatus('Budget priorities saved. Activities and payments unchanged.');}
     catch{setStatus('Budget changed or could not be saved. Reload the latest plan before retrying.');}
    }}>Save budget priorities</button><button type="button" className="ww-secondary" onClick={()=>{setChoice(null);setStatus('');}}>Keep current priorities</button></div>}
    {status&&<p role="status">{status}</p>}
    <details><summary>Budget scope and reserve</summary>
     <BudgetScopeEditor key={plan.id+':'+plan.currency+':'+(plan.travelerCount??1)} scope={plan.budgetScope} currency={plan.currency} party={plan.travelerCount??1} onSave={(budgetScope,previous)=>{
      try{updateItinerary(localStorage,plan.id,latest=>{if(JSON.stringify(latest.budgetScope??null)!==previous||latest.currency!==plan.currency||latest.budget!==plan.budget||(latest.travelerCount??1)!==(plan.travelerCount??1))throw Error('Budget changed');return {budgetScope};});return true;}catch{return false;}
     }}/>
    </details>
   </>:<p>{budgetModeLabels[current.mode]}</p>}
   {showOverviewTotals&&<p><strong>{cash(calculation.total)}</strong> group target · <strong>{cash(Math.abs(calculation.balance))}</strong> {calculation.balance<0?'over budget':'remaining against recorded same-currency payments'}</p>}
   {calculation.scope&&<p className="ww-small">Planning scope: accommodation {calculation.scope.accommodation??'not confirmed'} · airfare {calculation.scope.airfare??'not confirmed'}{calculation.scope.adults!==undefined?' · '+calculation.scope.adults+' adults, '+calculation.scope.children+' children':''}. All recorded payments stay in the actual ledger; the scoped balance below is planning guidance only.</p>}
   {calculation.scopeSpent!==calculation.spent&&<p className="ww-small">Scoped budget {calculation.scopeBalance<0?'over by':'remaining'}: {cash(Math.abs(calculation.scopeBalance))} after same-currency payments explicitly included in this budget. All actual payments are still recorded above.</p>}
   {calculation.scope?.mustDo?.length? <p className="ww-small">Requested must-do activities: {calculation.scope.mustDo.join('; ')}. Review exact stop matches before applying any suggestion.</p>:null}
   {calculation.categories[0].target<calculation.commitment&&<p role="status">The accommodation target is below known commitments by {cash(calculation.commitment-calculation.categories[0].target)}. No actual expense was reduced; review category priorities.</p>}
   {calculation.scopeWarning&&<p className="ww-small" role="status">An already-paid cost was stated. Confirm whether it is included in your total; it is not automatically treated as outside the budget or charged again.</p>}
   {calculation.fixedShortfall>0&&<p role="status">Known accommodation commitments and explicit reserve exceed your budget by {cash(calculation.fixedShortfall)}. No reduction has been assumed. Review your budget or costs before proceeding.</p>}
   {calculation.knownReserveShortfall>0&&calculation.fixedShortfall===0&&<p role="status">Known estimates plus reserve exceed the budget by {cash(calculation.knownReserveShortfall)}. Review optional unpaid costs or budget; unknown prices remain unverified.</p>}
   {calculation.pendingAccommodation!==null&&calculation.pendingAccommodation>0&&<p className="ww-small">Estimated lodging not covered by linked payments: {cash(calculation.pendingAccommodation)}. This is a planning amount, not a new payment.</p>}
   {calculation.known>0&&<p className="ww-small">Known planned estimates: {cash(calculation.known)} · {calculation.knownBalance<0?'Known estimates over budget by':'Budget less known estimates'} {cash(Math.abs(calculation.knownBalance))}. This excludes unknown prices and is separate from actual spending.</p>}
   <p className="ww-small">Reserve target: {cash(calculation.reserve)}{calculation.remainingDailyTarget!==null?' · Remaining daily spending guidance (after in-scope recorded same-currency payments, reserve and comparable unpaid lodging): '+cash(calculation.remainingDailyTarget):''}. This does not deduct unpaid non-lodging costs. Review them before spending.</p>
   {calculation.remainingDailyTargetReason&&<p className="ww-small" role="status">Remaining daily spending guidance is paused. {calculation.remainingDailyTargetReason==='mixed-payments'?'Some in-scope payments use another currency. Review their reference conversions first.':calculation.remainingDailyTargetReason==='unlinked-payment'?'Link your recorded accommodation payments to their stays, so they are not counted twice.':calculation.remainingDailyTargetReason==='lodging-unavailable'?'Saved stays are unavailable. Check your accommodation records when they are accessible.':calculation.remainingDailyTargetReason==='legacy-lodging'?'Review your accommodation dates, estimates and payments in saved stays first.':'Review missing lodging prices, linked payments or different currencies before estimating what remains.'} Your budget and actual payments are unchanged.</p>}
   {calculation.unassignedStayKnown>0&&<p className="ww-small">{cash(calculation.unassignedStayKnown)} accommodation estimate is outside or has no confirmed nights in this plan. Included in the total but not assigned to a day.</p>}
   {calculation.unassignedStayUnknown>0&&<p className="ww-small">{calculation.unassignedStayUnknown} lodging estimate(s) cannot be allocated to dates or compared in {plan.currency}.</p>}
   {stays===null&&<p className="ww-small">Saved accommodation could not be read in this account scope; lodging costs are unknown. Suggested targets are not a full forecast.</p>}
   {calculation.foreignEstimateCount>0&&<p className="ww-small">Imported activity estimates in another currency are excluded from these targets and known estimates. Review or replace those estimates in the plan currency.</p>}
   {calculation.foreignCount>0&&<p className="ww-small">Other-currency payments are excluded from this actual balance. Review their reference conversions separately; original payments are unchanged.</p>}
   <div className="ww-budget-target-grid">
   <details><summary>Daily spending targets</summary><ul aria-label="Daily budget allocation">{calculation.days.map((row,i)=><li key={row.date}>Day {i+1} · {row.date}{row.actual>row.allocation?' · recorded payments above daily allocation':''}<BudgetDaySummary row={row} currency={plan.currency} quote={budgetQuote} actual/></li>)}</ul>
   <p className="ww-small">Targets reflect party size, priced activities, scheduled nights, activity mix and arrival/departure transport allowances. They are guidance, not booked prices.</p></details>
   <div><ul className="ww-reading-note" aria-label="Category spending targets">{calculation.categories.map(row=><li key={row.category}> <strong>{row.category}</strong>{row.necessary?' · essential / reserve':''}<br/><span>{cash(row.target)} target · {row.actual?cash(row.actual)+' paid':'No recorded payment'}</span><meter className="ww-fieldnotes-budget-meter" min={0} max={calculation.total} value={row.target} aria-label={row.category+' share of planned budget'}/><small>{row.known?cash(row.known)+' known estimate':(row.unknown+row.unverifiedZero)?'Price unavailable':'No priced items'}{(row.unknown+row.unverifiedZero)&&row.known?' · '+(row.unknown+row.unverifiedZero)+' unpriced':''}</small></li>)}</ul></div>
   </div>
  </>}
 </section>;
}
