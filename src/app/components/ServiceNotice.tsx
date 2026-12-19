import React,{useSyncExternalStore} from 'react';
import {Link} from 'react-router-dom';
import PipMascot from './TravelBuddy/PipMascot';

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
 const quiet=kind==='loading'||kind==='partial';
 const offline=kind==='unavailable'&&!online;
 return <div className={'ww-service-notice'+(compact?' ww-service-notice-compact':'')} data-service-state={offline?'offline':kind}>
  {!quiet&&<span className={'ww-service-pip'+(kind==='maintenance'?' ww-service-crew':'')} aria-hidden="true">
   {kind==='maintenance'?<img src="/wander-repair-crew.svg" alt=""/>:
    kind==='empty'?<svg viewBox="0 0 52 52" fill="none"><path d="M5 12l13-4 13 4 10-4v25l-10 4-13-4-13 4z" fill="#dcebdc" stroke="#3c695e" strokeWidth="2" strokeLinejoin="round"/><path d="M18 8v25m13-21v25" stroke="#89a792" strokeWidth="2"/><circle cx="35" cy="33" r="8" fill="#fff2d7" stroke="#695044" strokeWidth="2"/><path d="M41 39l6 6" stroke="#695044" strokeWidth="3" strokeLinecap="round"/></svg>:
    <><PipMascot/>{kind==='unavailable'&&<svg className="ww-service-tool" viewBox="0 0 28 28" fill="none"><circle cx="14" cy="14" r="13" fill="#fff5e2" stroke="#a57953"/><path d="M7 8l4 4m-1-6 4 4m-5 5 6-6m-4 11 6-6m-2 4 4 4m-1-6 4 4" stroke="#81573d" strokeWidth="1.8" strokeLinecap="round"/></svg>}</>}
  </span>}
  <div className="ww-service-body">
   <div role={kind==='unavailable'?'alert':'status'}>
    <p className="ww-service-title">{offline?'You’re offline.':title}</p>
    {offline?<p>Check your internet connection, then try again.</p>:message&&<p>{message}</p>}
   </div>
   {(onRetry||link||externalLink)&&<div className="ww-service-actions">
    {onRetry&&<button type="button" className="ww-secondary" onClick={onRetry}>{retryLabel}</button>}
    {link&&<Link className="ww-service-link" to={link.to}>{link.label}</Link>}
    {externalLink&&<a className="ww-service-link" href={externalLink.href} target="_blank" rel="noopener noreferrer">{externalLink.label}</a>}
   </div>}
  </div>
 </div>;
}
