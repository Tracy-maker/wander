import React from 'react';
import {BrowserRouter,Routes,Route,Outlet,Link} from 'react-router-dom';
import {AuthProvider} from './contexts/AuthContext';
import Navbar from './app/components/Navbar/Navbar';
import Footer from './app/components/Footer/Footer';
import Home from './app/pages/Home';
import Weather from './app/pages/Weather';
import Maps from './app/pages/Maps';
import TimeDisplay from './app/pages/TimeDisplay';
import Login from './app/pages/Auth/forms/Login';
import SignUp from './app/pages/Auth/forms/SignUp';
import ForgetPassword from './app/pages/Auth/forms/ForgetPassword';
import PrivateRoute from './app/pages/Auth/PrivateRoute';
import Profile from './app/pages/Profile';
import UpdateProfile from './app/components/UpdateProfile/UpdateProfile';
import './wander.css';
function Layout(){return <><Navbar/><Outlet/><Footer/></>;}
export default function App(){return <BrowserRouter><AuthProvider><Routes><Route element={<Layout/>}><Route index element={<Home/>}/><Route path="weather" element={<Weather/>}/><Route path="maps" element={<Maps/>}/><Route path="time" element={<TimeDisplay/>}/><Route path="Login" element={<Login/>}/><Route path="Signup" element={<SignUp/>}/><Route path="forgetPassword" element={<ForgetPassword/>}/><Route element={<PrivateRoute/>}><Route path="profile" element={<Profile/>}/><Route path="update-profile" element={<UpdateProfile/>}/></Route><Route path="*" element={<main className="ww-page"><div className="ww-shell"><h1>We took a wrong turn.</h1><Link to="/">Return home</Link></div></main>}/></Route></Routes></AuthProvider></BrowserRouter>;}
