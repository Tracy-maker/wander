import {useEffect,useMemo,useLayoutEffect,useState} from 'react';
import type { FormEvent } from 'react';
import {ActionButton} from '../design/ActionButton';
import ScrollablePanel from './ScrollablePanel';
import './spending-refinement.css';
import type { Expense, ExpenseCategory, TripState } from '../../utils/tripPlan.mjs';
import {localDay,monthCells,shiftMonth,shiftDay,spendingByDay,spendingForMonth,money,dailyCategories,CATEGORY_ICONS,CATEGORIES,CURRENCIES,amountText,minorUnits,amountError,validDay,actualExpenseDateError,isPlannedExpense,expenseAmount,markExpensePaid} from '../../utils/tripPlan.mjs';
const expenseStyles = `
.ww-expense-line{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;padding-right:6px}
.ww-spending-calendar .ww-expense-entry button.ww-expense-show-edit{min-height:44px;min-width:44px}
.ww-expense-entry {box-sizing:border-box;min-width:0;width:100%;grid-column:1/-1;border:1px solid #e2e5e9;border-radius:8px;padding:0;margin:5px 0;background:#fff;color:#263343;overflow:hidden;text-align:left;box-shadow:none}
.ww-spending-calendar .ww-expense-entry button.ww-expense-row {display:grid;grid-template-columns:32px minmax(0,1fr) auto 12px;align-items:center;gap:8px;width:100%;min-height:54px;padding:8px 10px;margin:0;border:0;border-radius:0;background:transparent;color:inherit;box-shadow:none;text-align:left;font:inherit}
.ww-expense-icon {display:grid;place-items:center;width:30px;height:30px;background:#f1f3f5;border-radius:6px;font-size:15px}
.ww-expense-description {min-width:0;overflow-wrap:anywhere}
.ww-expense-entry .ww-expense-name {display:block;font-size:14px;line-height:1.35;font-weight:600;color:inherit}
.ww-expense-entry .ww-expense-meta {display:block;font-size:12px;line-height:1.4;color:#657184;font-weight:400}
.ww-expense-entry .ww-expense-amount {font-size:14px;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums;color:inherit}
.ww-expense-chevron {font-size:12px;color:#657184;text-align:center}
.ww-expense-actions {display:flex;align-items:center;justify-content:flex-end;gap:6px;padding:4px 10px 8px;border-top:1px solid #edf0f2;flex-wrap:wrap}
.ww-spending-calendar .ww-expense-entry button.ww-expense-action {width:auto;min-width:0;min-height:36px;padding:6px 11px;margin:0;border:1px solid transparent;border-radius:5px;box-shadow:none;background:transparent;color:#42536a;font-family:inherit;font-size:13px;font-weight:500;line-height:1.4;text-transform:none;letter-spacing:normal}
.ww-spending-calendar .ww-expense-entry button.ww-expense-action:hover {background:#f1f3f5}
.ww-spending-calendar .ww-expense-entry button.ww-expense-delete {color:#a33a3a}
.ww-spending-calendar .ww-expense-entry button.ww-expense-delete:hover {background:#fff1f1}
.ww-expense-entry button:focus-visible {outline:2px solid #456d88;outline-offset:-2px}
.ww-expense-entry .ww-expense-editor {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px;margin:0}
.ww-expense-editor-title,.ww-expense-editor .ww-expense-field-wide,.ww-expense-editor-footer {grid-column:1/-1}
.ww-expense-editor-title {font-size:14px;font-weight:600;margin:0 0 2px}
.ww-expense-entry .ww-expense-editor label {display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:500;color:#526174;min-width:0}
.ww-expense-entry .ww-expense-editor input,.ww-expense-entry .ww-expense-editor select {box-sizing:border-box;width:100%;min-width:0;min-height:38px;padding:7px 8px;border:1px solid #d8dde3;border-radius:5px;font:inherit;font-size:14px;color:#263343;background:#fff;box-shadow:none}
.ww-expense-entry .ww-expense-editor [aria-invalid=true] {border-color:#a33a3a}
.ww-expense-entry .ww-expense-editor small[role=alert] {font-size:12px;color:#a33a3a}
.ww-expense-editor-footer {display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding-top:4px}
.ww-spending-calendar .ww-expense-entry button.ww-expense-save {background:#314b60;color:#fff;border-color:#314b60}
.ww-spending-calendar .ww-expense-entry button.ww-expense-save:hover {background:#243b4e}
.ww-spending-calendar .ww-calendar-selected-day{margin:.85rem 0}
.ww-calendar-selected-heading{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px .65rem;margin:0 0 .55rem;padding-inline:.1rem}
.ww-calendar-selected-heading time{font-size:1.05rem;font-weight:750;color:var(--ww-dark)}
.ww-calendar-day-panels{display:grid;grid-template-columns:minmax(0,1fr);align-items:start;gap:.7rem}
.ww-spending-calendar .ww-calendar-day-panels .ww-calendar-detail{min-width:0;gap:.45rem .7rem;padding:.75rem .85rem;background:#fff;border:1px solid var(--ww-line);border-radius:12px}
.ww-calendar-detail h3{margin:0;font-size:.98rem;color:var(--ww-dark)}
.ww-calendar-detail .ww-calendar-no-expenses{flex-basis:100%;margin:0}
.ww-spending-calendar .ww-calendar-selection-help{margin:.5rem 0 0;padding-inline:.15rem}
.ww-spending-calendar .ww-calendar-correction{color:inherit;font-weight:700;font-size:.8em}
@media(max-width:480px){.ww-expense-entry .ww-expense-editor{grid-template-columns:1fr}.ww-expense-entry .ww-expense-editor input,.ww-expense-entry .ww-expense-editor select{font-size:16px}.ww-spending-calendar .ww-expense-entry button.ww-expense-action{min-height:44px}.ww-spending-calendar .ww-expense-entry button.ww-expense-row{gap:6px;padding:8px}.ww-expense-entry .ww-expense-amount{font-size:13px}}
`;
export type ExpenseFormDraft={name:string;category:ExpenseCategory;currency:string;amount:string;day:string};
export function ExpenseEditor({expense,defaultCurrency,itineraries,onSave,onCancel,creating=false,fixedTrip=false,fixedCategory=false,draft}: {draft?:{current:ExpenseFormDraft|null};creating?:boolean;fixedTrip?:boolean;fixedCategory?:boolean;expense: Expense; defaultCurrency: string; itineraries: {id:string;name:string}[]; onSave: (expense: Expense) => boolean; onCancel: () => void}){
 const [name,setName]=useState(draft?.current?.name??expense.name),[category,setCategory]=useState(draft?.current?.category??expense.category),[currency,setCurrency]=useState(draft?.current?.currency??(expense.currency||defaultCurrency)),[amount,setAmount]=useState(()=>draft?.current?.amount??(creating?'':amountText(expenseAmount(expense),expense.currency||defaultCurrency))),[day,setDay]=useState(draft?.current?.day??expense.day),[itineraryId,setItineraryId]=useState(expense.itineraryId||''),[attempt,setAttempt]=useState(false),[writeFailed,setWriteFailed]=useState(false),[amountInputError,setAmountInputError]=useState('');
 useLayoutEffect(()=>{if(draft)draft.current={name,category,currency,amount,day};},[draft,name,category,currency,amount,day]);
 const title=creating?'Add expense':'Edit expense';
 const error=amountInputError||amountError(amount,currency),nameError=!name.trim()||name.trim().length>200?'Enter an expense name (1–200 characters).':'',dateError=isPlannedExpense(expense)?(!validDay(day)?'Choose a valid date.':''):actualExpenseDateError(day);
 function save(e: FormEvent<HTMLFormElement>){e.preventDefault();setAttempt(true);setWriteFailed(false);if(error||nameError||dateError)return;if(!onSave({...expense,name:name.trim(),category,currency,day,amount:isPlannedExpense(expense)?0:minorUnits(amount,currency)!,...(isPlannedExpense(expense)?{plannedAmount:minorUnits(amount,currency)!}:{}),itineraryId:itineraryId||undefined}))setWriteFailed(true);}
 return <form noValidate className="ww-expense-editor" onSubmit={save} onChange={()=>{if(writeFailed)setWriteFailed(false);}} aria-label={title}><div className="ww-expense-editor-title">{title}</div><label className="ww-expense-field-wide">Expense name <input aria-label="Expense name" value={name} maxLength={200} onChange={e=>setName(e.target.value)} aria-invalid={attempt&&!!nameError}/>{attempt&&nameError&&<small role="alert">{nameError}</small>}</label><label>Category <select aria-label="Category" disabled={fixedCategory} value={category} onChange={e=>setCategory(e.target.value as ExpenseCategory)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label><label>Currency <select aria-label="Currency" value={currency} onChange={e=>{setCurrency(e.target.value);setAmountInputError('');}}>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></label><label>Amount <input aria-label="Amount" inputMode="decimal" value={amount} onChange={e=>{const v=e.target.value;if(!/^\d{0,10}(?:\.\d{0,4})?$/.test(v)){setAmountInputError("Enter a valid number. Letters and symbols are not allowed.");return;}setAmountInputError("");setAmount(v);}} aria-invalid={!!amountInputError||(attempt&&!!error)} aria-describedby={error&&(attempt||amountInputError)?"edit-expense-amount-error":undefined}/>{error&&(attempt||amountInputError)&&<small id="edit-expense-amount-error" role="alert">{error}</small>}</label><label>Expense date <input aria-label="Expense date" type="date" max={isPlannedExpense(expense)?undefined:localDay()} value={day} onChange={e=>setDay(e.target.value)} aria-invalid={attempt&&!!dateError}/>{dateError&&<small role="alert">{dateError}</small>}</label>{!fixedTrip&&(itineraries.length>0||itineraryId)&&<label className="ww-expense-field-wide">Linked itinerary <select aria-label="Linked itinerary" value={itineraryId} onChange={event=>setItineraryId(event.target.value)}><option value="">Not linked to a trip</option>{itineraryId&&!itineraries.some(plan=>plan.id===itineraryId)&&<option value={itineraryId}>Trip not on this device</option>}{itineraries.map(plan=><option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>}
{writeFailed&&<small className="ww-expense-field-wide" role="alert">Changes could not be saved. Your edits are still here.</small>}
<div className="ww-expense-editor-footer">{fixedTrip?<><ActionButton variant="text" onClick={onCancel}>Cancel</ActionButton><ActionButton variant="primary" type="submit" disabled={Boolean(dateError)}>{creating?'Add expense':'Save changes'}</ActionButton></>:<><button type="button" className="ww-expense-action" onClick={onCancel}>Cancel</button><button className="ww-expense-action ww-expense-save" disabled={Boolean(dateError)}>{creating?'Add expense':'Save changes'}</button></>}</div></form>;
}
const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
function Amounts({values}: {values?: Record<string, number>}){const rows=Object.entries(values||{});return rows.length?<>{rows.map(([currency,amount])=><span key={currency} className="ww-calendar-amount">{money(amount,currency)} <small>{currency}</small></span>)}</>:<span className="ww-calendar-none">—</span>;}
function monthTitle(month:string){return new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));}
export function SpendingSummary({daily,trip,month,today,limitStatus}: {daily:ReturnType<typeof spendingByDay>;trip:TripState;month:string;today:string;limitStatus?:{currency:string;remaining:number;planned:number;spent:number}}){
 const monthly=useMemo(()=>spendingForMonth(trip,month,today),[trip,month,today]);
 const hasBudget=Boolean(limitStatus&&limitStatus.planned>0),overLimit=Boolean(hasBudget&&limitStatus&&limitStatus.remaining<0);
 return <section className="ww-calendar-summary ww-daily-summary" aria-label="Spending totals">
  <div className="ww-money-primary"><small>Spending limit {limitStatus?.currency? '· '+limitStatus.currency:''}</small>{hasBudget&&limitStatus?<Amounts values={{[limitStatus.currency]:limitStatus.planned}}/>:<span className="ww-calendar-none">Not set</span>}</div>
  <div className="ww-money-primary"><small>Recorded spending · all dates</small>{limitStatus?<Amounts values={{[limitStatus.currency]:limitStatus.spent}}/>:<span className="ww-calendar-none">Choose currency</span>}</div>
  <div className="ww-money-primary" data-over-limit={overLimit}><small>{overLimit?'Over spending limit':'Remaining Budget'}</small>
   {hasBudget&&limitStatus?<Amounts values={{[limitStatus.currency]:Math.abs(limitStatus.remaining)}}/>:<span className="ww-calendar-none">Not set</span>}
  </div>
  <div className="ww-money-periods">
   <div><small>Today</small><Amounts values={daily[today]}/></div>
   <div><small>Yesterday</small><Amounts values={daily[shiftDay(today,-1)]}/></div>
   <div><small>This Month · {monthTitle(month)}</small><div role="group" aria-label="Recorded totals in original currencies"><Amounts values={monthly}/></div></div>
  </div>
 </section>;
}
export default function SpendingCalendar({trip,daily,today,month,onMonthChange,selectedDay,itineraries=[],onSelectDay,onUpdateExpense,onDeleteExpense}: {trip: TripState;daily:ReturnType<typeof spendingByDay>;today:string;month:string;onMonthChange:(month:string)=>void;selectedDay: string; itineraries?: {id:string;name:string}[]; onSelectDay: (day: string) => void; onUpdateExpense: (expense: Expense,reviewed:Expense) => boolean; onDeleteExpense: (reviewed:Expense) => boolean;}){
 const [editing,setEditing]=useState<Expense | null>(null),[expanded,setExpanded]=useState<string | null>(null);
 const [feedback,setFeedback]=useState('');
 const selected=validDay(selectedDay)?selectedDay:today;
 useEffect(()=>{onMonthChange(selected.slice(0,7));setEditing(null);setExpanded(null);setFeedback('');},[selected,onMonthChange]);
 const categories=useMemo(()=>dailyCategories(trip,today),[trip,today]),cells=monthCells(month),currency=trip.currency;
 const selectedExpenses=trip.expenses.filter(e=>e.day===selected);
 // Keep the open editor mounted if a restore or other tab moves/removes its record.
 const missingEdit=editing&&!selectedExpenses.some(e=>e.id===editing.id);
 const displayedExpenses=missingEdit?[...selectedExpenses,editing]:selectedExpenses;
 const correctionDates=new Set(trip.expenses.filter(e=>!isPlannedExpense(e)&&e.day>today).map(e=>e.day));
 const plannedDates=new Set(trip.expenses.filter(isPlannedExpense).map(e=>e.day));
 const plannedTotals:Record<string,number>={};for(const e of selectedExpenses.filter(isPlannedExpense))plannedTotals[e.currency]=(plannedTotals[e.currency]||0)+expenseAmount(e);
 const title=monthTitle(month);
 const dayTitle=new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(selected+'T12:00:00Z'));

 function select(day: string){setExpanded(null);setEditing(null);setFeedback('');onSelectDay(day);}
 return <section className="ww-panel ww-spending-calendar" aria-label="Monthly spending calendar"><style>{expenseStyles}</style><div className="ww-calendar-heading"><div><h2>My spending calendar</h2></div><div className="ww-calendar-nav"><button type="button" className="ww-secondary" aria-label="Previous month" onClick={()=>onMonthChange(shiftMonth(month,-1))}>‹</button><strong>{title}</strong><button type="button" className="ww-secondary" aria-label="Next month" onClick={()=>onMonthChange(shiftMonth(month,1))}>›</button><button type="button" className="ww-secondary" onClick={()=>{onMonthChange(today.slice(0,7));select(today);}}>Today</button></div></div>
 {month!==today.slice(0,7)&&<div className="ww-calendar-viewed-month"><small>{monthTitle(month)} spending</small> <Amounts values={spendingForMonth(trip,month,today)}/></div>}
 <div className="ww-calendar-grid">{weekdays.map(d=><div className="ww-calendar-weekday" key={d}>{d}</div>)}{cells.map((d,i)=>d?<button type="button" key={d} className={'ww-calendar-day'+(d===today?' ww-calendar-today':'')+(d===selected?' ww-calendar-selected':'')+(daily[d]?' ww-calendar-recorded':'')} aria-label={'Spending on '+d} aria-description={correctionDates.has(d)?'Saved entries need a date correction.':plannedDates.has(d)?'Planned expenses.':undefined} aria-pressed={d===selected} aria-current={d===today?'date':undefined} onClick={()=>select(d)}><span className="ww-calendar-number">{Number(d.slice(-2))}</span>{correctionDates.has(d)&&<span className="ww-calendar-correction" aria-hidden="true">!</span>}{plannedDates.has(d)&&<span className="ww-small" aria-hidden="true">Plan</span>}{categories[d]&&<span className="ww-calendar-icons">{[...new Set((categories[d]||[]).map(r=>r.category))].map(category=><span key={category} title={category} aria-label={category}>{CATEGORY_ICONS[category]}</span>)}</span>}</button>:<div key={'blank'+i} className="ww-calendar-blank"/>)}</div>
 <div className="ww-calendar-selected-day">
  <header className="ww-calendar-selected-heading"><span className="ww-kicker">Selected day</span><time dateTime={selected}>{dayTitle}</time></header>
  <div className="ww-calendar-day-panels">
 <div className="ww-calendar-detail" aria-label="Selected day expenses">
  <div className="ww-ledger-head"><h3 className="ww-card-title">Expenses</h3><span className="ww-small">{selectedExpenses.length} {selectedExpenses.length===1?'record':'records'}</span></div>
  <div className="ww-ledger-totals" aria-label="Selected day totals"><Amounts values={daily[selected]}/></div>{Object.keys(plannedTotals).length>0&&<p className="ww-small" aria-label="Planned expenses total">Planned · <Amounts values={plannedTotals}/></p>}
  <details key={selected} className="ww-ledger-breakdown"><summary>By category</summary>{categories[selected]&&<div className="ww-calendar-category-detail">{categories[selected].map(r=><div key={r.category+r.currency}><span>{CATEGORY_ICONS[r.category]} {r.category}</span><b>{money(r.amount,r.currency)} {r.currency}</b></div>)}</div>}{!categories[selected]?.length&&<p className="ww-small">No recorded payments to group.</p>}</details>
  <ScrollablePanel label="Expense records" initialItems={3} compactOnMobile reserveHint className="ww-ledger-records" resetKey={selected}>
   {(!selectedExpenses.length||correctionDates.has(selected))&&<p className="ww-calendar-no-expenses">{correctionDates.has(selected)?'No actual expenses counted.':'No expenses recorded.'}</p>}
   {displayedExpenses.map(e=><article className="ww-expense-entry" data-scroll-item key={e.id}>{editing?.id===e.id?<>{missingEdit&&<p role="alert">This expense was moved or removed. Review the latest record before saving changes.</p>}<ExpenseEditor expense={editing} defaultCurrency={currency} itineraries={itineraries} onSave={next=>{if(!onUpdateExpense(next,editing)){setFeedback('This expense changed or could not be saved. Cancel and reopen the latest record to review it.');return false;}setFeedback('');setEditing(null);onSelectDay(next.day);return true;}} onCancel={()=>{setEditing(null);setFeedback('');}}/></>:<><div className="ww-expense-line"><button type="button" aria-expanded={expanded===e.id} onClick={()=>setExpanded(expanded===e.id?null:e.id)} className="ww-expense-row"><span aria-hidden="true" className="ww-expense-icon">{CATEGORY_ICONS[e.category]}</span><span className="ww-expense-description"><strong className="ww-expense-name">{e.name}</strong><small className="ww-expense-meta">{e.category} · {e.currency||currency}</small>{isPlannedExpense(e)&&<small className="ww-expense-meta">Planned · not paid</small>}{!isPlannedExpense(e)&&e.day>today&&<small className="ww-expense-meta">Future-dated · correct the date to keep it as actual spending</small>}<small className="ww-expense-meta">{e.itineraryId?(itineraries.find(plan=>plan.id===e.itineraryId)?.name||'Linked trip'):'Not linked to a trip'}</small></span><strong className="ww-expense-amount">{money(expenseAmount(e),e.currency||currency)}</strong><span className="ww-expense-chevron" aria-hidden="true">{expanded===e.id?'⌃':'⌄'}</span></button><button type="button" className="ww-expense-action ww-expense-show-edit" aria-label={'Edit expense '+e.name} onClick={()=>{setExpanded(null);setFeedback('');setEditing(e);}}>Edit</button></div>{expanded===e.id&&<div className="ww-expense-actions">{isPlannedExpense(e)&&<button type="button" disabled={e.day>today} title={e.day>today?'Edit the date to today or earlier if you paid in advance.':undefined} className="ww-expense-action" onClick={()=>{const paid=markExpensePaid(e);if(paid&&window.confirm('Mark this planned expense as paid?')){if(onUpdateExpense(paid,e)){setFeedback('Expense marked paid.');setExpanded(null);}else setFeedback('Expense changed or could not be saved.');}}}>Mark paid</button>}<button type="button" className="ww-expense-action ww-expense-delete" aria-label={'Delete expense '+e.name} onClick={()=>{if(window.confirm('Delete this expense? It will be removed from your spending totals and linked trip, if any.')){if(onDeleteExpense(e)){setExpanded(null);setFeedback('');}else setFeedback('This expense changed or could not be deleted. Review the latest record.');}}}>Delete</button></div>}</>}</article>)}
  </ScrollablePanel>
  {feedback&&<p role="status" className="ww-small">{feedback}</p>}
 </div>
  </div>
  {correctionDates.has(selected)&&<p className="ww-small ww-calendar-selection-help">{'These future-dated entries are not counted as actual spending. Edit the date to correct them.'}</p>}
 </div>

 </section>;
}
