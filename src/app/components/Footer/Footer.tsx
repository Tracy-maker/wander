import {useEffect,useRef} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {releaseLabel} from '../../release';
import './footer.css';

export default function Footer(){
 const dialog=useRef<HTMLDialogElement>(null);
 const opener=useRef<HTMLButtonElement>(null);
 const closeButton=useRef<HTMLButtonElement>(null);
 const openedFromLegacy=useRef(false);
 const location=useLocation(),navigate=useNavigate();
 const legacyAbout=location.pathname==='/help'&&location.hash==='#about-wanderwhiz';

 function openAbout(){
  if(!dialog.current||dialog.current.open)return;
  dialog.current.showModal();
  closeButton.current?.focus({preventScroll:true});
 }
 useEffect(()=>{
  if(legacyAbout){openedFromLegacy.current=true;openAbout();}
  else if(openedFromLegacy.current){openedFromLegacy.current=false;dialog.current?.close();}
 },[legacyAbout]);
 function onAboutClose(){
  if(openedFromLegacy.current&&legacyAbout){
   openedFromLegacy.current=false;
   navigate({pathname:location.pathname,search:location.search,hash:''},{replace:true,preventScrollReset:true});
   return;
  }
  opener.current?.focus({preventScroll:true});
 }

 return <><footer className="ww-footer ww-site-footer">
  <div className="ww-shell">
   <div className="ww-site-footer-main">
    <div className="ww-site-footer-brand">
     <strong><span aria-hidden="true">✦ </span>WanderWhiz</strong>
     <p className="ww-footer-tagline"><span className="ww-footer-tagline-long">Plan your days and keep track of what you spend.</span><span className="ww-footer-tagline-short">Plan trips and track spending.</span></p>
    </div>
    <div><nav aria-label="Travel tools">
     <strong aria-hidden="true">Travel tools</strong>
     <Link to="/attractions">Explore</Link>
     <Link to="/trip">My Trip</Link>
    </nav>
    <nav aria-label="Travel information">
     <strong aria-hidden="true">Travel information</strong>
     <Link to="/data-sources">Data Sources</Link>
     <Link to="/price-transparency">Price Transparency</Link>
     <Link to="/terms">Terms of Use</Link>
    </nav></div>
    <nav aria-label="Help and policies">
     <strong aria-hidden="true">Help &amp; policies</strong>
     <Link to="/help">User Guide</Link>
     <button ref={opener} type="button" className="ww-site-footer-about" aria-haspopup="dialog" aria-controls="ww-about-dialog" onClick={openAbout}>About WanderWhiz</button>
     <Link to="/privacy">Data Privacy Notice</Link>
     <Link to="/security">Report a security issue</Link>
    </nav>
   </div>
   <div className="ww-site-footer-meta">
    <p>© {new Date().getFullYear()} WanderWhiz. All rights reserved.</p>
    <div className="ww-site-footer-credits">
     <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather: Open-Meteo</a>
     <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">Location data: GeoNames</a>
     <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
    </div>
    <span className="ww-site-footer-version">{releaseLabel}</span>
   </div>
   <div className="mt-2"><p><small>Free data sources may have gaps. If results don’t load, try again later.</small></p></div>
  </div>
 </footer>
 <dialog ref={dialog} id="ww-about-dialog" className="ww-about-dialog" aria-labelledby="ww-about-title" onClose={onAboutClose}
  onClick={event=>{if(event.target===event.currentTarget)event.currentTarget.close();}}>
  <div className="ww-about-inner">
   <span className="ww-about-kicker" aria-hidden="true">✦ WanderWhiz</span>
   <h2 id="ww-about-title">About WanderWhiz</h2>
   <button ref={closeButton} type="button" className="ww-about-close" aria-label="Close About WanderWhiz" onClick={()=>dialog.current?.close()}>×</button>
   <p>WanderWhiz started with a familiar problem: places worth visiting were scattered across maps, listings and notes. Figuring out what would fit into one day took longer than it should.</p>
   <p>Save the places you like, make a plan and track what you spend. No account needed to start.</p>
   <p>More features are in the works. Stay tuned.</p>
   <a className="ww-about-case-study" href="https://yix-projects-collection.vercel.app/projects#project-wander" aria-label="RZ portfolio: WanderWhiz case study">
    <span className="ww-about-rz" aria-hidden="true">RZ</span>
    <span><strong>RZ portfolio</strong><span>WanderWhiz case study</span></span>
    <span aria-hidden="true">↗</span>
   </a>
  </div>
 </dialog></>;
}
