import {useEffect,useRef} from 'react';
import {Link,useLocation} from 'react-router-dom';

export default function SecurityReport(){
 const heading=useRef<HTMLHeadingElement>(null);
 const {key}=useLocation();
 useEffect(()=>{heading.current?.focus({preventScroll:true});},[key]);
 return <main className="ww-page ww-privacy"><div className="ww-privacy-shell">
  <header className="ww-privacy-intro">
   <span className="ww-kicker">SECURITY &amp; PRIVACY SUPPORT</span>
   <h1 ref={heading} tabIndex={-1}>Report a security issue</h1>
   <p>If you think WanderWhiz is exposing information, allowing unexpected access or behaving in an unsafe way, please tell us privately. You do not need a GitHub account.</p>
  </header>
  <div className="ww-privacy-card">
   <section aria-labelledby="ww-security-contact">
    <h2 id="ww-security-contact">Contact the maintainer privately</h2>
    <p>Use the existing project contact form on the developer’s portfolio. Start your message with “WanderWhiz security report”. The form uses Formspree to deliver messages and asks for a way to contact you. It is hosted outside WanderWhiz; please read the contact form information before submitting.</p>
    <a className="ww-control ww-link-button" data-variant="primary" href="https://yix-projects-collection.vercel.app/contact" rel="noreferrer">Open private contact form</a>
   </section>
   <section aria-labelledby="ww-security-include">
    <h2 id="ww-security-include">What to include</h2>
    <p>Describe the affected page, what you expected, what happened and the browser or device you were using. Include only a harmless example using your own test data, with sensitive details removed.</p>
    <p><strong>Do not send passwords, API keys, access tokens, session cookies, booking references, payment information or personal travel records.</strong> Do not access, modify or copy another person’s data. Please do not run high-volume or destructive tests against the live site or its providers.</p>
   </section>
   <section aria-labelledby="ww-security-next">
    <h2 id="ww-security-next">What happens next?</h2>
    <p>The maintainer can review your report and follow up through your chosen contact details. There is no guaranteed response time. If your concern is about your own saved data, see the existing privacy controls for export, correction and removal.</p>
    <Link className="ww-control ww-link-button" data-variant="secondary" to="/privacy">Data Privacy Notice</Link>
   </section>
  </div>
 </div></main>;
}
