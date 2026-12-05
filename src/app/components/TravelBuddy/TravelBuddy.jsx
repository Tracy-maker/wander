import React,{useState,useRef,useEffect} from 'react';
import {packingTips} from '../../../utils/weatherData.mjs';
export default function TravelBuddy({city,weather,location}){
 const [question,setQuestion]=useState(''),[answer,setAnswer]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[trace,setTrace]=useState([]);
 const request=useRef(null);
 useEffect(()=>{setAnswer('');setError('');setTrace([]);setBusy(false);return()=>{request.current?.abort();request.current=null;};},[city,location?.lat,location?.lng]);
 async function ask(text){
  const q=text.trim();if(!q||request.current)return;
  const c=new AbortController();request.current=c;const timer=setTimeout(()=>c.abort('timeout'),60000);setBusy(true);setError('');setAnswer('');setTrace([]);
  try{
   const res=await fetch(process.env.REACT_APP_AGENT_URL||'/api/travel-agent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q,location:location?{lat:location.lat,lng:location.lng,label:city}:null}),signal:c.signal});
   const data=await res.json().catch(()=>({}));if(!res.ok||typeof data.answer!=='string')throw Error(data.message||'The optional AI service is not configured. Offline tips are available below.');
   if(request.current===c){setAnswer(data.answer);setTrace(Array.isArray(data.trace)?data.trace:[]);}
  }catch(e){if(request.current===c)setError(c.signal.reason==='timeout'?'The assistant timed out. Try again.':e.message);}
  finally{clearTimeout(timer);if(request.current===c){setBusy(false);request.current=null;}}
 }
 return <section className="ww-buddy ww-panel"><div className="ww-buddy-heading"><div className="ww-mascot" aria-hidden="true"><svg viewBox="0 0 100 100" width="68" height="68"><path d="M25 39Q18 7 37 23L50 32 63 23Q82 7 75 39" fill="#f0a77d" stroke="#815f58" strokeWidth="2"/><rect x="21" y="34" width="58" height="48" rx="24" fill="#ffdfae" stroke="#815f58" strokeWidth="2"/><circle cx="38" cy="53" r="4" fill="#233d43"/><circle cx="62" cy="53" r="4" fill="#233d43"/><path d="M45 63Q50 70 55 63" fill="none" stroke="#233d43" strokeWidth="2" strokeLinecap="round"/><circle cx="29" cy="61" r="5" fill="#eea89e"/><circle cx="71" cy="61" r="5" fill="#eea89e"/><path d="M50 10l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" fill="#e7ab50"/></svg></div><div><span className="ww-kicker">MEET PIP</span><h2>Your little travel buddy</h2><p>Weather, packing and time-zone help.</p></div></div>
 <div className="ww-offline-tips"><b>Instant travel tips · no AI required</b>{packingTips(weather).map(t=><p key={t}>• {t}</p>)}</div>
 <div className="ww-chips">{['What should I pack today?','Plan a weather-friendly day.','What time is it in Tokyo?'].map(q=><button type="button" disabled={busy} key={q} onClick={()=>{setQuestion(q);ask(q);}}>{q}</button>)}</div>
 <form className="ww-ask" onSubmit={e=>{e.preventDefault();ask(question);}}><input aria-label="Ask Pip" maxLength={500} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask Pip a travel question…"/><button disabled={busy||!question.trim()}>{busy?'Thinking…':'Ask AI'}</button></form>
 {busy&&<p role="status">Pip is checking your question…</p>}{error&&<p role="alert" className="ww-error">{error}</p>}{answer&&<div className="ww-answer" aria-live="polite"><p>{answer}</p>{trace.length>0&&<small>Tools used: {trace.join(', ')}</small>}</div>}
 <small className="ww-small">AI requests send the selected destination and question to the configured service. No account details are sent.</small></section>;
}
