import React,{useLayoutEffect} from 'react';
import {BrowserRouter,Routes,Route,Outlet,Link,Navigate,useLocation} from 'react-router-dom';
import Navbar from './app/components/Navbar/Navbar';
import Footer from './app/components/Footer/Footer';
import Home from './app/pages/Home';
import Weather from './app/pages/Weather';
import Currency from './app/pages/Currency';
import Maps from './app/pages/Maps';
import TimeDisplay from './app/pages/TimeDisplay';
import PipItinerary from './app/pages/PipItinerary';
import TripPlanner from './app/pages/TripPlanner';
import {TripProvider} from './app/components/TripContext';
import Events from './app/pages/Events';
import Help from './app/pages/Help';
import Privacy from './app/pages/Privacy';
import TravelPageMetadata from './app/components/TravelPageMetadata';
import './wander.css';
import './pip.css';
import Pip from './app/components/TravelBuddy/Pip';
function Layout(){const {pathname}=useLocation();useLayoutEffect(()=>{window.scrollTo({top:0,left:0,behavior:'instant' as ScrollBehavior});},[pathname]);return <><Navbar/><Pip><div className="ww-route-enter" key={pathname}><Outlet/></div><Footer/></Pip></>;}
export default function App(){return <TripProvider><BrowserRouter><TravelPageMetadata/><Routes><Route element={<Layout/>}><Route index element={<Home/>}/><Route path="help" element={<Help/>}/><Route path="privacy" element={<Privacy/>}/><Route path="weather" element={<Weather/>}/><Route path="currency" element={<Currency/>}/><Route path="maps" element={<Maps key="food" mode="restaurants"/>}/><Route path="attractions" element={<Maps key="attractions" mode="attractions"/>}/><Route path="time" element={<TimeDisplay/>}/><Route path="events" element={<Events/>}/><Route path="trip" element={<TripPlanner/>}/><Route path="trip/pip/:id" element={<PipItinerary/>}/>{['Login','Signup','forgetPassword','profile','update-profile'].map(path=><Route key={path} path={path} element={<Navigate to="/events" replace/>}/>)}<Route path="*" element={<main className="ww-page"><div className="ww-shell"><h1>We took a wrong turn.</h1><Link to="/">Return home</Link></div></main>}/></Route></Routes></BrowserRouter></TripProvider>;}
