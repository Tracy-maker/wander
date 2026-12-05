import React from 'react';
import {BrowserRouter,Routes,Route,Outlet,Link,Navigate} from 'react-router-dom';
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
function Layout(){return <><Navbar/><Outlet/><Footer/></>;}
export default function App(){return <TripProvider><BrowserRouter><Routes><Route element={<Layout/>}><Route index element={<Home/>}/><Route path="weather" element={<Weather/>}/><Route path="maps" element={<Maps key="food" mode="restaurants"/>}/><Route path="attractions" element={<Maps key="attractions" mode="attractions"/>}/><Route path="time" element={<TimeDisplay/>}/><Route path="events" element={<Events/>}/><Route path="trip" element={<TripPlanner/>}/>{['Login','Signup','forgetPassword','profile','update-profile'].map(path=><Route key={path} path={path} element={<Navigate to="/events" replace/>}/>)}<Route path="*" element={<main className="ww-page"><div className="ww-shell"><h1>We took a wrong turn.</h1><Link to="/">Return home</Link></div></main>}/></Route></Routes></BrowserRouter></TripProvider>;}
