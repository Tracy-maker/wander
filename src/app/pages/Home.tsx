import PublicArtwork from "../components/PublicArtwork";
import {Link} from 'react-router-dom';
import {useEffect,useRef} from 'react';
import type {CSSProperties} from 'react';
import {readItineraries} from '../../utils/pipItinerary.mjs';
import {FiArrowRight,FiBookmark,FiCalendar,FiMapPin,FiBookOpen,FiShuffle} from 'react-icons/fi';
import home from '../../assets/Home.webp';
import '../../wander.css';
import './home-start.css';
import './home-cinema.css';

const inspirations=['Instagram','Facebook','TikTok','Reddit','Xiaohongshu / RED','Google Maps saved pins','Travel blogs','Screenshots','Guidebooks'];
const scatter=[[-34,-13,-7],[8,16,9],[22,-16,-8],[-14,12,5],[32,-8,6],[-22,10,-5],[26,19,8],[-8,-15,-7],[20,-10,5]];

const scenes=[
 {id:'discover',chapter:'DISCOVER',title:'Remember that place you wanted to visit?',description:'You saw it somewhere last night, wanted to go, and almost forgot where it was. Save it here. It might just become your favourite part of the trip.',src:'/guide/home-photo/discover.webp',alt:'A traveler photographs a koala resting high in a eucalyptus tree from the forest path with Pip nearby',links:[{to:'/attractions',label:'Find somewhere new'}]},
 {id:'plan',chapter:'PLAN',title:'Wake up somewhere new.',description:'Where would you like to go first? Take a look at your saved places, make a loose plan, and leave a little time for whatever you discover along the way.',src:'/guide/home-photo/plan.webp',alt:'A traveler looks out over the bay, holding a pen in his left hand above a black notebook, with Pip nearby',links:[{to:'/trip#trip-starter',label:'Make a plan'}]},
 {id:'adapt',chapter:'ADAPT',title:'Stay for another coffee.',description:'Perhaps it’s raining outside, or you’re simply enjoying where you are. You don’t have to rush. See how the rest of your day could work with What If.',src:'/guide/home-photo/adapt.webp',alt:'A traveler checks a travel app on his phone in a sheltered café while rain falls over the coast with Pip nearby',links:[{to:'/help?tool=what-if',label:'See what could change'}]},
 {id:'along',chapter:'ALONG THE WAY',title:'Enjoy the journey, not just the plan.',description:'An evening market, a call home across time zones, a souvenir and a little loose change. Check local events, weather, the time back home and exchange rates, then record what you spend. It’s the little moments you’ll remember.',src:'/guide/home-photo/journey.webp',alt:'A traveler enjoys an illuminated coastal evening market with Pip nearby',links:[]}
];

export default function Home(){
 const hasTrips=readItineraries().length>0;
 const page=useRef<HTMLElement>(null);
 const hero=useRef<HTMLElement>(null);
 useEffect(()=>{
  const root=page.current,cover=hero.current,media=window.matchMedia('(prefers-reduced-motion: reduce)');
  if(!root||!cover)return;
  const rows=Array.from(root.querySelectorAll<HTMLElement>('[data-cinema-row]'));
  const finale=root.querySelector<HTMLElement>('.ww-home-finale');
  const inspiration=root.querySelector<HTMLElement>('.ww-source-cloud');
  let frame:number|null=null;
  const clamp=(n:number)=>Math.max(0,Math.min(1,n));
  function paint(){
   frame=null;
   const visible=(el:HTMLElement|null)=>{const r=el?.getBoundingClientRect();return Boolean(r&&r.top<innerHeight&&r.bottom>80);};
   root!.toggleAttribute('data-home-finale-visible',visible(finale)||visible(inspiration));
   if(media.matches){cover!.style.removeProperty('--retreat');rows.forEach(row=>row.style.removeProperty('--arrival'));return;}
   // Layout stays in normal document flow; only the drawn cover and lettering move.
   const progress=clamp(window.scrollY/Math.max(1,cover!.offsetHeight*.8));
   const positions=rows.map(row=>clamp((innerHeight-row.getBoundingClientRect().top)/(innerHeight*.72)));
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
    <span className="ww-hero-glimpse" aria-hidden="true"><span>Saved pins</span><span>Instagram ideas</span><span>Travel notes</span></span>
   </div><div className="ww-hero-tag"><span>✦</span> Made for curious minds.</div>
   <PublicArtwork className="ww-home-hero-art" src={home} assetPath="/assets/Home.webp" alt="" aria-hidden="true" loading="eager"/>
   <span className="ww-home-down" aria-hidden="true">SCROLL TO EXPLORE ↓</span>
  </section>
  <section className="ww-home-trip" aria-labelledby="ww-home-trip-title">
   <div className="ww-home-purpose">
    <span className="ww-kicker">IT ALL STARTS SOMEWHERE</span>
    <h2>From scattered ideas<br/>to one journey.</h2>
    <p>A place in a saved post. A restaurant from a friend. A pin on a map. But when it’s time to travel, where does it all fit? WanderWhiz helps you bring the places you choose together and build a day you can actually follow.</p>
    <div className="ww-source-cloud" data-cinema-row>
     <div className="ww-source-tags" aria-label="Places we find travel inspiration">
      {inspirations.map((source,i)=><span key={source} style={{'--x':scatter[i][0]+'px','--y':scatter[i][1]+'px','--angle':scatter[i][2]+'deg'} as CSSProperties}>{source}</span>)}
     </div>
     <div className="ww-inspiration-flight" data-cinema-row>
      <svg viewBox="0 0 400 112" preserveAspectRatio="none" aria-hidden="true"><path d="M26 15C113 7 224 105 374 97" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 6" strokeLinecap="round"/></svg>
      <PublicArtwork src="/guide/pip-storybook-blue.webp" width={192} height={142} alt="" aria-hidden="true" loading="lazy"/>
     </div>
     <p className="ww-inspiration-route"><strong>Meet Pip, your travel companion.</strong><br/>Saved places <span aria-hidden="true">→</span> Daily plan <span aria-hidden="true">→</span> One map</p>
    </div>
    <small>Ideas are yours to choose and add. WanderWhiz does not import your social or map accounts.</small>
   </div>
   <div className="ww-home-plan" data-cinema-row>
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
   </div>
  </section>
  <section className="ww-home-reel" id="home-travel-story" aria-label="A journey through WanderWhiz">
   {scenes.map(scene=><article className="ww-home-scene" id={'home-scene-'+scene.id} key={scene.id}>
    <div className="ww-home-scene-art" data-cinema-row><PublicArtwork src={scene.src} alt={scene.alt} width={1600} height={900} loading="lazy" decoding="async"/></div>
    <div className="ww-home-scene-caption" data-cinema-row>
     <div data-cinema-left><span className="ww-kicker">{scene.chapter}</span><h2>{scene.title}</h2></div>
     <div data-cinema-right><p>{scene.description}</p>{scene.links.length>0&&<div className="ww-home-example-actions">{scene.links.map(link=><Link key={link.to} to={link.to} className="ww-home-example-link">{link.label} <FiArrowRight aria-hidden="true"/></Link>)}</div>}</div>
    </div>
   </article>)}
  </section>
  <section className="ww-home-finale" aria-label="Ready for your journey" data-cinema-row>
   <span className="ww-kicker">THE NEXT CHAPTER IS YOURS</span>
   <h2>Where will you go?</h2>
   <p>Start with one place that makes you curious.<br/>The rest of the journey is yours.</p>
   <div className="ww-home-actions">
    <Link className="ww-hero-button" to="/attractions">Start Exploring <span aria-hidden="true">→</span></Link>
    <Link className="ww-home-quick-start" to="/help">User Guide</Link>
   </div>
  </section>
 </div></main>;
}
