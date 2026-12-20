import {AGENDA_LABEL,AGENDA_PATH} from '../../utils/agendaNavigation';
import {Link} from 'react-router-dom';
import {readItineraries} from '../../utils/pipItinerary.mjs';
import {FiArrowRight,FiBookmark,FiCalendar,FiMapPin,FiBookOpen,FiSun,FiCompass,FiClock,FiRepeat,FiShuffle,FiMap} from 'react-icons/fi';
import home from '../../assets/Home.webp';
import '../../wander.css';
import './home-start.css';

const features=[
 {to:'/weather',Icon:FiSun,label:'01',title:'Weather',text:'Forecasts, what to wear & pack',tone:'weather'},
 {to:'/attractions',Icon:FiCompass,label:'02',title:'Explore',text:'Food, sights & places to stay',tone:'explore'},
 {to:'/time',Icon:FiClock,label:'03',title:'World clock',text:'Your favorite cities',tone:'clock'},
 {to:AGENDA_PATH,Icon:FiCalendar,label:'04',title:AGENDA_LABEL,text:'Find events and holidays',tone:'events'},
 {to:'/currency',Icon:FiRepeat,label:'05',title:'Currency',text:'Check exchange rates',tone:'currency'},
 {to:'/trip',Icon:FiMap,label:'06',title:'My Trip',text:'Plan, try What If & track spending',tone:'trip'}
];

export default function Home(){
 const hasTrips=readItineraries().length>0;
 return <main className="ww-page ww-home"><div className="ww-shell">
  <section className="ww-home-hero">
   <div><span className="ww-kicker">YOUR LITTLE TRAVEL COMPANION</span><h1>Go a little<br/>further.</h1>
    <p>Find places you love and plan a trip that can change with you.</p>
    <div className="ww-home-actions">
     <Link className="ww-hero-button" to="/attractions">Start Exploring <span aria-hidden="true">→</span></Link>
     <Link className="ww-home-quick-start" to="/help">Quick Start</Link>
    </div>
   </div><div className="ww-hero-tag"><span>✦</span> Made for curious minds.</div>
   <img className="ww-home-hero-art" src={home} alt="" aria-hidden="true" loading="eager"/>
  </section>
  <section className="ww-home-trip" aria-labelledby="ww-home-trip-title">
   <div className="ww-home-trip-copy">
    <span className="ww-home-trip-label"><FiCalendar aria-hidden="true"/> My Trip</span>
    <h2 id="ww-home-trip-title">Plan your trip.</h2>
    <p>Save places you like, build each day, and try a different plan before changing the original. Open your daily map when you go.</p>
    <Link to={hasTrips?"/trip#trip-plans":"/trip#trip-starter"} className="ww-home-trip-link">{hasTrips?"Open My Trip":"Plan your first trip"} <FiArrowRight aria-hidden="true"/></Link>
    <small>No account needed to plan.</small>
   </div>
   <figure className="ww-home-trip-example">
    <figcaption><span className="ww-kicker">EXAMPLE ITINERARY</span><strong>Plan a Melbourne trip</strong></figcaption>
    <ol>
     <li><span className="ww-home-step-icon"><FiBookmark aria-hidden="true"/></span><div><strong>Save places</strong><span>Find Federation Square and the National Gallery of Victoria in Explore.</span></div></li>
     <li><span className="ww-home-step-icon"><FiMapPin aria-hidden="true"/></span><div><strong>Plan each day</strong><span>Group nearby places across your trip.</span></div></li>
     <li><span className="ww-home-step-icon"><FiShuffle aria-hidden="true"/></span><div><strong>Try What If</strong><span>Bad weather or a late start? Compare a new plan before you change your day.</span></div></li>
     <li><span className="ww-home-step-icon"><FiBookOpen aria-hidden="true"/></span><div><strong>Track your trip</strong><span>Open each day’s map to see where to go next.</span></div></li>
    </ol>
    <div className="ww-home-example-actions">
     <Link to="/trip/pip/preview" className="ww-home-example-link">See the sample plan <FiArrowRight aria-hidden="true"/></Link>
     <Link to="/help?tool=what-if" className="ww-home-example-link">See What If <FiArrowRight aria-hidden="true"/></Link>
    </div>
   </figure>
  </section>
  <div className="ww-section-head ww-home-tool-head"><div><span className="ww-kicker">TRAVEL TOOLS</span><h2>Useful along the way</h2></div><p>Find places to go, check the weather, and get ready for the day.</p></div>
  <div className="ww-feature-grid ww-feature-strip" role="region" tabIndex={0} aria-label="Travel tools">
   {features.map(f=><Link className={'ww-feature ww-feature-'+f.tone} to={f.to} key={f.to}><span className="ww-feature-icon" aria-hidden="true"><f.Icon focusable="false"/></span><span className="ww-kicker">{f.label}</span><h3>{f.title}</h3><p>{f.text}</p><b aria-hidden="true">→</b></Link>)}
  </div>
 </div></main>;
}
