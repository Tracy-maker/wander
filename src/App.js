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
import Pip from './app/components/TravelBuddy/Pip';
function Coffee(){const [amount,setAmount]=React.useState('5');const [custom,setCustom]=React.useState('');const url=process.env.REACT_APP_SUPPORT_URL;return <section className="pip-coffee"><h2>☕ Love what I've created?</h2><p>If WanderWhiz inspired your next adventure, consider buying me a coffee.</p><div>{['3','5','10','custom'].map(a=><button key={a} aria-pressed={amount===a} onClick={()=>setAmount(a)}>{a==='custom'?'Other':'AUD '+a}</button>)}</div>{amount==='custom'&&<input aria-label="Custom AUD amount" type="number" min="1" value={custom} onChange={e=>setCustom(e.target.value)}/>}<p>{url?<a href={url} target="_blank" rel="noreferrer">Continue to support page (choose AUD {amount==='custom'?custom:amount} there)</a>:'Support payments coming soon.'}</p><small>Always optional. Keep exploring for free.</small></section>;}
function Layout(){const {pathname}=useLocation();useLayoutEffect(()=>{window.scrollTo({top:0,left:0,behavior:'instant'});},[pathname]);return <><Navbar/><Pip><div className="ww-route-enter" key={pathname}><Outlet/></div>{pathname==='/'&&<Coffee/>}<Footer/></Pip></>;}
export default function App(){return <TripProvider><BrowserRouter><Routes><Route element={<Layout/>}><Route index element={<Home/>}/><Route path="weather" element={<Weather/>}/><Route path="maps" element={<Maps key="food" mode="restaurants"/>}/><Route path="attractions" element={<Maps key="attractions" mode="attractions"/>}/><Route path="time" element={<TimeDisplay/>}/><Route path="events" element={<Events/>}/><Route path="trip" element={<TripPlanner/>}/>{['Login','Signup','forgetPassword','profile','update-profile'].map(path=><Route key={path} path={path} element={<Navigate to="/events" replace/>}/>)}<Route path="*" element={<main className="ww-page"><div className="ww-shell"><h1>We took a wrong turn.</h1><Link to="/">Return home</Link></div></main>}/></Route></Routes></BrowserRouter></TripProvider>;}
