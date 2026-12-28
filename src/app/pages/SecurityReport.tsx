import {useEffect,useRef} from 'react';
import {Link,useLocation} from 'react-router-dom';

export default function SecurityReport(){
 const heading=useRef<HTMLHeadingElement>(null);
 const {key}=useLocation();
 useEffect(()=>{heading.current?.focus({preventScroll:true});},[key]);
 return <main className="ww-page ww-privacy"><div className="ww-privacy-shell">
  <header className="ww-privacy-intro">
   <span className="ww-kicker">YOUR PRIVACY MATTERS</span>
   <h1 ref={heading} tabIndex={-1}>Report a security issue</h1>
   <p>Have you noticed something that could put your account, travel details or someone else’s privacy at risk? Please let us know so we can look into it.</p>
  </header>
  <div className="ww-privacy-card">
   <section aria-labelledby="ww-security-overview">
    <h2 id="ww-security-overview">Protecting your travel records</h2>
    <p>WanderWhiz separates guest and signed-in local workspaces. Your browser stores local records by default; signing in does not upload them. Optional account copies use verified email sign-in and are intended to be restricted to their owner. Where live workspace sync is enabled, it requires your choice and pauses for conflicts rather than silently overwriting competing changes.</p>
    <p>Local browser storage is not encrypted against someone who has access to the browser itself. Use your own device/account, keep exported copies private and review changes before restoring or deleting data. Connected providers may receive information necessary for a requested tool; leave personal identifiers and sensitive travel details out of Pip. No absolute protection or independent security certification is claimed.</p>
   </section>
   <section aria-labelledby="ww-security-contact">
    <h2 id="ww-security-contact">Tell us what happened</h2>
    <p>Send us a private message through our contact form. Start your message with “WanderWhiz security report” so we can recognise your concern. The form opens on a separate website and sends us your message and contact details. Please read its privacy information before submitting.</p>
    <a className="ww-control ww-link-button" data-variant="primary" href="https://yix-projects-collection.vercel.app/contact" rel="noreferrer">Open private contact form</a>
   </section>
   <section aria-labelledby="ww-security-include">
    <h2 id="ww-security-include">What would help us</h2>
    <p>Tell us which page you were using, what happened and what you expected to see instead. If you know, tell us which device or browser you were using.</p>
    <p><strong>Please don’t include passwords, security codes, payment details, booking references or private travel records.</strong> You don’t need to investigate the problem yourself. Please don’t try to access someone else’s information or disrupt the website.</p>
   </section>
   <section aria-labelledby="ww-security-next">
    <h2 id="ww-security-next">What happens next?</h2>
    <p>We can review your message and may contact you if we need more details. We may not be able to reply immediately. If you want to see, correct or remove your own saved information, our Data Privacy Notice explains your options.</p>
    <Link className="ww-control ww-link-button" data-variant="secondary" to="/privacy">Data Privacy Notice</Link>
   </section>
  </div>
 </div></main>;
}
