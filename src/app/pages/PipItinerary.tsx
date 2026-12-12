import React,{useState} from 'react';
import {Link,useParams,Navigate} from 'react-router-dom';
import {readItineraries,itineraryTotals,tripDate,localDate,updateItinerary,deleteItinerary} from '../../utils/pipItinerary.mjs';
import {useTrip} from '../components/TripContext';
import ItineraryDayMap from '../components/ItineraryDayMap';
import {coordinate} from '../../utils/mapData.mjs';
import {downloadOfflineTrip} from '../../utils/offlineItinerary.mjs';
import type {ItineraryActivity, ItineraryDraft, SavedItinerary} from '../../utils/pipItinerary.mjs';
const demo={id:'preview',destination:'Sydney',currency:'AUD',budget:500,days:[{day:1,items:[{time:'09:00',category:'Explore',title:'Circular Quay & Royal Botanic Garden',estimate:0,place:{id:'sample-quay',name:'Circular Quay',latitude:-33.861,longitude:151.2127}},{time:'12:30',category:'Food',title:'Seafood lunch',estimate:35,place:{id:'sample-rocks',name:'The Rocks (sample lunch area)',latitude:-33.8597,longitude:151.2088}},{time:'15:00',category:'Culture',title:'Museum visit',estimate:null}]},{day:2,items:[{time:'09:00',category:'Nature',title:'Bondi coastal walk',estimate:0,place:{id:'sample-bondi',name:'Bondi Beach',latitude:-33.8915,longitude:151.2767}},{time:'12:30',category:'Food',title:'Beachside lunch',estimate:30},{time:'16:00',category:'Events',title:'Explore local events — availability to confirm',estimate:null}]},{day:3,items:[{time:'10:00',category:'Explore',title:'Darling Harbour',estimate:0},{time:'13:00',category:'Food',title:'Lunch at the fish market',estimate:40},{time:'15:00',category:'Culture',title:'Gallery visit',estimate:null}]}]};

export default function PipItinerary(){
 const {id}=useParams(),preview=id==='preview';
 const {trip}=useTrip();
 const [plans,setPlans]=useState<SavedItinerary[]>(()=>preview?[{...demo,name:'Sydney Seafood Adventure',startDate:localDate(),accommodation:'Sydney CBD (sample)',transport:'Walking and public transport (sample)',conversation:[{role:'You',text:'Plan a three-day seafood adventure in Sydney.'},{role:'Pip',text:'Here is a sample itinerary; travel times and availability need confirmation.'}]}]:readItineraries());
 const [selected,setSelected]=useState(id),[day,setDay]=useState(0),[error,setError]=useState('');
 const [downloadNote,setDownloadNote]=useState('');
 const selectedPlan=plans.find(p=>p.id===selected);
 if(!selectedPlan)return <Navigate to="/trip" replace/>;
 const plan=selectedPlan;
 const manual=plan.source==='manual';
 const start=plan.startDate||localDate(),date=tripDate(start,day),t=itineraryTotals(plan),money=(n: number)=>plan.currency+' '+n.toLocaleString(undefined,{maximumFractionDigits:2});
 const active=plan.days[day]||plan.days[0],daily=active.items.reduce((s,a)=>s+(a.estimate??0),0);
 function edit(patch: Partial<ItineraryDraft>){try{const next=preview?{...plan,...patch}:updateItinerary(window.localStorage,plan.id,patch);setPlans(old=>old.map(p=>p.id===plan.id?next:p));setError('');}catch(e){setError(e instanceof Error?e.message:'Could not update this trip.');}}
 function editItem(index: number, patch: Partial<ItineraryActivity>){edit({days:plan.days.map((d,j)=>j===day?{...d,items:d.items.map((a,i)=>i===index?{...a,...patch}:a)}:d)});}
 const places=preview?[]:trip.saved.filter(p=>coordinate(p.latitude,p.longitude));
 function saveOffline(){
  try{downloadOfflineTrip(plan,trip.saved);setDownloadNote('Open the file from Files or Downloads. Confirmed stops are shown in an offline overview, not a street map.');}
  catch{setDownloadNote('Could not download this trip. Try again before you go offline.');}
 }
 function remove(){if(!window.confirm('Delete this trip?'))return;try{if(!preview)deleteItinerary(window.localStorage,plan.id);const remaining=plans.filter(p=>p.id!==plan.id);setPlans(remaining);setSelected(remaining[0]?.id);setDay(0);}catch(e){setError(e instanceof Error?e.message:'Could not update this trip.');}}
 const [year,month]=date.split('-').map(Number),first=new Date(Date.UTC(year,month-1,1)),offset=(first.getUTCDay()+6)%7,count=new Date(Date.UTC(year,month,0)).getUTCDate();
 const dates=plan.days.map((_,i)=>tripDate(start,i));
 return <main className="ww-page"><div className="ww-shell"><Link to="/trip">← My Trip</Link><header className="ww-heading"><div><span className="ww-kicker">{manual?'YOUR OWN TRAVEL PLAN':'YOUR ADVENTURE WITH PIP'}</span><h1>{manual?'My trip plan':'My Trips with Pip'}</h1><p>{plans.length}/3 saved plans · {preview?'Sample data only; no AI request or storage writes.':'Choose a plan and explore your days.'}</p>
 {!preview&&<div className="mt-3"><button type="button" className="ww-link-button" onClick={saveOffline}>Download offline itinerary</button>{downloadNote&&<p role="status" className="ww-small mt-2">{downloadNote}</p>}</div>}
 </div></header>
 {error&&<p role="alert">{error}</p>}
 <div className="ww-trip-summary"><div><span>Planned budget</span><strong>{money(plan.budget)}</strong></div><div><span>Known estimates</span><strong>{money(t.estimated)}</strong></div><div><span>Remaining before unknown costs</span><strong>{money(t.remaining)}</strong></div></div>
 <section className="ww-panel ww-trip-panel"><h2>{first.toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}</h2><div className="ww-chips">{dates.map((d,i)=><button key={d} aria-pressed={day===i} onClick={()=>setDay(i)}>Day {i+1} · {d}</button>)}</div><details className="ww-itinerary-calendar-detail"><summary>Show month calendar</summary><div className="ww-pip-calendar">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><small key={d}>{d}</small>)}{Array.from({length:offset},(_,i)=><span key={'blank'+i}/>)}{Array.from({length:count},(_,i)=>{const d=year+'-'+String(month).padStart(2,'0')+'-'+String(i+1).padStart(2,'0'),index=dates.indexOf(d);return <button key={d} disabled={index<0} aria-pressed={d===date} onClick={()=>setDay(index)}>{i+1}{index>=0&&<small>Day {index+1}</small>}</button>;})}</div></details></section>
 <details className="ww-panel ww-trip-panel ww-itinerary-plan-detail"><summary>Plan settings</summary><h2>Your plans</h2><div className="ww-chips">{plans.map(p=><button key={p.id} aria-pressed={p.id===plan.id} onClick={()=>{setSelected(p.id);setDownloadNote('');setDay(0);}}>{p.name||p.destination}</button>)}</div><label>Plan name <input value={plan.name||plan.destination} maxLength={100} onChange={e=>edit({name:e.target.value})}/></label><label>Start date <input type="date" value={start} onChange={e=>{if(e.target.value)edit({startDate:e.target.value});}}/></label><button onClick={remove}>Delete plan</button>{plans.length>=3&&<p>Delete a plan before creating another.</p>}<p><strong>Staying near:</strong> {plan.accommodation||'Not specified — confirm before travelling'}</p>{plan.transport&&<p><strong>Transport:</strong> {plan.transport}</p>}</details><section className="ww-panel ww-trip-panel"><h2>Day {day+1} · {date}</h2><p>Known daily estimates: {money(daily)}</p><ItineraryDayMap key={plan.id+':'+day} items={active.items} places={places} onPlace={preview?undefined:(i,p)=>{const point=coordinate(p?.latitude,p?.longitude);editItem(i,{place:p&&point?{...p,latitude:point.lat,longitude:point.lng}:undefined});}}>{(a,i)=><><small>{a.time} · {a.category}</small><h3>{a.title}</h3><details><summary>Change activity</summary><form onSubmit={e=>{e.preventDefault();const replacement=e.currentTarget.elements.namedItem('replacement');const title=replacement instanceof HTMLInputElement?replacement.value.trim():'';if(title)editItem(i,{title,estimate:null,place:undefined});}}><input name="replacement" aria-label="Replacement activity" defaultValue={a.title} required/><button>Replace</button></form></details><p>{a.estimate===null?'Cost to confirm':money(a.estimate)+' estimated'} · Availability to confirm</p></>}</ItineraryDayMap></section></div></main>;
}
