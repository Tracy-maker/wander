import React from 'react';
import {Link} from 'react-router-dom';
import ClearDeviceTravel from '../components/ClearDeviceTravel';
import LocalUsagePreferences from '../components/LocalUsagePreferences';
import './privacy.css';

export default function Privacy(){
 return <main className="ww-page ww-privacy"><div className="ww-privacy-shell">
  <header className="ww-privacy-intro">
   <span className="ww-kicker">YOUR DATA</span>
   <h1>Data Privacy Notice</h1>
   <p>You can plan without an account. Signing in does not upload your trips or spending.</p>
  </header>
  <div className="ww-privacy-card">
   <section aria-labelledby="ww-private-copy">
    <h2 id="ww-private-copy">What stays on this device?</h2>
    <p>Your plans, favorites, budgets, expenses and notes stay in this browser unless you choose to back them up. On a shared device, signing out doesn’t remove the copies already saved in that browser.</p>
   </section>
   <section aria-labelledby="ww-private-access">
    <h2 id="ww-private-access">What goes online?</h2>
    <p><strong>Backups.</strong> If you choose to back up, a copy is stored with Google Firebase and tied to your email-verified account. Other WanderWhiz users can’t see it. We don’t include Pip chats, passwords, your live location or other browser data in backups.</p>
    <p><strong>Messages to Pip.</strong> Your message and recent conversation can be sent to the AI services that answer it. This is separate from backups. Leave passport, booking and payment details out of chats and trip notes.</p>
    {process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'&&<p>The private cloud workspace is optional. Live updates are off until you turn them on. They pause if changes conflict or a deletion needs review.</p>}
   </section>
   <section aria-labelledby="ww-private-control">
    <h2 id="ww-private-control">How do I remove a copy?</h2>
    <p>In My Trip, choose <strong>Delete cloud backup</strong> to remove that online copy. It leaves your device copy and separately backed-up trips in place. Clearing this site’s browser data removes the copies on that device, not copies in your account.</p>
    {process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'&&<p>In Manage account data, you can delete WanderWhiz cloud copies or remove your account after confirming with your password. This does not erase travel files on devices you used.</p>}
    <Link className="ww-link-button" to="/trip#trip-sync">Open My Trip</Link>
    <ClearDeviceTravel/>
   </section>
  </div>
  <div className="ww-privacy-preferences"><LocalUsagePreferences/></div>
 </div></main>;
}
