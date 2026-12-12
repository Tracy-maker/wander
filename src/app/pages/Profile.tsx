import React from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../../contexts/AuthContext';
import '../../wander.css';
export default function Profile(){const {currentUser}=useAuth();return <main className="ww-auth-page"><section className="ww-auth-card"><span className="ww-kicker">YOUR ACCOUNT</span><h1>Hello, explorer.</h1><p>Signed in as</p><p style={{overflowWrap:'anywhere'}}><strong>{currentUser?.email}</strong></p><p><Link to="/update-profile">Update profile</Link></p><p><Link to="/">Back to exploring</Link></p></section></main>;}
