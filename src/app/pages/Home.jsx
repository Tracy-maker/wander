import React from 'react';
import {Link} from 'react-router-dom';
import home from '../../assets/Home.jpg';
import '../../wander.css';
const features=[
 {to:'/weather',icon:'☀',label:'01',title:'Weather',text:'Forecasts & packing',tone:'sun'},
 {to:'/attractions?view=food',icon:'♨',label:'02',title:'Food',text:'Find your next bite',tone:'food'},
 {to:'/attractions',icon:'⌖',label:'03',title:'Explore',text:'Food, sights & places to stay',tone:'food'},
 {to:'/time',icon:'◷',label:'04',title:'World clock',text:'Your favorite cities',tone:'time'},
 {to:'/events',icon:'✦',label:'05',title:'Events',text:'See what’s on',tone:'sun'},
 {to:'/trip',icon:'♡',label:'06',title:'My trip',text:'Save, plan & budget',tone:'time'}
];
export default function Home(){return <main className="ww-page ww-home"><div className="ww-shell"><section className="ww-home-hero" style={{backgroundImage:'linear-gradient(90deg,rgba(14,54,56,.91) 0%,rgba(14,54,56,.55) 55%,rgba(14,54,56,.1)),url('+home+')'}}><div><span className="ww-kicker">YOUR LITTLE TRAVEL COMPANION</span><h1>Go a little<br/>further.</h1><p>Somewhere new, something delicious, another sunrise. WanderWhiz helps you explore the world, one little adventure at a time.</p><div className="ww-home-actions">
 <Link className="ww-hero-button" to="/attractions">Start exploring <span aria-hidden="true">→</span></Link>
 <Link className="ww-home-quick-start" to="/help">Quick start guide</Link>
 </div></div><div className="ww-hero-tag"><span>✦</span> Made for curious minds.</div></section><div className="ww-section-head"><div><span className="ww-kicker">YOUR TRAVEL TOOLKIT</span><h2>Where to next?</h2></div><p>Choose your next adventure.</p></div><div className="ww-feature-grid ww-feature-strip" aria-label="Travel tools">{features.map(f=><Link className={'ww-feature ww-feature-'+f.tone} to={f.to} key={f.to}><span className="ww-feature-icon" aria-hidden="true">{f.icon}</span><span className="ww-kicker">{f.label}</span><h3>{f.title}</h3><p>{f.text}</p><b aria-hidden="true">→</b></Link>)}</div><p className="ww-strip-hint">Swipe to explore all six tools →</p><section className="ww-panel ww-home-note"><span aria-hidden="true">✦</span><div><h2>Meet Pip, your pocket-sized pal.</h2><p>Explore destinations, plan your trip and find practical travel tips.</p></div><button className="ww-hero-button" onClick={()=>window.dispatchEvent(new Event("pip-open"))}>Meet your travel buddy</button></section></div></main>;}
