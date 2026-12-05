import React from 'react';
import {Link} from 'react-router-dom';
import '../../../wander.css';
export default function Footer(){return <footer className="ww-footer"><div className="ww-shell ww-footer-inner"><div><strong>✦ WanderWhiz</strong><p>Small adventures. A whole wide world.</p></div><nav aria-label="Footer navigation"><Link to="/weather">Weather</Link><Link to="/maps">Food</Link><Link to="/attractions">Things to do</Link><Link to="/events">Events</Link><Link to="/time">World clock</Link><Link to="/trip">My trip</Link></nav><small>Travel information is indicative. Verify local conditions and opening hours.</small></div></footer>;}
