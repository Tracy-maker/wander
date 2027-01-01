import type {ReactNode} from 'react';
import {Link} from 'react-router-dom';
import {FiMessageCircle} from 'react-icons/fi';
import {ItineraryWorkspaceNav,TripOverviewLink,itineraryWorkspaceView} from './ItineraryWorkspaceSections';

type Props={workspace:ReturnType<typeof itineraryWorkspaceView>;page:string;title:string;sample:boolean;metadata:ReactNode;notice?:ReactNode;children:ReactNode};

/** One persistent information hierarchy for all five trip tools and Overview. */
export default function TripWorkspaceFrame({workspace,page,title,sample,metadata,notice,children}:Props){
 return <main className="ww-page ww-trip-detail-page ww-trip-planner" data-fieldnotes={workspace} data-plan-page={page}>
  <div className="ww-shell">
   <div className="ww-trip-introbar">
    <nav className="ww-itinerary-backbar ww-trip-quick-nav" aria-label="Plan navigation">
     <Link to="/trip#trip-plans" aria-label="All trips">← All trips</Link>
     <TripOverviewLink active={workspace}/>
     {<button className="ww-control" data-variant={workspace==='plan'?'secondary':'text'} type="button" aria-label="Ask Pip" onClick={event=>window.dispatchEvent(new CustomEvent('pip-open',{detail:{trigger:event.currentTarget}}))}><FiMessageCircle aria-hidden="true"/> Ask Pip</button>}
    </nav>
    <header className="ww-heading ww-trip-detail-head"><div>
     {sample&&<span className="ww-kicker">SAMPLE PLAN</span>}
     <h1 className={sample?'ww-trip-sample-title':undefined}>{title}</h1>
     {metadata}
    </div></header>
   </div>
   <ItineraryWorkspaceNav active={workspace}/>
   {notice}
   <div className="ww-trip-workspace-content">{children}</div>
  </div>
 </main>;
}
