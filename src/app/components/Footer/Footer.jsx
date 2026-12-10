import React from 'react';
import {Link} from 'react-router-dom';
import '../../../wander.css';

export default function Footer(){
 return <footer className="ww-footer ww-footer-redesign"><div className="ww-shell ww-footer-content">
  <div className="ww-footer-main">
   <div className="ww-footer-brand"><strong>✦ WanderWhiz</strong><p>Small adventures. A whole wide world.</p></div>
   <nav aria-label="Footer navigation" className="ww-footer-links">
    <div><strong>Explore</strong><ul><li><Link to="/weather">Weather</Link></li><li><Link to="/maps">Food</Link></li><li><Link to="/attractions">Things to do</Link></li><li><Link to="/events">Events</Link></li></ul></div>
    <div><strong>Plan</strong><ul><li><Link to="/time">World clock</Link></li><li><Link to="/trip">My trip</Link></li><li><Link to="/help">Quick start</Link></li></ul></div>
   </nav>
  </div>
  <div className="ww-footer-bottom">
   <p>Travel information is a guide. Check local conditions and opening hours.</p>
   <div className="ww-footer-sources"><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data: Open-Meteo</a><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></div>
  </div>
 </div></footer>;
}
