import {AGENDA_LABEL,AGENDA_PATH} from '../../utils/agendaNavigation';
import {Link} from 'react-router-dom';
import {useEffect,useRef} from 'react';
import {readItineraries} from '../../utils/pipItinerary.mjs';
import {FiArrowRight,FiBookmark,FiCalendar,FiMapPin,FiBookOpen,FiSun,FiCompass,FiClock,FiRepeat,FiShuffle,FiMap} from 'react-icons/fi';
import home from '../../assets/Home.webp';
import '../../wander.css';
import './home-start.css';
import './home-cinema.css';

const features=[
 {to:'/weather',Icon:FiSun,label:'01',title:'Weather',text:'Forecasts, what to wear & pack',tone:'weather'},
 {to:'/attractions',Icon:FiCompass,label:'02',title:'Explore',text:'Food, sights & places to stay',tone:'explore'},
 {to:'/time',Icon:FiClock,label:'03',title:'World clock',text:'Your favorite cities',tone:'clock'},
 {to:AGENDA_PATH,Icon:FiCalendar,label:'04',title:AGENDA_LABEL,text:'Find events and holidays',tone:'events'},
 {to:'/currency',Icon:FiRepeat,label:'05',title:'Currency',text:'Check exchange rates',tone:'currency'},
 {to:'/trip',Icon:FiMap,label:'06',title:'My Trip',text:'Plan, try What If & track spending',tone:'trip'}
];

const scenes=[
 {id:'discover',chapter:'01 · DISCOVER',title:'Save the places you love.',description:'A quiet café, a hidden garden, a place to stay. Explore a new city, then keep everything that catches your eye together in Favorites.',src:'/guide/willowmere-explore-integrated.webp',alt:'A traveler studies a village map under a willow tree, beside markets, an inn and a railway stop',links:[{to:'/attractions',label:'Explore places'}]},
 {id:'plan',chapter:'02 · PLAN',title:'Make every day your own.',description:'Choose your destination and dates, then bring your saved places together on a daily map. Plan yourself, or let Pip help you make a draft.',src:'/guide/island-scene-my-trip-integrated.webp',alt:'A traveler relaxes on a bench beside a cottage and a travel journal overlooking a quiet cove',links:[{to:'/trip#trip-starter',label:'Build a trip'},{to:'/trip/pip/preview',label:'View a draft'}]},
 {id:'adapt',chapter:'03 · ADAPT',title:'What if the day changes?',description:'Rain, a late start or a little less walking? Try What If to compare a different plan while keeping your original safe.',src:'/guide/what-if-bad-weather-bench.webp',alt:'A traveler sits on a station bench with a map while the weather changes outside',links:[{to:'/help?tool=what-if',label:'Discover What If'}]},
 {id:'along',chapter:'04 · ALONG THE WAY',title:'Enjoy the journey, not just the plan.',description:'See what is happening locally, check the forecast and keep track of your spending as you go. WanderWhiz brings the little details together.',src:'/guide/island-scene-agenda-integrated.webp',alt:'Lanterns and a music stage at an evening market; the traveler holds an event programme',links:[{to:AGENDA_PATH,label:'Find an event'},{to:'/weather',label:'Check weather'},{to:'/currency',label:'Check currency'}]}
];

export default function Home(){
 const hasTrips=readItineraries().length>0;
 const page=useRef<HTMLElement>(null);
 const hero=useRef<HTMLElement>(null);
 useEffect(()=>{
  const root=page.current,cover=hero.current,media=window.matchMedia('(prefers-reduced-motion: reduce)');
  if(!root||!cover)return;
  const rows=Array.from(root.querySelectorAll<HTMLElement>('[data-cinema-row]'));
  let frame:number|null=null;
  const clamp=(n:number)=>Math.max(0,Math.min(1,n));
  function paint(){
   frame=null;
   if(media.matches){cover!.style.removeProperty('--retreat');rows.forEach(row=>row.style.removeProperty('--arrival'));return;}
   // Layout stays in normal document flow; only the drawn cover and lettering move.
   const progress=clamp(window.scrollY/Math.max(1,cover!.offsetHeight*.8));
   const positions=rows.map(row=>clamp((innerHeight-row.getBoundingClientRect().top)/(innerHeight*.43)));
   cover!.style.setProperty('--retreat',String(progress));
   rows.forEach((row,index)=>row.style.setProperty('--arrival',String(positions[index])));
  }
  const requestPaint=()=>{if(frame===null)frame=requestAnimationFrame(paint);};
  requestPaint();
  window.addEventListener('scroll',requestPaint,{passive:true});
  window.addEventListener('resize',requestPaint);
  media.addEventListener('change',requestPaint);
  return ()=>{if(frame!==null)cancelAnimationFrame(frame);window.removeEventListener('scroll',requestPaint);window.removeEventListener('resize',requestPaint);media.removeEventListener('change',requestPaint);};
 },[]);
 return <main ref={page} className="ww-page ww-home"><div className="ww-shell">
  <section ref={hero} className="ww-home-hero">
   <div><span className="ww-kicker">YOUR LITTLE TRAVEL COMPANION</span><h1>Go a little<br/>further.</h1>
    <p>Find places you love and plan a trip that can change with you.</p>
    <div className="ww-home-actions">
     <Link className="ww-hero-button" to="/attractions">Start Exploring <span aria-hidden="true">→</span></Link>
     <Link className="ww-home-quick-start" to="/help">Quick Start</Link>
    </div>
   </div><div className="ww-hero-tag"><span>✦</span> Made for curious minds.</div>
   <img className="ww-home-hero-art" src={home} alt="" aria-hidden="true" loading="eager"/>
   <span className="ww-home-down" aria-hidden="true">SCROLL TO EXPLORE ↓</span>
  </section>
  <section className="ww-home-trip" aria-labelledby="ww-home-trip-title" data-cinema-row>
   <div className="ww-home-trip-copy" data-cinema-left>
    <span className="ww-home-trip-label"><FiCalendar aria-hidden="true"/> My Trip</span>
    <h2 id="ww-home-trip-title">Plan your trip.</h2>
    <p>Save places you like, build each day, and try a different plan before changing the original. Open your daily map when you go.</p>
    <Link to={hasTrips?"/trip#trip-plans":"/trip#trip-starter"} className="ww-home-trip-link">{hasTrips?"Open My Trip":"Plan your first trip"} <FiArrowRight aria-hidden="true"/></Link>
    <small>No account needed to plan.</small>
   </div>
   <figure className="ww-home-trip-example" data-cinema-right>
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
  <section className="ww-home-reel" id="home-travel-story" aria-label="A journey through WanderWhiz">
   {scenes.map((scene,i)=><article className="ww-home-scene" id={'home-scene-'+scene.id} key={scene.id}>
    <div className="ww-home-scene-art"><img src={scene.src} alt={scene.alt} width={1200} height={800} loading="lazy" decoding="async"/><span className="ww-home-scene-number" aria-hidden="true">{String(i+1).padStart(2,'0')}</span></div>
    <div className="ww-home-scene-caption" data-cinema-row>
     <div data-cinema-left><span className="ww-kicker">{scene.chapter}</span><h2>{scene.title}</h2></div>
     <div data-cinema-right><p>{scene.description}</p><div className="ww-home-example-actions">{scene.links.map(link=><Link key={link.to} to={link.to} className="ww-home-trip-link">{link.label} <FiArrowRight aria-hidden="true"/></Link>)}</div></div>
    </div>
   </article>)}
  </section>
  <div className="ww-section-head ww-home-tool-head" data-cinema-row><div data-cinema-left><span className="ww-kicker">TRAVEL TOOLS</span><h2>Useful along the way</h2></div><p data-cinema-right>Find places to go, check the weather, and get ready for the day.</p></div>
  <div className="ww-feature-grid ww-feature-strip" role="region" tabIndex={0} aria-label="Travel tools">
   {features.map(f=><Link className={'ww-feature ww-feature-'+f.tone} to={f.to} key={f.to}><span className="ww-feature-icon" aria-hidden="true"><f.Icon focusable="false"/></span><span className="ww-kicker">{f.label}</span><h3>{f.title}</h3><p>{f.text}</p><b aria-hidden="true">→</b></Link>)}
  </div>
 </div></main>;
}
