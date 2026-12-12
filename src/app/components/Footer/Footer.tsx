import React from 'react';
import {Link} from 'react-router-dom';
import '../../../wander.css';

export default function Footer(){
 return <footer className="ww-footer ww-footer-redesign"><div className="ww-shell ww-footer-content">
  <div className="ww-footer-main">
   <div className="ww-footer-brand">
    <strong>✦ WanderWhiz</strong>
    <p>A travel planner in beta.</p>
    <p>Live data and Pip may be unavailable.</p>
    <p><span className="ww-footer-sources"><a href="https://github.com/Tracy-maker/wander/issues">Feedback on GitHub (public)</a><a href="https://github.com/Tracy-maker/wander/blob/main/SECURITY.md">Security reporting</a></span></p>
   </div>
   <nav aria-label="Footer navigation" className="ww-footer-links">
    <div><strong>Explore</strong><ul><li><Link to="/attractions">Explore</Link></li><li><Link to="/weather">Weather</Link></li><li><Link to="/events">Events</Link></li></ul></div>
    <div><strong>Plan</strong><ul><li><Link to="/time">World clock</Link></li><li><Link to="/trip">My trip</Link></li><li><Link to="/help">Quick start</Link></li></ul></div>
   </nav>
  </div>
  <div className="ww-footer-bottom">
   <p>Check local conditions and opening hours before you go.</p>
   <div className="ww-footer-sources"><Link to="/privacy">Privacy &amp; your data</Link><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data: Open-Meteo</a><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></div>
  </div>
 </div></footer>;
}
