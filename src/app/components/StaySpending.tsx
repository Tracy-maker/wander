import {useState} from 'react';
import type {StayDraft} from '../../utils/stayDraft';
import {duplicateStayPayment,eligibleStayPayments,linkStayPayment,summarizeStayFinance,unlinkStayPayment,validAccommodationExpense} from '../../utils/stayFinance';
import {localDay,money,type Expense} from '../../utils/tripPlan.mjs';
import {inspectSavedItineraries} from '../../utils/pipItinerary.mjs';
import {ExpenseEditor} from './SpendingCalendar';
import {useTrip} from './TripContext';

export type SaveStayFinance=(rows:StayDraft[],revision:string|null)=>boolean;
const moneyLabel=(total:number,currency:string)=>money(total,currency)+' '+currency;
const paymentLabel=(expense:Expense)=>`${expense.name} · ${expense.day} · ${moneyLabel(expense.amount,expense.currency)}`;

/** Lodging payment links are references only. Ledger transactions remain independently editable.
 * The user must enter and confirm an actual payment; the booking estimate never creates it. */
export default function StaySpending({stays,expenses,tripId,currency,revision,onSave,canWriteScope}:{stays:readonly StayDraft[];expenses:readonly Expense[]|null;tripId:string;currency:string;revision:string|null;onSave?:SaveStayFinance;canWriteScope?:()=>boolean}){
 const {persistTrip}=useTrip();
 const [selection,setSelection]=useState<{stayId:string;expenseId:string}|null>(null);
 const [creating,setCreating]=useState<{stayId:string;revision:string|null;expense:Expense}|null>(null);
 const [feedback,setFeedback]=useState('');
 const finance=summarizeStayFinance(stays,expenses,tripId);
 const eligible=expenses===null?[]:eligibleStayPayments(stays,expenses,tripId);
 const exists=()=>{const stored=inspectSavedItineraries();return !stored.unreadable&&stored.plans.some(row=>row.id===tripId);};
 const canWrite=Boolean(onSave&&expenses!==null);
 const mutationAllowed=()=>canWrite&&(!canWriteScope||canWriteScope());
 function attach(stayId:string,payment:Expense,baseRevision:string|null){
  const rows=linkStayPayment(stays,stayId,payment,tripId);
  if(!rows||!onSave?.(rows,baseRevision)){setFeedback('The payment is unchanged. Review the latest stay and attach the existing payment again.');return false;}
  setSelection(null);setFeedback('Payment linked. It is counted only once in trip spending.');return true;
 }
 function attachExisting(stayId:string,id:string){
  if(!mutationAllowed()||!exists())return;
  let payment:Expense|undefined;
  const ok=persistTrip(current=>{payment=current.expenses.find(item=>item.id===id&&validAccommodationExpense(item,tripId));return current;});
  if(!ok||!payment){setFeedback('That payment is no longer available for this trip.');return;}
  attach(stayId,payment,revision);
 }
 function recordPayment(next:Expense){
  if(!mutationAllowed()||!creating||!exists()||next.id!==creating.expense.id||!validAccommodationExpense(next,tripId)||revision!==creating.revision){setFeedback('Review the current trip and stay before recording the payment.');return false;}
  let recorded=false,duplicate:Expense|undefined;
  const saved=persistTrip(current=>{
   duplicate=duplicateStayPayment(current.expenses,next);
   if(duplicate||current.expenses.length>=500)return current;
   recorded=true;return {...current,expenses:[...current.expenses,next]};
  });
  if(!saved)return false;
  if(duplicate){
   const linkedStay=stays.find(stay=>(stay.paymentIds??[]).includes(duplicate!.id));
   setCreating(null);
   if(linkedStay){setSelection(null);setFeedback(linkedStay.id===creating.stayId?'A matching actual payment already exists and is linked to this stay. No second payment was recorded.':'A matching actual payment already exists on another stay. No second payment was recorded.');}
   else {setSelection({stayId:creating.stayId,expenseId:duplicate.id});setFeedback('A matching actual payment already exists. Link it instead; no second payment was recorded.');}
   return true;
  }
  if(!recorded){setFeedback('Payment limit reached. No payment was added.');return false;}
  // Saving a confirmed actual payment is intentionally first. On a stay revision conflict the
  // valid ledger record remains and can be selected from the existing payments below.
  const linked=attach(creating.stayId,next,creating.revision);
  setCreating(null);
  if(!linked){setSelection({stayId:creating.stayId,expenseId:next.id});setFeedback('Payment recorded once. Linking could not be saved; select that existing payment below to finish.');}
  return true;
 }
 if(!finance.rows.length)return null;
 return <details className="ww-workspace-breakdown ww-stay-spending"><summary>Estimated accommodation costs &amp; payments</summary>
  {finance.estimated.length?<ul aria-label="Estimated accommodation costs">{finance.estimated.map(row=><li key={row.currency}>{moneyLabel(row.total,row.currency)}</li>)}</ul>:<p>No complete accommodation estimates recorded.</p>}
  {finance.unknownEstimate>0&&<p className="ww-small">{finance.unknownEstimate} {finance.unknownEstimate===1?'stay has':'stays have'} no complete estimate.</p>}
  <p className="ww-small">Estimates are not actual spending. Linked payments are already included in the trip ledger and are not charged again. The unlinked estimate is only a planning amount, not a confirmed outstanding bill.</p>
  {finance.rows.map(row=><details key={row.id} className="ww-stay-spending-record"><summary>{row.name}{row.nights===null?'':` · ${row.nights} ${row.nights===1?'night':'nights'}`}</summary>
   <p>Estimated cost: {row.estimate?moneyLabel(row.estimate.total,row.estimate.currency):'Not set'}</p>
   <p>Linked actual payments: {expenses===null?'Unavailable':row.paid.length?row.paid.map(value=>moneyLabel(value.total,value.currency)).join(' + '):'None recorded'}</p>
   <p>Estimated amount not yet covered by linked payments: {row.estimatedPending?moneyLabel(row.estimatedPending.total,row.estimatedPending.currency):'Unknown'}.</p>
   {row.estimate&&row.estimatedPending?.total===0&&row.payments.length>0&&<p className="ww-small">Linked amount meets or exceeds the estimate; this does not verify an invoice or booking balance.</p>}
   {row.missingPaymentIds.length>0&&<p className="ww-small">Some linked payments are missing or no longer valid. Review the ledger.</p>}
   {!!row.payments.length&&<ul aria-label={'Linked payments for '+row.name}>{row.payments.map(payment=><li key={payment.id}>{paymentLabel(payment)} {canWrite&&<button className="ww-secondary" type="button" disabled={Boolean(creating)} onClick={()=>{
    if(onSave?.(unlinkStayPayment(stays,row.id,payment.id),revision))setFeedback('Payment unlinked. The actual expense remains in the ledger.');else setFeedback('Link could not be changed. Review the latest stay.');
   }}>Unlink payment</button>}</li>)}</ul>}
   {!!row.missingPaymentIds.length&&canWrite&&<button className="ww-secondary" type="button" disabled={Boolean(creating)} onClick={()=>{
    const missing=new Set(row.missingPaymentIds);const next=stays.map(stay=>stay.id===row.id?{...stay,paymentIds:(stay.paymentIds??[]).filter(id=>!missing.has(id))}:stay);
    setFeedback(onSave?.(next,revision)?'Unavailable links cleared. No actual expense was deleted.':'Link could not be changed. Review the latest stay.');
   }}>Clear unavailable links</button>}
   {canWrite&&<>
    {eligible.length>0&&<div className="ww-workspace-stay-link"><label>Link an existing Accommodation payment <select aria-label={'Existing Accommodation payment for '+row.name} disabled={Boolean(creating)} value={selection?.stayId===row.id?selection.expenseId:''} onChange={event=>setSelection({stayId:row.id,expenseId:event.target.value})}><option value="">Select a payment</option>{eligible.map(payment=><option key={payment.id} value={payment.id}>{paymentLabel(payment)}</option>)}</select></label>
     <button type="button" className="ww-secondary" disabled={Boolean(creating)||selection?.stayId!==row.id||!eligible.some(payment=>payment.id===selection.expenseId)} onClick={()=>selection&&attachExisting(row.id,selection.expenseId)}>Link payment</button></div>}
    {!creating&&<button className="ww-secondary" type="button" onClick={()=>{
     setFeedback('');setCreating({stayId:row.id,revision,expense:{id:globalThis.crypto?.randomUUID?.()||Date.now()+':'+Math.random(),name:row.name,day:localDay(),amount:0,currency:row.estimate?.currency??currency,category:'Accommodation',itineraryId:tripId}});
    }}>Record an actual payment</button>}
    {creating?.stayId===row.id&&<div className="ww-workspace-expense-form"><p className="ww-small">Enter the money already paid. Saving records an actual expense in its original currency; no payment is sent.</p>
     <ExpenseEditor key={creating.expense.id} creating fixedTrip fixedCategory expense={creating.expense} defaultCurrency={currency} itineraries={[]} onSave={recordPayment} onCancel={()=>setCreating(null)}/></div>}
   </>}
  </details>)}
  {feedback&&<p role="status" className="ww-small">{feedback}</p>}
  {canWrite&&<p className="ww-small">For a payment not yet assigned to this trip, use Daily Spending to link the trip first. Removing a stay or a payment link never deletes the ledger entry.</p>}
 </details>;
}
