import {workspaceStorageEventKey} from '../../utils/deviceWorkspaceScope';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {lifecycleEvent,lifecycleKeyPrefix,readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import type {SavedItinerary} from '../../utils/pipItinerary.mjs';
import {CATEGORIES,localDay,money} from '../../utils/tripPlan.mjs';
import type {Expense,ExpenseCategory} from '../../utils/tripPlan.mjs';
import {availableMonths,insightCurrencies,plannedBudgetIntentLabel,spendingInsights,tripHistory} from '../../utils/tripInsights';
import ScrollablePanel from './ScrollablePanel';
import './tripInsights.css';

const count=(n:number,noun:string)=>`${n} ${noun}${n===1?'':'s'}`;
const monthFormat=new Intl.DateTimeFormat('en',{year:'numeric',month:'short',timeZone:'UTC'});
const monthLabel=(value:string)=>monthFormat.format(new Date(value+'-01T12:00:00Z'));

export function TripHistoryInsights({plans}:{plans:SavedItinerary[]}){
 const read=()=>new Map(plans.map(plan=>[plan.id,readTripLifecycle(plan.id)]));
 const [life,setLife]=useState(read);
 useEffect(()=>{
  const refresh=(event?:Event)=>{
   if(event instanceof StorageEvent&&workspaceStorageEventKey(event)!==null&&!workspaceStorageEventKey(event)?.startsWith(lifecycleKeyPrefix))return;
   setLife(new Map(plans.map(plan=>[plan.id,readTripLifecycle(plan.id)])));
  };
  refresh();
  window.addEventListener('storage',refresh);
  window.addEventListener(lifecycleEvent,refresh);
  return()=>{window.removeEventListener('storage',refresh);window.removeEventListener(lifecycleEvent,refresh);};
 },[plans]);
 const history=useMemo(()=>tripHistory(plans,life),[plans,life]);
 if(!history.saved)return null;
 return <section className="ww-panel ww-trip-insights ww-trip-history-insights" aria-label="Trip history">
  <details>
   <summary>Trip history</summary>
   <p className="ww-small">A review of saved trips on this device. Dates passing do not mark a trip complete.</p>
   <p><strong>{history.archived.length} of {history.saved} saved trips archived</strong> · {history.traveling} in progress · {history.planning} still planning</p>
   {history.archived.length===0?<p>No archived trips yet. Archive a trip to review it here.</p>:<>
    <ul className="ww-insight-facts" aria-label="Archived trip totals">
     <li>{history.confirmedStops} of {history.plannedStops} planned stops marked visited</li>
     <li>{history.reviewed} of {history.days} planned days reviewed</li>
     <li>{count(history.visits,'visit')} recorded</li>
    </ul>
    <ul className="ww-insight-trips" aria-label="Archived trip summaries">
     {history.archived.map(row=><li key={row.id}>
      <h4><Link to={'/trip/pip/'+encodeURIComponent(row.id)}>{row.name}</Link></h4>
      <p className="ww-small">{row.destination} · {row.from} to {row.to}</p>
      <p>{row.confirmed} of {row.planned} planned stops marked visited · {row.reviewed} of {row.days} planned days reviewed</p>
     </li>)}
    </ul>
   </>}
  </details>
 </section>;
}

function shareOfTotal(amount:number,total:number){
 if(!amount||!total)return '0%';
 if(amount===total)return '100%';
 const ratio=amount/total*100;
 if(ratio<1)return '<1%';
 const percent=Math.round(ratio);
 return percent>=100?'>99%':percent+'%';
}

const monthSliceColors=['#27665c','#b5754d','#617e9e','#b5a35c','#5f9991','#8c6f91'];

function MonthlySpendingPie({rows,currency,category}:{rows:ReturnType<typeof spendingInsights>['months'];currency:string;category?:ExpenseCategory}){
 const total=rows.reduce((sum,row)=>sum+row.amount,0);
 let running=0;
 const months=rows.map((row,index)=>{
  const start=total?running/total:0;
  running+=row.amount;
  return {...row,start,end:total?running/total:0,color:monthSliceColors[index%monthSliceColors.length]};
 });
 const slices=months.filter(row=>row.amount>0);
 const fill=slices.map(row=>`${row.color} ${row.start}turn ${row.end}turn`).join(', ');
 return <section aria-label="Spending across months" className="ww-month-trend">
  <h4>Share across months</h4>
  {total===0?<p className="ww-small">No spending for this selection.</p>:<>
   <p className="ww-small">Each slice shows a month’s share of the total shown{category?' · '+category:''}.</p>
   <div className="ww-month-pie-layout">
    <div className="ww-month-pie" aria-hidden="true" style={{backgroundImage:`conic-gradient(${fill})`}}>
     {slices.filter(row=>row.end-row.start>=.18).map(row=>{
      const angle=(row.start+row.end)*Math.PI;
      const radius=slices.length===1?0:30;
      return <span key={row.month} style={{left:50+radius*Math.sin(angle)+'%',top:50-radius*Math.cos(angle)+'%'}}>
       {shareOfTotal(row.amount,total)}
      </span>;
     })}
    </div>
    <ul className="ww-month-pie-legend" aria-label="Monthly amounts and shares">
     {months.map(({month,amount,color})=><li key={month}>
      <span className="ww-month-swatch" aria-hidden="true" style={amount?{backgroundColor:color}:undefined}/>
      <time dateTime={month}>{monthLabel(month)}</time>
      <strong>{amount?money(amount,currency):'None logged'}</strong>
      <span className="ww-month-share">{shareOfTotal(amount,total)}</span>
     </li>)}
    </ul>
   </div>
  </>}
 </section>;
}
type CategoryRow=[ExpenseCategory,number];
const slicePoint=(turn:number)=>[50+48*Math.sin(turn*Math.PI*2),50-48*Math.cos(turn*Math.PI*2)].join(' ');
const slicePath=(start:number,end:number)=>`M 50 50 L ${slicePoint(start)} A 48 48 0 ${end-start>.5?1:0} 1 ${slicePoint(end)} Z`;

function MonthlyCategoryPie({rows,currency,month,total,active,onHover,onSelect}:{
 rows:CategoryRow[];currency:string;month:string;total:number; active?:ExpenseCategory;
 onHover:(name?:ExpenseCategory)=>void;onSelect:(name:ExpenseCategory)=>void;
}){
 let sum=0;
 const slices=rows.map(([name,amount],index)=>{
  const start=sum/total;
  sum+=amount;
  return {name,amount,start,end:sum/total,color:monthSliceColors[index%monthSliceColors.length]};
 });
 const detail=slices.find(row=>row.name===active);
 return <section aria-label="Monthly recorded spending" className="ww-month-trend">
  <h4>Monthly Spending Share</h4>
  <p className="ww-small">{monthLabel(month)} · {currency} · {money(total,currency)} total</p>
  {!total?<p>No spending for this month.</p>:<>
   <div className="ww-month-pie-layout ww-category-chart">
    <div className="ww-month-pie ww-category-pie" aria-hidden="true">
     <svg viewBox="0 0 100 100" focusable="false" onPointerLeave={()=>onHover()}>
      {slices.map(({name,start,end,color})=>{
       const props={fill:color,'data-active':active===name,'data-category':name,
        onPointerEnter:(event:React.PointerEvent)=>{if(event.pointerType==='mouse')onHover(name);},
        onClick:()=>onSelect(name)};
       return slices.length===1?<circle key={name} cx="50" cy="50" r="48" {...props}/>:<path key={name} d={slicePath(start,end)} {...props}/>;
      })}
     </svg>
     {slices.filter(({start,end})=>end-start>=.18).map(({name,amount,start,end})=>{
      const angle=(start+end)*Math.PI;
      const radius=slices.length===1?0:29;
      return <span key={name} style={{left:50+radius*Math.sin(angle)+'%',top:50-radius*Math.cos(angle)+'%'}}>
       {shareOfTotal(amount,total)}
      </span>;
     })}
    </div>
   </div>
   <p className="ww-small ww-category-share-detail" aria-live="polite">{detail?<><strong>{detail.name}</strong> · {money(detail.amount,currency)} · {shareOfTotal(detail.amount,total)}</>:'Select a slice or category to see the amount.'}</p>
  </>}
 </section>;
}

export function SpendingInsights({plans,expenses,preferredCurrency}:{plans:SavedItinerary[];expenses:Expense[];preferredCurrency:string}){
 const today=localDay();
 const codes=useMemo(()=>insightCurrencies(plans,expenses,today),[plans,expenses,today]);
 const [choice,setChoice]=useState(''),[chosenMonth,setChosenMonth]=useState(''),[category,setCategory]=useState<ExpenseCategory>();
 const [selected,setSelected]=useState<ExpenseCategory>(),[hovered,setHovered]=useState<ExpenseCategory>();
 const clearSelection=()=>{setSelected(undefined);setHovered(undefined);};
 const currency=codes.includes(choice)?choice:codes.includes(preferredCurrency)?preferredCurrency:codes[0]||'';
 const months=useMemo(()=>availableMonths(expenses,currency,today),[expenses,currency,today]);
 const end=months.includes(chosenMonth)?chosenMonth:months[0]||'';
 const insights=useMemo(()=>spendingInsights(plans,expenses,currency,end,category,today),[plans,expenses,currency,end,category,today]);
 const start=insights.months.findIndex(row=>row.amount>0);
 const trend=start<0?[]:insights.months.slice(start);
 const total=insights.categories.reduce((sum,[,amount])=>sum+amount,0);
 const active=hovered??selected;
 const chooseCategory=(name:ExpenseCategory)=>{setHovered(undefined);setSelected(current=>current===name?undefined:name);};
 return <section className="ww-panel ww-trip-insights ww-spending-insights" aria-label="Spending insights">
  <header className="ww-insight-header"><h3>Spending Breakdown</h3>
   <p className="ww-small">See where your money went, one currency at a time. No amounts are converted.</p></header>
   {!currency?<p>Record an expense to see a breakdown.</p>:<>
    <div className="ww-insight-filters">
     <label>Currency<select aria-label="Insight currency" value={currency} onChange={event=>{setChoice(event.target.value);setChosenMonth('');clearSelection();}}>
      {codes.map(code=><option key={code}>{code}</option>)}
     </select></label>
     {months.length>0&&<>
      <label>Month<select aria-label="Month" value={end} onChange={event=>{setChosenMonth(event.target.value);clearSelection();}}>
       {months.map(month=><option key={month} value={month}>{monthLabel(month)}</option>)}
      </select></label>
     </>}
    </div>
    {end?<>
     <div className="ww-insight-charts">
      <MonthlyCategoryPie rows={insights.categories} currency={currency} month={end} total={total} active={active}
       onHover={setHovered} onSelect={chooseCategory}/>
      <CategoryTable month={end} currency={currency} rows={insights.categories} total={total} active={active} selected={selected}
       onHover={setHovered} onSelect={chooseCategory}/>
     </div>
     <details className="ww-spending-trend-details">
      <summary>Compare months</summary>
      <label>Trend category<select aria-label="Trend category" value={category||''} onChange={event=>{
       setCategory(CATEGORIES.find(value=>value===event.target.value));
      }}><option value="">All categories</option>{CATEGORIES.map(value=><option key={value}>{value}</option>)}</select></label>
      <MonthlySpendingPie currency={currency} rows={trend} category={category}/>
     </details>
    </>:<p>No actual expenses recorded in {currency} yet.</p>}
   </>}
 </section>;
}
function CategoryTable({month,currency,rows,total,active,selected,onHover,onSelect}:{
 month:string;currency:string;rows:CategoryRow[];total:number;active?:ExpenseCategory;selected?:ExpenseCategory;
 onHover:(name?:ExpenseCategory)=>void;onSelect:(name:ExpenseCategory)=>void;
}){
 const table=useRef<HTMLTableElement>(null);
 function reveal(row:HTMLTableRowElement|null){
  const node=table.current;
  const viewport=node?.closest<HTMLElement>('.ww-scroll-panel-viewport');
  if(!row||!node||!viewport||viewport.scrollHeight<=viewport.clientHeight+1)return;
  const bounds=viewport.getBoundingClientRect(),item=row.getBoundingClientRect();
  const above=bounds.top+(node.tHead?.getBoundingClientRect().height??0)-item.top;
  const below=item.bottom-(bounds.bottom-(node.tFoot?.getBoundingClientRect().height??0));
  if(above>1)viewport.scrollTop-=above;
  else if(below>1)viewport.scrollTop+=below;
 }
 useLayoutEffect(()=>{
  if(selected)reveal(table.current?.querySelector('[data-selected="true"]')??null);
 },[selected]);
 return <section className="ww-insight-category" aria-label={'Spending by category · '+monthLabel(month)}>
  <h4>Spending by category</h4><p className="ww-small">{monthLabel(month)} · All categories</p>
  {rows.length===0?<p>No spending for this month.</p>:<ScrollablePanel label="Spending category list" resetKey={currency+':'+month} className="ww-category-scroll" compactOnMobile>
   <table ref={table}>
    <caption className="ww-insight-sr-only">Spending by category in {monthLabel(month)}, {currency}</caption>
    <thead><tr><th scope="col">Category</th><th scope="col">Spent</th><th scope="col">Share</th></tr></thead>
    <tbody>{rows.map(([name,amount],index)=><tr key={name} data-active={active===name} data-selected={selected===name}
     onPointerEnter={event=>{if(event.pointerType==='mouse')onHover(name);}} onPointerLeave={()=>onHover()}>
     <th scope="row"><button className="ww-category-choice" type="button" aria-pressed={selected===name} onClick={()=>onSelect(name)}
      onFocus={event=>reveal(event.currentTarget.closest('tr'))}>
      <span className="ww-month-swatch" aria-hidden="true" style={{backgroundColor:monthSliceColors[index%monthSliceColors.length]}}/>{name}
     </button></th><td>{money(amount,currency)}</td><td>{shareOfTotal(amount,total)}</td></tr>)}</tbody>
    <tfoot><tr><th scope="row">Total</th><td>{money(total,currency)}</td><td>100%</td></tr></tfoot>
   </table>
  </ScrollablePanel>}
 </section>;
}
export function TripBudgetComparison({plans,expenses,preferredCurrency}:{plans:SavedItinerary[];expenses:Expense[];preferredCurrency:string}){
 const today=localDay();
 const codes=useMemo(()=>insightCurrencies(plans,expenses,today),[plans,expenses,today]);
 const [choice,setChoice]=useState('');
 const currency=codes.includes(choice)?choice:codes.includes(preferredCurrency)?preferredCurrency:codes[0]||'';
 const {comparison}=useMemo(()=>spendingInsights(plans,expenses,currency,'',undefined,today),[plans,expenses,currency,today]);
 return <section aria-label="Cross-trip budget comparison" className="ww-panel ww-trip-insights ww-insight-comparisons">
  <div className="ww-insight-comparison-head"><div><h3>Budgets vs. actual spending</h3>
   <p className="ww-small">All dates. Only payments linked to a trip count against its budget. Currencies are not converted.</p></div>
   {currency&&<label>Currency<select aria-label="Budget comparison currency" value={currency} onChange={event=>setChoice(event.target.value)}>
    {codes.map(code=><option key={code}>{code}</option>)}
   </select></label>}
  </div>
  {!currency?<p>Add a trip budget or link an expense to see the comparison.</p>:<>
     {comparison.length===0?<p>No linked trip spending or budgets in {currency}.</p>:<ScrollablePanel label="Trip budget comparison list" initialItems={4} compactOnMobile resetKey={currency}><ul className="ww-insight-trips">
      {comparison.map(row=><li key={row.id} data-scroll-item>
       <h4><Link to={'/trip?plan='+encodeURIComponent(row.id)+'#trip-budget'}>{row.name}</Link></h4>
       <dl><div><dt>Planned budget</dt><dd>{row.budget===undefined?(plannedBudgetIntentLabel(row.budgetIntent)||'Not set in this currency'):money(row.budget,currency)}</dd></div>
        <div><dt>Linked actual</dt><dd>{row.spent===undefined?'None logged':money(row.spent,currency)}</dd></div>
        {row.balance!==undefined&&<div><dt>{row.balance<0?'Over budget':'Remaining'}</dt><dd>{money(Math.abs(row.balance),currency)}</dd></div>}
       </dl>
      </li>)}
     </ul></ScrollablePanel>}
  </>}
 </section>;
}
