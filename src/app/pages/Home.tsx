import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {itinerariesChanged,itineraryKey,readItineraries} from '../../utils/pipItinerary.mjs';
import home from '../../assets/Home.jpg';
import '../../wander.css';
import './home-start.css';

const features=[
 {to:'/weather',icon:'☀',label:'01',title:'Weather',text:'Forecasts & packing',tone:'sun'},
 {to:'/attractions',icon:'⌖',label:'02',title:'Explore',text:'Food, sights & places to stay',tone:'food'},
 {to:'/time',icon:'◷',label:'03',title:'World clock',text:'Your favorite cities',tone:'time'},
 {to:'/events',icon:'✦',label:'04',title:'Events',text:'See what’s on',tone:'sun'},
 {to:'/currency',icon:'↔',label:'05',title:'Currency',text:'Check exchange rates',tone:'time'}
];

export default function Home(){
 const [trips,setTrips]=useState(readItineraries);
 useEffect(()=>{
  const refresh=(event:Event)=>{
   if(event instanceof StorageEvent&&event.key!==null&&event.key!==itineraryKey)return;
   setTrips(readItineraries());
  };
  window.addEventListener(itinerariesChanged,refresh);
  window.addEventListener('storage',refresh);
  return ()=>{
   window.removeEventListener(itinerariesChanged,refresh);
   window.removeEventListener('storage',refresh);
  };
 },[]);
 const returning=trips.length>0;
 const nextTrip=trips.length===1?'/trip/pip/'+encodeURIComponent(trips[0].id):'/trip';
 return <main className="ww-page ww-home"><div className="ww-shell">
  <section className="ww-home-hero" style={{backgroundImage:'linear-gradient(90deg,rgba(14,54,56,.91) 0%,rgba(14,54,56,.55) 55%,rgba(14,54,56,.1)),url('+home+')'}}>
   <div><span className="ww-kicker">YOUR LITTLE TRAVEL COMPANION</span><h1>Go a little<br/>further.</h1>
    <p>{returning?'Pick up a saved trip or find something new to do.':'Find places you like and turn them into a day-by-day trip. No account needed.'}</p>
    <Link className="ww-hero-button ww-home-trip-entry" to={returning?nextTrip:'/trip#trip-starter'}>
     {trips.length===1?'Open my saved trip':returning?'Open my trips':'Make a trip'} <span aria-hidden="true">→</span>
    </Link>
    <div className="ww-home-actions">
     <Link className="ww-home-quick-start" to="/attractions">Start exploring</Link>
     <Link className="ww-home-quick-start" to="/help">Quick start guide</Link>
    </div>
   </div><div className="ww-hero-tag"><span>✦</span> Made for curious minds.</div>
  </section>
  <div className="ww-section-head"><div><span className="ww-kicker">YOUR TRAVEL TOOLKIT</span><h2>Where to next?</h2></div><p>Save places, plan each day on a map, track spending, and look back on your trip.</p></div>
  <div className="ww-feature-grid ww-feature-strip" aria-label="Travel tools">
   {features.map(f=><Link className={'ww-feature ww-feature-'+f.tone} to={f.to} key={f.to}><span className="ww-feature-icon" aria-hidden="true">{f.icon}</span><span className="ww-kicker">{f.label}</span><h3>{f.title}</h3><p>{f.text}</p><b aria-hidden="true">→</b></Link>)}
  </div><p className="ww-strip-hint">Swipe to see all five tools →</p>
 </div></main>;
}
