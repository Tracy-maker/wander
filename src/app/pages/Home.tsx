import {Link} from 'react-router-dom';
import {readItineraries} from '../../utils/pipItinerary.mjs';
import {FiArrowRight,FiBookmark,FiCalendar,FiMapPin,FiBookOpen,FiSun,FiCompass,FiClock,FiRepeat} from 'react-icons/fi';
import home from '../../assets/Home.webp';
import '../../wander.css';
import './home-start.css';

const features=[
 {to:'/weather',Icon:FiSun,label:'01',title:'Weather',text:'Forecasts & packing',tone:'weather'},
 {to:'/attractions',Icon:FiCompass,label:'02',title:'Explore',text:'Food, sights & places to stay',tone:'explore'},
 {to:'/time',Icon:FiClock,label:'03',title:'World clock',text:'Your favorite cities',tone:'clock'},
 {to:'/events',Icon:FiCalendar,label:'04',title:'Events',text:'See what’s on',tone:'events'},
 {to:'/currency',Icon:FiRepeat,label:'05',title:'Currency',text:'Check exchange rates',tone:'currency'}
];

export default function Home(){
 const hasTrips=readItineraries().length>0;
 return <main className="ww-page ww-home"><div className="ww-shell">
  <section className="ww-home-hero" style={{backgroundImage:'linear-gradient(90deg,rgba(14,54,56,.91) 0%,rgba(14,54,56,.55) 55%,rgba(14,54,56,.1)),url('+home+')'}}>
   <div><span className="ww-kicker">YOUR LITTLE TRAVEL COMPANION</span><h1>Go a little<br/>further.</h1>
    <p>A slow morning, a side street, a view worth the detour. See where your curiosity takes you.</p>
    <div className="ww-home-actions">
     <Link className="ww-hero-button" to="/attractions">Start Exploring <span aria-hidden="true">→</span></Link>
     <Link className="ww-home-quick-start" to="/help">Quick Start</Link>
    </div>
   </div><div className="ww-hero-tag"><span>✦</span> Made for curious minds.</div>
  </section>
  <section className="ww-home-trip" aria-labelledby="ww-home-trip-title">
   <div className="ww-home-trip-copy">
    <span className="ww-home-trip-label"><FiCalendar aria-hidden="true"/> My Trip</span>
    <h2 id="ww-home-trip-title">See what fits in a day.</h2>
    <p>Turn the places you want to visit into a day-by-day plan you can open on the go. No saved places yet? Start with a city.</p>
    <Link to={hasTrips?"/trip#trip-plans":"/trip#trip-starter"} className="ww-home-trip-link">{hasTrips?"Open My Trip":"Plan your first day"} <FiArrowRight aria-hidden="true"/></Link>
    <small>No account needed to plan.</small>
   </div>
   <figure className="ww-home-trip-example">
    <figcaption><span className="ww-kicker">EXAMPLE ITINERARY</span><strong>A day in Sydney</strong></figcaption>
    <ol>
     <li><span className="ww-home-step-icon"><FiBookmark aria-hidden="true"/></span><div><strong>Save places</strong><span>Circular Quay and the Botanic Garden.</span></div></li>
     <li><span className="ww-home-step-icon"><FiMapPin aria-hidden="true"/></span><div><strong>Plan each day</strong><span>See the two stops together and put them on Day 1.</span></div></li>
     <li><span className="ww-home-step-icon"><FiBookOpen aria-hidden="true"/></span><div><strong>Track your trip</strong><span>Log lunch and write a short note.</span></div></li>
    </ol>
    <Link to="/trip/pip/preview" className="ww-home-example-link">See the sample plan <FiArrowRight aria-hidden="true"/></Link>
   </figure>
  </section>
  <div className="ww-section-head ww-home-tool-head"><div><span className="ww-kicker">TRAVEL TOOLS</span><h2>Useful along the way</h2></div><p>Find places to go, check the weather, and get ready for the day.</p></div>
  <div className="ww-feature-grid ww-feature-strip" aria-label="Travel tools">
   {features.map(f=><Link className={'ww-feature ww-feature-'+f.tone} to={f.to} key={f.to}><span className="ww-feature-icon" aria-hidden="true"><f.Icon focusable="false"/></span><span className="ww-kicker">{f.label}</span><h3>{f.title}</h3><p>{f.text}</p><b aria-hidden="true">→</b></Link>)}
  </div>
 </div></main>;
}
