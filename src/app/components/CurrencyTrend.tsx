import ServiceNotice from './ServiceNotice';
import {useEffect, useId, useState} from 'react';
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
  const [active, setActive] = useState<number | null>(null);
  const selection = active === null ? null : rows[active];
  const scale = high-low;
  const x = (index: number) => 88+index*47;
  const pts = rows.map(({date,rate},i)=>rate === null ? null : {date,rate,x:x(i),y:scale ? 148-(rate-low)/scale*124 : 86});
  const visible = pts.filter((point): point is NonNullable<typeof point> => point !== null);
  const segments = pts.flatMap((point,i)=>{
    const previous = pts[i-1];
    return point&&previous?[[previous,point] as const]:[];
  });
  const ticks = scale ? [[24,high],[86,low+scale/2],[148,low]] : [[86,low]];
  // Axis precision increases only when the normal display would collapse distinct ticks.
  const axisFormat = new Intl.NumberFormat('en-AU',{
    maximumSignificantDigits: scale && format(high)===format(low) ? 10 : 7,
    notation: high>=1_000_000 || low<0.0001 ? 'scientific' : 'standard',
  });
  return <div className="ww-trend-inspector" role="group" tabIndex={0} aria-label="Inspect daily rates with the left and right arrow keys"
    onFocus={() => setActive(index => index ?? 6)} onBlur={() => setActive(null)}
    onKeyDown={event => {
      const offset = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (!offset) return;
      event.preventDefault();
      setActive(index => Math.max(0, Math.min(6, (index ?? 6) + offset)));
    }}>
    <svg className="ww-trend-chart" viewBox="0 0 392 182" role="img" aria-labelledby={title} onPointerLeave={() => setActive(null)}>
    <title id={title}>Daily reference rates for the last seven days; gaps indicate no published quote.</title>
    <line x1={x(0)} y1="24" x2={x(0)} y2="148" className="ww-trend-axis"/>
    <line x1={x(0)} y1="148" x2={x(6)} y2="148" className="ww-trend-axis"/>
    {ticks.map(([y,value])=><g key={y}>
      <line x1={x(0)} y1={y} x2={x(6)} y2={y} className="ww-trend-grid"/>
      <text x="80" y={y} dy=".32em" textAnchor="end">{axisFormat.format(value)}</text>
    </g>)}
    {[0,3,6].map(index=><text key={rows[index].date} x={x(index)} y="171" textAnchor={index===0?'start':index===6?'end':'middle'}>{label(rows[index].date)}</text>)}
    {segments.map(([a,b])=><line key={b.date} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="ww-trend-line"/>)}
    {active !== null && <line x1={x(active)} y1="24" x2={x(active)} y2="148" className="ww-trend-guide"/>}
    {visible.map(p=><circle key={p.date} cx={p.x} cy={p.y} r="4" className="ww-trend-point"><title>{label(p.date)}: {format(p.rate)}</title></circle>)}
    {rows.map((row,index)=><rect key={row.date} x={x(index)-23.5} y="18" width="47" height="135" fill="transparent" aria-hidden="true"
      onPointerEnter={() => setActive(index)} onPointerDown={() => setActive(index)}/>)}
    </svg>
    <p className="ww-trend-inspected" aria-live="polite">{selection ? <><time dateTime={selection.date}>{label(selection.date)}</time> · <strong>{format(selection.rate)}</strong></> : 'Explore a day on the chart'}</p>
  </div>;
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
  return <section className="ww-currency-trend" aria-labelledby={title}>
    <div className="ww-trend-head"><div><h2 id={title}>7-day exchange rate trend</h2></div>{key&&<span className="ww-trend-pair">{from} → {to}</span>}</div>
    {!key ? <p>Choose two different currencies to see their recent rates.</p>
     : !current ? <p role="status">Loading recent rates…</p>
     : current.failed ? <ServiceNotice kind="unavailable" compact title="Rate history couldn’t load." message="You can still use the converter if its rates are available." retryLabel="Retry rate history" onRetry={()=>setAttempt(x=>x+1)}/>
     : !rows || !summary?.latest || summary.low===null || summary.high===null ? <ServiceNotice kind="empty" compact title="No recent reference quotes for this pair." message="The converter still works separately."/>
     : <div className="ww-trend-contents">
      <div className="ww-trend-latest">
        <p className="ww-trend-quote-line"><strong><span>1 {from} =</span>{' '}<span>{format(summary.latest.rate)} {to}</span></strong></p>
        <p className="ww-trend-update">
          Latest quote: <time dateTime={summary.latest.date}>{label(summary.latest.date)}</time>
          {summary.previous && summary.change !== null && Number.isFinite(summary.change) && <> · <strong>{pct.format(summary.change)}%</strong> vs <time dateTime={summary.previous.date}>{label(summary.previous.date)}</time></>}
        </p>
        {rows[rows.length - 1].rate===null&&<p className="ww-trend-pending">No quote published yet for <time dateTime={day}>{label(day)}</time>.</p>}
      </div>
      <div className="ww-trend-plot"><p className="ww-trend-unit">{to} per 1 {from}</p>
      <TrendChart key={key} rows={rows} low={summary.low} high={summary.high}/></div>
      <details className="ww-trend-dates"><summary>View daily rates</summary>
        <table><caption className="sr-only">{to} per 1 {from}</caption><thead><tr><th scope="col">Date</th><th scope="col">{to} per 1 {from}</th></tr></thead><tbody>{rows.map(row=><tr key={row.date}><th scope="row"><time dateTime={row.date}>{label(row.date)}</time></th><td>{format(row.rate)}</td></tr>)}</tbody></table>
      </details>
     </div>}
    <p className="ww-trend-source">Historical source: <a href="https://frankfurter.dev/">Frankfurter</a>. Reference rates may differ from the converter.</p>
  </section>;
}
