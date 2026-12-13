import {Link} from 'react-router-dom';
import {releaseVersion} from '../../release';
import './footer.css';

export default function Footer(){
 return <footer className="ww-footer ww-site-footer">
  <div className="ww-shell">
   <div className="ww-site-footer-main">
    <div className="ww-site-footer-brand">
     <strong><span aria-hidden="true">✦ </span>WanderWhiz</strong>
     <p>Plan your days and keep track of what you spend.</p>
    </div>
    <nav aria-label="Travel tools">
     <strong aria-hidden="true">Travel tools</strong>
     <Link to="/attractions">Explore</Link>
     <Link to="/trip">My Trip</Link>
    </nav>
    <nav aria-label="Help and policies">
     <strong aria-hidden="true">Help &amp; policies</strong>
     <Link to="/help">Quick start</Link>
     <Link to="/privacy">Data Privacy Notice</Link>
     <a href="https://github.com/Tracy-maker/wander/blob/main/SECURITY.md">Report a security issue</a>
    </nav>
   </div>
   <div className="ww-site-footer-meta">
    <p>© {new Date().getFullYear()} WanderWhiz <span aria-hidden="true">·</span> <a href="https://yix-projects-collection.vercel.app/projects#project-wander" aria-label="RZ portfolio: WanderWhiz case study">RZ</a></p>
    <div className="ww-site-footer-credits">
     <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather: Open-Meteo</a>
     <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
    </div>
    <span className="ww-site-footer-version">v{releaseVersion}</span>
   </div>
  </div>
 </footer>;
}
