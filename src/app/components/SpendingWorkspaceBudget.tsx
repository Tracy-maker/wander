import {useState} from 'react';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {updateItinerary} from '../../utils/pipItinerary.mjs';
import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import type {StayDraft} from '../../utils/stayDraft';
import {BudgetForm} from './ItineraryControls';
import StructuredTripBudget from './StructuredTripBudget';

/** The existing, conflict-checked budget editor belongs with trip spending. */
export function SpendingWorkspaceBudgetEditor({plan}:{plan:SavedItinerary}){
 const localStorage=workspaceLocalStorage();if(readTripLifecycle(plan.id).stage==='finished')return null;
 return <details className="ww-workspace-breakdown"><summary>{plan.budget>0||plan.budgetIntent==='zero'?'Edit planned budget':'Set planned budget'}</summary>
   <div className="ww-trip-panel ww-spending-budget-form"><BudgetForm key={plan.id+':'+plan.currency} budget={plan.budget} currency={plan.currency} budgetIntent={plan.budgetIntent} onSave={(budget,reviewed,intent)=>{
    updateItinerary(localStorage,plan.id,latest=>{if(latest.currency!==plan.currency||latest.budget!==reviewed.budget||latest.budgetIntent!==reviewed.budgetIntent)throw Error('Trip budget changed.');return {budget,budgetIntent:intent};});
   }}/></div>
  </details>;
}
export function SpendingWorkspaceBudgetGuidance({plan,expenses,stays}:{plan:SavedItinerary;expenses:readonly Expense[];stays:readonly StayDraft[]|null}){
 const [guidanceOpened,setGuidanceOpened]=useState(false),editable=readTripLifecycle(plan.id).stage!=='finished';
 return <details className="ww-workspace-breakdown ww-spending-budget-guidance" onToggle={e=>{if(e.currentTarget.open)setGuidanceOpened(true)}}><summary>Budget guidance and targets</summary>{guidanceOpened&&<div className="ww-trip-panel"><StructuredTripBudget key={plan.id} plan={plan} expenses={expenses} stays={stays} editable={editable} showOverviewTotals={false}/></div>}</details>;
}
