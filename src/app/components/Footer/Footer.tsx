import React from 'react';
import {Link} from 'react-router-dom';
import '../../../wander.css';

export default function Footer(){
 return <footer className="ww-footer ww-footer-redesign"><div className="ww-shell ww-footer-content">
  <div className="ww-footer-main">
   <div className="ww-footer-brand">
    <strong>✦ WanderWhiz</strong>
    <p>A little travel planner, in beta.</p>
   </div>
   <nav aria-label="Footer navigation" className="ww-footer-sources">
    <Link to="/attractions">Explore</Link><Link to="/trip">My Trip</Link><Link to="/help">Quick start</Link>
   </nav>
  </div>
  <div className="ww-footer-bottom">
   <nav aria-label="Privacy and security" className="ww-footer-sources">
    <Link to="/privacy">Data Privacy Notice</Link><a href="https://github.com/Tracy-maker/wander/blob/main/SECURITY.md">Report a security issue</a>
   </nav>
   <div className="ww-footer-sources"><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather: Open-Meteo</a><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></div>
  </div>
 </div></footer>;
}
