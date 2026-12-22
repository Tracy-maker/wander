import PublicArtwork from "./PublicArtwork";
import {useSyncExternalStore} from 'react';
import {Link} from 'react-router-dom';
import {ActionButton} from '../design/ActionButton';
import {FiAlertCircle,FiClock,FiCompass,FiSearch,FiWifiOff} from 'react-icons/fi';

type Kind='unavailable'|'empty'|'maintenance'|'not-found'|'loading'|'partial';
type Props={
 kind:Kind;title:string;message?:string;compact?:boolean;
 onRetry?:()=>void;retryLabel?:string;
 link?:{to:string;label:string};
 externalLink?:{href:string;label:string};
};

const subscribe=(notify:()=>void)=>{
 window.addEventListener('online',notify);
 window.addEventListener('offline',notify);
 return ()=>{window.removeEventListener('online',notify);window.removeEventListener('offline',notify);};
};
const read=()=>navigator.onLine!==false;

export function OfflineTravelBanner(){
 const online=useSyncExternalStore(subscribe,read,()=>true);
 return online?null:<div className="ww-offline-travel" role="status">No internet connection. Trips and other information already on this device may still be available.</div>;
}

export default function ServiceNotice({kind,title,message,compact,onRetry,retryLabel='Try again',link,externalLink}:Props){
 const online=useSyncExternalStore(subscribe,read,()=>true);
 const offline=kind==='unavailable'&&!online;
 const Icon=offline?FiWifiOff:kind==='empty'?FiSearch:kind==='not-found'?FiCompass:kind==='loading'?FiClock:FiAlertCircle;
 return <div className={'ww-service-notice'+(compact?' ww-service-notice-compact':'')} data-service-state={offline?'offline':kind}>
  <span className={'ww-service-pip'+(kind==='maintenance'?' ww-service-crew':'')} aria-hidden="true">
   {kind==='maintenance'?<PublicArtwork src="/wander-repair-crew.svg" alt=""/>:<Icon/>}
  </span>
  <div className="ww-service-body">
   <div role={kind==='unavailable'?'alert':'status'}>
    <p className="ww-service-title">{offline?'You’re offline.':title}</p>
    {offline?<p>Check your internet connection, then try again.</p>:message&&<p>{message}</p>}
   </div>
   {(onRetry||link||externalLink)&&<div className="ww-service-actions">
    {onRetry&&<ActionButton onClick={onRetry}>{retryLabel}</ActionButton>}
    {link&&<Link className="ww-service-link" to={link.to}>{link.label}</Link>}
    {externalLink&&<a className="ww-service-link" href={externalLink.href} target="_blank" rel="noopener noreferrer">{externalLink.label}</a>}
   </div>}
  </div>
 </div>;
}
