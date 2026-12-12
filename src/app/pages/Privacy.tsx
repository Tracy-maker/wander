import React from 'react';
import {Link} from 'react-router-dom';
import LocalUsagePreferences from '../components/LocalUsagePreferences';

export default function Privacy(){
 return <main className="ww-page"><div className="ww-shell">
  <header className="ww-heading"><div><span className="ww-kicker">YOUR CHOICE</span><h1>Data Privacy Notice</h1><p>You can plan a trip without an account. Signing in does not upload your trips or spending.</p></div></header>
  <section className="ww-panel" aria-labelledby="ww-private-copy">
   <h2 id="ww-private-copy">What gets backed up?</h2>
   <p>Only when you choose to back up, we save a copy of your itineraries, favorites, budgets, expenses and trip notes to your account. We don’t include Pip chats, passwords, your live location or other browser data.</p>
   <p>When you ask Pip a question, your message and recent conversation can be sent to the AI services that answer it. That’s separate from backup. Please don’t put passport, booking, or payment details in Pip or your trip notes.</p>
   {process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'&&<p>The private cloud workspace is optional. Use My Trip to review records before copying them. Live updates are off unless you turn them on in the workspace. They pause for conflicting edits or a deletion that needs review.</p>}
  </section>
  <section className="ww-panel" aria-labelledby="ww-private-access">
   <h2 id="ww-private-access">Can other travellers see my backup?</h2>
   <p>No. A backup isn’t public or shared with other WanderWhiz users. It’s stored with Google Firebase and tied to the account whose email you verified.</p>
   <p>On a shared device, signing out doesn’t remove copies already saved in that browser. Only restore a backup on a device you trust.</p>
  </section>
  <section className="ww-panel" aria-labelledby="ww-private-control">
   <h2 id="ww-private-control">How do I remove a copy?</h2>
   <p>In My Trip, choose <strong>Delete cloud backup</strong> to remove that online copy. This leaves your device copy and any trips you backed up separately. Clearing the site’s browser data removes the copies on that device, not copies in your account.</p>
   {process.env.REACT_APP_TRIP_WORKSPACE_ENABLED==='true'&&<p>In Manage account data, you can remove your WanderWhiz cloud copies or remove your account after confirming with your password. This does not erase travel files on devices you used.</p>}
   <Link className="ww-link-button" to="/trip#trip-sync">Open My Trip</Link>
  </section>
  <LocalUsagePreferences/>
 </div></main>;
}
