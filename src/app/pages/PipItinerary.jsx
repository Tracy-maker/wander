import React from 'react';
import {Link,useParams,Navigate} from 'react-router-dom';
import {readItineraries,itineraryTotals} from '../../utils/pipItinerary.mjs';
export default function PipItinerary(){
 const {id}=useParams();const plan=readItineraries(window.localStorage).find(p=>p.id===id);
 if(!plan)return <Navigate to="/trip" replace/>;
 const t=itineraryTotals(plan),money=n=>plan.currency+' '+n.toLocaleString(undefined,{maximumFractionDigits:2});
 return <main className="ww-page"><div className="ww-shell"><Link to="/trip">← My Trip</Link><header className="ww-heading"><div><span className="ww-kicker">YOUR ADVENTURE WITH PIP</span><h1>{plan.destination}</h1><p>{plan.days.length} days · Suggested itinerary · Confirm availability before travelling.</p></div></header><section className="ww-panel"><h2>Estimated budget</h2><p>Budget: {money(plan.budget)} · Known estimates: {money(t.estimated)} · {t.remaining<0?'Over budget':'Remaining before unknown costs'}: {money(Math.abs(t.remaining))}</p><p className="ww-small">{t.unknown} activities have unknown costs. Estimates are not verified prices or actual spending.</p></section>{plan.days.map(d=><section className="ww-panel" style={{marginTop:16}} key={d.day}><h2>Day {d.day}</h2>{d.items.map((a,i)=><article key={i} style={{padding:'12px 0',borderBottom:'1px solid var(--ww-line)'}}><small>{a.time} · {a.category}</small><h3>{a.title}</h3><p>{a.estimate===null?'Cost to confirm':money(a.estimate)+' estimated'} · Availability to confirm</p></article>)}</section>)}</div></main>;
}
