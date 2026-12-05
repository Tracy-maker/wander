import React,{useState} from 'react';
import {NavLink,Link,useNavigate} from 'react-router-dom';
import {useAuth} from '../../../contexts/AuthContext';
import '../../../wander.css';
const items=[['/','Home'],['/weather','Weather'],['/maps','Explore'],['/time','World clock']];
export default function Navbar(){
 const {currentUser,logout}=useAuth();const navigate=useNavigate();const [open,setOpen]=useState(false),[error,setError]=useState('');
 async function signOut(){try{await logout();setOpen(false);navigate('/');}catch{setError('Unable to sign out. Please try again.');}}
 return <header className="ww-nav"><div className="ww-nav-inner"><Link className="ww-brand" to="/" onClick={()=>setOpen(false)}><span aria-hidden="true" className="ww-brand-mark">✦</span><span>Wander<span>Whiz</span><small>EXPLORE YOUR WAY</small></span></Link><button className="ww-menu" aria-label={open?'Close navigation':'Open navigation'} aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'×':'☰'}</button><nav aria-label="Main navigation" className={'ww-nav-links '+(open?'ww-nav-open':'')}>{items.map(([to,label])=><NavLink key={to} end={to==='/'} to={to} onClick={()=>setOpen(false)}>{label}</NavLink>)}{currentUser?<><NavLink to="/profile" onClick={()=>setOpen(false)}>Profile</NavLink><button onClick={signOut} className="ww-nav-action">Log out</button></>:<Link to="/Login" onClick={()=>setOpen(false)} className="ww-nav-action">Sign in</Link>}</nav></div>{error&&<p role="alert" className="ww-error">{error}</p>}</header>;
}
