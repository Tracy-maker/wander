import React from 'react';
import {Outlet,Navigate} from 'react-router-dom';
import {useAuth} from '../../../contexts/AuthContext';
export default function PrivateRoute(){const {currentUser,loading}=useAuth();if(loading)return <main className="ww-page"><p role="status">Checking your account…</p></main>;return currentUser?<Outlet/>:<Navigate to="/Login" replace/>;}
