import {useState} from 'react';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {updateItinerary} from '../../utils/pipItinerary.mjs';
import {budgetModeLabels,budgetModes,budgetCategories,defaultWeights,buildBudgetAllocation,validateBudgetAllocation,type BudgetMode,type BudgetAllocation} from '../../utils/budgetAllocation';
import {money,localDay} from '../../utils/tripPlan.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import type {StayDraft} from '../../utils/stayDraft';
import BudgetCurrencyProjection from './BudgetCurrencyProjection';

const modeAdvice:Record<BudgetMode,string>={
 'money-saver':'Consider confirmed free sights, economical meals and available public transport. Keep essential stays, meals, rest and a reserve.',
 balanced:'Balance experiences, convenient journeys, meals and a reserve.',
 comfort:'Allow more for convenient transportation and accommodation; avoid unnecessary walking.',
 custom:'Set your own category percentages, including any reserve you need.',
};
export default function StructuredTripBudget({plan,expenses,stays=[],editable=true}:{plan:SavedItinerary;expenses:readonly Expense[];stays?:readonly StayDraft[]|null;editable?:boolean}){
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
  <BudgetCurrencyProjection amount={plan.budget} currency={plan.currency} destination={plan.destination}/>
  {plan.budget<=0?<p className="ww-small">Set a budget amount to allocate spending targets.</p>:<>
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
   </>:<p>{budgetModeLabels[current.mode]}</p>}
   <p><strong>{cash(calculation.total)}</strong> group target · <strong>{cash(Math.abs(calculation.balance))}</strong> {calculation.balance<0?'over budget':'remaining against recorded same-currency payments'}</p>
   {stays===null&&<p className="ww-small">Saved accommodation could not be read in this account scope; lodging costs are unknown. Suggested targets are not a full forecast.</p>}
   {calculation.foreignEstimateCount>0&&<p className="ww-small">Imported activity estimates in another currency are excluded from these targets and known estimates. Review or replace those estimates in the plan currency.</p>}
   {calculation.foreignCount>0&&<p className="ww-small">Other-currency payments are excluded from this actual balance. Review their reference conversions separately; original payments are unchanged.</p>}
   <div><ul className="ww-reading-note" aria-label="Category spending targets">{calculation.categories.map(row=><li key={row.category}> <strong>{row.category}</strong>{row.necessary?' · essential / reserve':''}<br/><span>{cash(row.target)} target · {row.actual?cash(row.actual)+' paid':'No recorded payment'}</span><meter className="ww-fieldnotes-budget-meter" min={0} max={calculation.total} value={row.target} aria-label={row.category+' share of planned budget'}/><small>{row.known?cash(row.known)+' known estimate':row.unknown?'Price unavailable':'No priced items'}{row.unknown&&row.known?' · '+row.unknown+' unpriced':''}</small></li>)}</ul></div>
   <details><summary>Daily spending targets</summary><ul aria-label="Daily budget allocation">{calculation.days.map((row,i)=><li key={row.date}>Day {i+1} · {row.date}: {cash(row.allocation)} target · {cash(row.actual)} recorded{row.actual>row.allocation?' · over daily target':''}{row.known?' · '+cash(row.known)+' activity estimates':''}{row.unknown?' · '+row.unknown+' unpriced':''}</li>)}</ul>
   <p className="ww-small">Targets reflect party size, priced activities, scheduled nights, activity mix and arrival/departure transport allowances. They are guidance, not booked prices.</p></details>
  </>}
 </section>;
}
