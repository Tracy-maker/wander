import React,{useState} from 'react';
import {NavLink,Link} from 'react-router-dom';
import '../../../wander.css';
const items=[['/','Home'],['/attractions','Things to do'],['/events','Events'],['/maps','Food'],['/weather','Weather'],['/time','World clock'],['/currency','Currency'],['/trip','My trip']];
export default function Navbar(){
 const [open,setOpen]=useState(false);
 return <header className="ww-nav"><div className="ww-nav-inner"><Link className="ww-brand" to="/" onClick={()=>setOpen(false)}><span aria-hidden="true" className="ww-brand-mark"><svg width="25" height="25" viewBox="0 0 32 32" fill="none"><circle cx="16" cy="16" r="12" stroke="currentColor" strokeWidth="1.7"/><path d="m21 10-3 8-8 4 3-8 8-4Z" fill="currentColor" stroke="currentColor" strokeLinejoin="round"/><path d="M16 3v3m0 20v3M3 16h3m20 0h3" stroke="currentColor" strokeWidth="1.5"/></svg></span><span>Wander<span>Whiz</span><small>EXPLORE YOUR WAY</small></span></Link><button className="ww-menu" aria-label={open?'Close navigation':'Open navigation'} aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'×':'☰'}</button><nav aria-label="Main navigation" className={'ww-nav-links '+(open?'ww-nav-open':'')}>{items.map(([to,label])=><NavLink key={to} end={to==='/'} to={to} onClick={()=>setOpen(false)}>{label}</NavLink>)}</nav></div></header>;
}
