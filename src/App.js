import React,{useLayoutEffect} from 'react';
import {BrowserRouter,Routes,Route,Outlet,Link,Navigate,useLocation} from 'react-router-dom';
import Navbar from './app/components/Navbar/Navbar';
import Footer from './app/components/Footer/Footer';
import Home from './app/pages/Home';
import Weather from './app/pages/Weather';
import Maps from './app/pages/Maps';
import TimeDisplay from './app/pages/TimeDisplay';
import TripPlanner from './app/pages/TripPlanner';
import {TripProvider} from './app/components/TripContext';
import Events from './app/pages/Events';
import './wander.css';
import './pip.css';
function Pip({children}) {
 const {pathname}=useLocation();
 const [open,setOpen]=React.useState(false);
 const [dock,setDock]=React.useState(()=>localStorage.getItem('pip-dock')||'right');
 const [size,setSize]=React.useState(()=>Number(localStorage.getItem('pip-size'))||26);
 const [pos,setPos]=React.useState({x:20,y:90});
 const [question,setQuestion]=React.useState('');
 const [messages,setMessages]=React.useState([]);
 const [busy,setBusy]=React.useState(false);
 React.useEffect(()=>{localStorage.setItem('pip-dock',dock);localStorage.setItem('pip-size',String(size));},[dock,size]);
 React.useEffect(()=>{const show=()=>setOpen(true);window.addEventListener('pip-open',show);return()=>window.removeEventListener('pip-open',show);},[]);
 const topics={'/':'Plan a trip','/maps':'Find local food','/attractions':'Discover things to do','/weather':'What should I pack?','/events':'Find events','/time':'Understand local time','/trip':'Plan my itinerary'};
 const topic=topics[pathname]||'Explore a destination';
 async function ask(e){e.preventDefault();const q=question.trim();if(!q||busy)return;setQuestion('');setBusy(true);setMessages(m=>[...m,{role:'You',text:q}]);try{const context=('Page: '+topic+'. '+messages.slice(-2).map(m=>m.role+': '+m.text).join(' ').slice(-150)+' Question: '+q).slice(0,500);const res=await fetch('/api/travel-agent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:context})});const data=await res.json();if(!res.ok||!data.answer)throw Error('Unavailable');setMessages(m=>[...m,{role:'Pip',text:data.answer}]);}catch{setMessages(m=>[...m,{role:'Pip',text:'Live AI is unavailable right now. You can still explore the travel tools below.'}]);}finally{setBusy(false);}}
 const drag=e=>{if(dock!=='float')return;const start={x:e.clientX,y:e.clientY,...{left:pos.x,top:pos.y}};e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.onpointermove=ev=>setPos({x:Math.max(0,Math.min(window.innerWidth-320,start.left+ev.clientX-start.x)),y:Math.max(0,Math.min(window.innerHeight-100,start.top+ev.clientY-start.y))});e.currentTarget.onpointerup=()=>{e.currentTarget.onpointermove=null;};};
 const panel=<aside className={'pip-panel pip-'+dock} style={{'--pip-size':size+'%',...(dock==='float'?{left:pos.x,top:pos.y}:{})}} aria-label="Pip travel assistant"><header><strong onPointerDown={drag}>✦ Pip · Your travel buddy</strong><button onClick={()=>setOpen(false)} aria-label="Minimise Pip">−</button></header><div className="pip-settings"><label>Position <select value={dock} onChange={e=>setDock(e.target.value)}>{['left','right','top','bottom','float'].map(d=><option key={d}>{d}</option>)}</select></label><label>Size <input type="range" min="26" max="45" value={size} onChange={e=>setSize(Number(e.target.value))}/></label></div><div className="pip-messages" aria-live="polite"><p>Hi! I'm Pip. Let's explore together.</p><button onClick={()=>setQuestion(topic)}>{topic}</button>{messages.map((m,i)=><p key={i}><b>{m.role}: </b>{m.text}</p>)}{busy&&<p>Thinking…</p>}<nav><Link to="/maps">Food</Link> · <Link to="/attractions">Places</Link> · <Link to="/trip">My trip</Link></nav></div><form onSubmit={ask}><input aria-label="Ask Pip" maxLength={280} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask Pip…"/><button disabled={busy||!question.trim()}>Send</button></form></aside>;
 return <div className={'pip-layout '+(open?'pip-open pip-dock-'+dock:'')} style={{'--pip-size':size+'%'}}><div className="pip-content">{children}</div>{open?panel:<button className="pip-launch" onClick={()=>setOpen(true)}>✦ Ask Pip</button>}</div>;
}
function Coffee(){const [amount,setAmount]=React.useState('5');const [custom,setCustom]=React.useState('');const url=process.env.REACT_APP_SUPPORT_URL;return <section className="pip-coffee"><h2>☕ Love what I've created?</h2><p>If WanderWhiz inspired your next adventure, consider buying me a coffee. Every little bit helps.</p><div>{['3','5','10','custom'].map(a=><button key={a} aria-pressed={amount===a} onClick={()=>setAmount(a)}>{a==='custom'?'Other':'A
function Layout(){const {pathname}=useLocation();useLayoutEffect(()=>{window.scrollTo({top:0,left:0,behavior:'instant'});},[pathname]);return <><Navbar/><Pip><div className="ww-route-enter" key={pathname}><Outlet/></div>{pathname==='/'&&<Coffee/>}<Footer/></Pip></>;}
export default function App(){return <TripProvider><BrowserRouter><Routes><Route element={<Layout/>}><Route index element={<Home/>}/><Route path="weather" element={<Weather/>}/><Route path="maps" element={<Maps key="food" mode="restaurants"/>}/><Route path="attractions" element={<Maps key="attractions" mode="attractions"/>}/><Route path="time" element={<TimeDisplay/>}/><Route path="events" element={<Events/>}/><Route path="trip" element={<TripPlanner/>}/>{['Login','Signup','forgetPassword','profile','update-profile'].map(path=><Route key={path} path={path} element={<Navigate to="/events" replace/>}/>)}<Route path="*" element={<main className="ww-page"><div className="ww-shell"><h1>We took a wrong turn.</h1><Link to="/">Return home</Link></div></main>}/></Route></Routes></BrowserRouter></TripProvider>;}
+a}</button>)}</div>{amount==='custom'&&<input aria-label="Custom AUD amount" type="number" min="1" value={custom} onChange={e=>setCustom(e.target.value)}/>}<p>{url?<a href={url} target="_blank" rel="noreferrer">Continue to support page · choose A${amount==='custom'?custom:amount} there</a>:'Support payments coming soon.'}</p><small>Always optional. Keep exploring for free.</small></section>;}

function Layout(){const {pathname}=useLocation();useLayoutEffect(()=>{window.scrollTo({top:0,left:0,behavior:'instant'});},[pathname]);return <><Navbar/><div className="ww-route-enter" key={pathname}><Outlet/></div><Footer/></>;}
export default function App(){return <TripProvider><BrowserRouter><Routes><Route element={<Layout/>}><Route index element={<Home/>}/><Route path="weather" element={<Weather/>}/><Route path="maps" element={<Maps key="food" mode="restaurants"/>}/><Route path="attractions" element={<Maps key="attractions" mode="attractions"/>}/><Route path="time" element={<TimeDisplay/>}/><Route path="events" element={<Events/>}/><Route path="trip" element={<TripPlanner/>}/>{['Login','Signup','forgetPassword','profile','update-profile'].map(path=><Route key={path} path={path} element={<Navigate to="/events" replace/>}/>)}<Route path="*" element={<main className="ww-page"><div className="ww-shell"><h1>We took a wrong turn.</h1><Link to="/">Return home</Link></div></main>}/></Route></Routes></BrowserRouter></TripProvider>;}
