import {useEffect,useRef,useState} from 'react';
import {convertAmount,isOldReferenceRate,loadExchangeRates,type RateSnapshot} from '../../utils/exchangeRates.mjs';
import {amountText,money} from '../../utils/tripPlan.mjs';

const utcDate=new Intl.DateTimeFormat('en-AU',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'});

export function TripSpendingFx({currency,rows,purpose='actual'}:{currency:string;rows:readonly {currency:string;total:number}[];purpose?:'actual'|'planning'}){
 const [open,setOpen]=useState(false);
 const [snapshot,setSnapshot]=useState<RateSnapshot|null>(null);
 const [failed,setFailed]=useState(false);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>pending.current?.abort(),[]);
 const foreign=rows.filter(row=>row.currency!==currency);
 function request(){
  if(pending.current)return;
  setFailed(false);
  const controller=new AbortController();
  pending.current=controller;
  void loadExchangeRates(controller.signal).then(rates=>{
   if(!controller.signal.aborted)setSnapshot(rates);
  },()=>{
   if(!controller.signal.aborted)setFailed(true);
  }).finally(()=>{if(pending.current===controller)pending.current=null;});
 }
 if(!foreign.length)return null;
 const stale=snapshot&&isOldReferenceRate(snapshot);
 const conversions=snapshot?rows.map(row=>row.currency===currency?Number(amountText(row.total,row.currency)):convertAmount(snapshot.rates,amountText(row.total,row.currency),row.currency,currency)?.total):[];
 const knownPlanningTotal=purpose==='planning'&&snapshot&&!stale&&snapshot.expires>Date.now()&&conversions.every(value=>typeof value==='number'&&Number.isFinite(value))?conversions.reduce<number>((sum,value)=>sum+(value??0),0):null;
 return <details className="ww-workspace-breakdown" open={open} onToggle={event=>{
  const next=event.currentTarget.open;
  setOpen(next);
  if(next&&(!snapshot||snapshot.expires<=Date.now()))request();
 }}>
  <summary>{purpose==='planning'?'Estimate planning costs in ':'Estimate conversion to '}{currency}</summary>
  <p className="ww-small">{purpose==='planning'?'For planning only. Current reference rates are not a charge or a payment. Original amounts stay unchanged.':'For reference only. These estimates use a current rate snapshot, not your original payment rates. No amounts or totals are changed.'}</p>
  {!snapshot&&!failed&&open&&<p role="status">Loading exchange rates…</p>}
  {failed&&<p role="alert">Exchange rates are unavailable. Your original amounts are unchanged. <button type="button" className="ww-secondary" onClick={request}>Retry rates</button></p>}
  {snapshot&&!failed&&<div>
   <p className="ww-small"><a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">ExchangeRate-API</a> · Rates updated <time dateTime={new Date(snapshot.updated).toISOString()}>{utcDate.format(snapshot.updated)} UTC</time>.</p>
   {stale&&<p role="alert">Rates are more than 48 hours old. Estimates may be out of date.</p>}
   <ul aria-label="Estimated currency conversions">{foreign.map(row=>{
    const conversion=convertAmount(snapshot.rates,amountText(row.total,row.currency),row.currency,currency);
    return <li key={row.currency}>{money(row.total,row.currency)} {row.currency} {' → '}
     {conversion?<>approximately {new Intl.NumberFormat('en-AU',{style:'currency',currency,currencyDisplay:'code'}).format(conversion.total)}</>:<span role="alert">Rate unavailable for {row.currency} to {currency}.</span>}
    </li>;
   })}</ul>
   {knownPlanningTotal!==null&&<p>Known planning costs ≈ {new Intl.NumberFormat('en-AU',{style:'currency',currency,currencyDisplay:'code'}).format(knownPlanningTotal)} (not a full forecast).</p>}
  </div>}
 </details>;
}
