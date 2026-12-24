import type {Expense,TripState} from './tripPlan.mjs';

/** Compare every persisted field against the record the traveler actually reviewed.
 * A different tab or account restore may have changed the same ID in the meantime. */
export function sameExpense(a:Expense,b:Expense){
 return a.id===b.id&&a.name===b.name&&a.amount===b.amount&&a.day===b.day&&
  a.category===b.category&&a.currency===b.currency&&a.itineraryId===b.itineraryId&&a.status===b.status&&a.plannedAmount===b.plannedAmount;
}
export function reviseExpense(current:TripState,reviewed:Expense,next:Expense|null):TripState|null{
 if(next&&next.id!==reviewed.id)return null;
 const matches=current.expenses.filter(row=>row.id===reviewed.id);
 if(matches.length!==1||!sameExpense(matches[0],reviewed))return null;
 return {...current,expenses:next?current.expenses.map(row=>row.id===reviewed.id?next:row):current.expenses.filter(row=>row.id!==reviewed.id)};
}
