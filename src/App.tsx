import React,{lazy,Suspense,useLayoutEffect,useRef} from 'react';
import {BrowserRouter,Routes,Route,Outlet,Navigate,useLocation} from 'react-router-dom';
import Navbar from './app/components/Navbar/Navbar';
import Footer from './app/components/Footer/Footer';
import Home from './app/pages/Home';
import Weather from './app/pages/Weather';
import Maps from './app/pages/Maps';
import TimeDisplay from './app/pages/TimeDisplay';
import PipItinerary from './app/pages/PipItinerary';
import PipDraftReview from './app/pages/PipDraftReview';
import TripPlanner from './app/pages/TripPlanner';
import {WorkspaceSyncGate} from './app/components/WorkspaceSyncGate';
import {TripProvider} from './app/components/TripContext';
import Privacy from './app/pages/Privacy';
import TravelPageMetadata from './app/components/TravelPageMetadata';
import './wander.css';
import './app/design/primitives.css';
import './app/pages/service-notice.css';
import './app/pages/travel-tool-layout.css';
import PageServiceBoundary from './app/components/PageServiceBoundary';
import ServiceNotice,{OfflineTravelBanner} from './app/components/ServiceNotice';
import './pip.css';
import Pip from './app/components/TravelBuddy/Pip';
const Help=lazy(()=>import('./app/pages/Help'));
const Events=lazy(()=>import('./app/pages/Events'));
const Currency=lazy(()=>import('./app/pages/Currency'));
function UtilityPage({kind,heading,title,message}:{kind:'maintenance'|'not-found';heading:string;title:string;message:string}){
 return <main className="ww-page"><div className="ww-shell">
  <header className="ww-heading"><h1>{heading}</h1></header>
  <ServiceNotice kind={kind} title={title} message={message} link={{to:'/',label:'Return home'}}/>
 </div></main>;
}
function Layout(){
 const {pathname,hash}=useLocation(),route=useRef<HTMLDivElement>(null),previous=useRef(pathname);
 useLayoutEffect(()=>{
  const changed=previous.current!==pathname;
  previous.current=pathname;
  if(!changed)return;
  window.scrollTo({top:0,left:0,behavior:'instant' as ScrollBehavior});
  if(hash||document.activeElement!==document.body)return;
  const container=route.current;
  if(!container)return;
  function focusHeading(){
   const heading=container?.querySelector('main:not([data-ww-route-loading]) h1');
   if(!(heading instanceof HTMLElement))return false;
   if(document.activeElement===document.body){
    heading.tabIndex=-1;
    heading.focus({preventScroll:true});
   }
   return true;
  }
  if(focusHeading()||pathname!=='/help'||!container.querySelector('[data-ww-route-loading]'))return;
  const loading=new MutationObserver(()=>{if(focusHeading())loading.disconnect();});
  loading.observe(container,{childList:true,subtree:true});
  return ()=>loading.disconnect();
 },[pathname,hash]);
 return <><Navbar/><OfflineTravelBanner/><Pip><div className="ww-route-enter" ref={route} key={pathname}><PageServiceBoundary><Outlet/></PageServiceBoundary></div><Footer/></Pip></>;
}
export default function App(){return <TripProvider><BrowserRouter><WorkspaceSyncGate><TravelPageMetadata/><Routes><Route element={<Layout/>}><Route index element={<Home/>}/><Route path="help" element={<Suspense fallback={<main className="ww-page" data-ww-route-loading><div className="ww-shell"><p role="status">Opening Quick Start…</p></div></main>}><Help/></Suspense>}/><Route path="privacy" element={<Privacy/>}/><Route path="maintenance" element={<UtilityPage kind="maintenance" heading="WanderWhiz maintenance" title="This page is being worked on." message="Please check again in a little while. You can return home to try a different tool."/>}/><Route path="weather" element={<Weather/>}/><Route path="currency" element={<Suspense fallback={<main className="ww-page" data-ww-route-loading><div className="ww-shell"><p role="status">Opening Currency…</p></div></main>}><Currency/></Suspense>}/><Route path="maps" element={<Maps key="food" mode="restaurants"/>}/><Route path="attractions" element={<Maps key="attractions" mode="attractions"/>}/><Route path="time" element={<TimeDisplay/>}/><Route path="events" element={<Suspense fallback={<main className="ww-page" data-ww-route-loading><div className="ww-shell"><p role="status">Opening Agenda…</p></div></main>}><Events/></Suspense>}/><Route path="trip" element={<TripPlanner/>}/><Route path="trip/draft/:id" element={<PipDraftReview/>}/><Route path="trip/pip/:id" element={<PipItinerary/>}/>{['Login','Signup','forgetPassword','profile','update-profile'].map(path=><Route key={path} path={path} element={<Navigate to="/events" replace/>}/>)}<Route path="*" element={<UtilityPage kind="not-found" heading="We took a wrong turn." title="This page wasn’t found." message="The address may have changed. The rest of WanderWhiz is still available."/>}/></Route></Routes></WorkspaceSyncGate></BrowserRouter></TripProvider>;}
