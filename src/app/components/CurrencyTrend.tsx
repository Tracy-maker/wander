import ServiceNotice from './ServiceNotice';
import React, {useEffect, useId, useState} from 'react';
import {loadWeeklyQuotes, trendSummary, weekDates} from '../../utils/exchangeTrend.mjs';
import type {DailyQuote} from '../../utils/exchangeTrend.mjs';
import './CurrencyTrend.css';

const dayLabel = new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',timeZone:'UTC'});
const rateFormat = new Intl.NumberFormat('en-AU',{maximumSignificantDigits:7});
const label = (date: string) => dayLabel.format(new Date(date+'T00:00:00Z'));
const format = (rate: number | null) => rate === null ? 'No quote' : rateFormat.format(rate);
const pct = new Intl.NumberFormat('en-AU',{maximumFractionDigits:2,signDisplay:'exceptZero'});

function TrendChart({rows, low, high}: {rows: DailyQuote[]; low: number; high: number}) {
  const title = useId();
  const scale = high-low;
  const pts = rows.map(({date,rate},i)=>rate === null ? null : {date,rate,x:16+i*44,y:scale ? 74-(rate-low)/scale*58 : 45});
  const visible = pts.filter((p): p is NonNullable<typeof p> => p !== null);
  const segments = pts.flatMap((point,i)=>{ const previous = pts[i-1]; return point&&previous?[[previous,point] as const]:[]; });
  return <svg className="ww-trend-chart" viewBox="0 0 296 95" role="img" aria-labelledby={title}>
    <title id={title}>Daily reference rates for the last seven days; gaps indicate no published quote.</title>
    {[16,45,74].map(y=><line key={y} x1="16" y1={y} x2="280" y2={y} className="ww-trend-grid"/>)}
    {segments.map(([a,b])=><line key={b.date} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="ww-trend-line"/>)}
    {visible.map(p=><circle key={p.date} cx={p.x} cy={p.y} r="4" className="ww-trend-point"><title>{label(p.date)}: {format(p.rate)}</title></circle>)}
    <text x="16" y="93">{label(rows[0].date)}</text><text x="280" y="93" textAnchor="end">{label(rows[rows.length - 1].date)}</text>
  </svg>;
}

export default function CurrencyTrend({from, to}: {from: string; to: string}) {
  const title = useId();
  const days = weekDates();
  const day = days[days.length - 1];
  const key = from && to && from!==to ? from+to+day : '';
  const [state,setState] = useState<{key: string; attempt: number; rows?: DailyQuote[]; failed?: boolean} | null>(null);
  const [attempt,setAttempt] = useState(0);
  useEffect(()=>{
    if(!key)return;
    const c=new AbortController();
    let active=true;
    const timer=setTimeout(()=>c.abort(),7500);
    loadWeeklyQuotes(from,to,weekDates(new Date(day+'T12:00:00')),c.signal).then(rows=>{
      if(active)setState({key,attempt,rows});
    }).catch(()=>{if(active)setState({key,attempt,failed:true});}).finally(()=>clearTimeout(timer));
    return ()=>{active=false;clearTimeout(timer);c.abort();};
  },[from,to,day,key,attempt]);

  const current = state?.key===key && state?.attempt===attempt ? state : null;
  const rows=current?.rows;
  const summary=rows?trendSummary(rows):null;
  return <section className="ww-panel ww-currency-trend" aria-labelledby={title}>
    <div className="ww-trend-head"><div><span className="ww-kicker">REFERENCE RATES</span><h2 id={title}>7-day exchange rate trend</h2></div>{key&&<span className="ww-trend-pair">{from} → {to}</span>}</div>
    {!key ? <p>Choose two different currencies to see their recent rates.</p>
     : !current ? <p role="status">Loading recent rates…</p>
     : current.failed ? <ServiceNotice kind="unavailable" compact title="Rate history couldn’t load." message="You can still use the converter if its rates are available." retryLabel="Retry rate history" onRetry={()=>setAttempt(x=>x+1)}/>
     : !rows || !summary?.latest || summary.low===null || summary.high===null ? <ServiceNotice kind="empty" compact title="No recent reference quotes for this pair." message="The converter still works separately."/>
     : <>
      <dl className="ww-trend-metrics">
       <div><dt>Today · {label(rows[rows.length - 1].date)}</dt><dd>{format(rows[rows.length - 1].rate)}</dd></div>
       <div><dt>Yesterday · {label(rows[rows.length - 2].date)}</dt><dd>{format(rows[rows.length - 2].rate)}</dd></div>
       <div><dt>7-day range</dt><dd>{format(summary.low)}–{format(summary.high)}</dd></div>
      </dl>
      <p className="ww-trend-summary">Latest, {label(summary.latest.date)}: <strong>1 {from} = {format(summary.latest.rate)} {to}</strong>{summary.previous && summary.change !== null && Number.isFinite(summary.change) ? <> ({pct.format(summary.change)}% vs {label(summary.previous.date)})</> : null}.</p>
      <TrendChart rows={rows} low={summary.low} high={summary.high}/>
      <details className="ww-trend-dates"><summary>View daily rates</summary>
        <table><caption className="sr-only">{to} per 1 {from}</caption><thead><tr><th scope="col">Date</th><th scope="col">{to} per 1 {from}</th></tr></thead><tbody>{rows.map(row=><tr key={row.date}><th scope="row">{label(row.date)}</th><td>{format(row.rate)}</td></tr>)}</tbody></table>
      </details>
     </>}
    <p className="ww-trend-source">Historical reference rates: <a href="https://frankfurter.dev/">Frankfurter</a>. Not a forecast or an exchange provider’s quote. Rates may differ from the converter above.</p>
  </section>;
}
