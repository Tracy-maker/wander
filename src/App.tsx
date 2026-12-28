import React,{lazy,Suspense,useLayoutEffect,useRef} from 'react';
import {BrowserRouter,Routes,Route,Outlet,Navigate,useLocation} from 'react-router-dom';
import {TravelEssentialsVisitContext,type TravelEssentialsVisit} from './app/components/TravelEssentialsVisit';
import Navbar from './app/components/Navbar/Navbar';
import Footer from './app/components/Footer/Footer';
import {ESSENTIALS_CLOCK_PATH,ESSENTIALS_CURRENCY_PATH,ESSENTIALS_LABEL,ESSENTIALS_PATH,essentialsTool} from './utils/travelEssentialsNavigation';
import Privacy from './app/pages/Privacy';
import SecurityReport from './app/pages/SecurityReport';
// Preserve the shared cascade and compression of the existing route styles.
import './app/components/LocationRecovery.css';
import './app/components/scrollable-panel.css';
import './app/components/add-discovery-trip-stop.css';
import 'leaflet/dist/leaflet.css';
import './wander.css';
import './app/pages/explore-ui.css';
import Home from './app/pages/Home';
import TravelEssentials from './app/pages/TravelEssentials';
import './app/pages/travel-cinema.css';
import './app/components/CityClockPreferences/clock-board.css';
import './app/pages/solar-clock.css';
import {WorkspaceSyncGate} from './app/components/WorkspaceSyncGate';
import {TripProvider} from './app/components/TripContext';
import WorkspaceIdentityGate from './app/components/WorkspaceIdentityGate';
import TravelPageMetadata from './app/components/TravelPageMetadata';
import './app/design/primitives.css';
import './app/design/view-tabs.css';
import './app/pages/service-notice.css';
import './app/pages/travel-tool-layout.css';
import PageServiceBoundary from './app/components/PageServiceBoundary';
import ServiceNotice,{OfflineTravelBanner} from './app/components/ServiceNotice';
import './pip.css';
import Pip from './app/components/TravelBuddy/Pip';
const openTripViews=()=>import('./app/pages/TripRouteBundle');
const TripPlanner=lazy(()=>openTripViews().then(views=>({default:views.TripPlanner})));
const PipDraftReview=lazy(()=>openTripViews().then(views=>({default:views.PipDraftReview})));
const PipItinerary=lazy(()=>openTripViews().then(views=>({default:views.PipItinerary})));
const Help=lazy(()=>import('./app/pages/Help'));
const TravelInformation=lazy(()=>import('./app/pages/TravelInformation'));
const Events=lazy(()=>import('./app/pages/Events'));
const Maps=lazy(()=>import('./app/pages/Maps'));
function RouteContent({label,children}:{label:string;children:React.ReactNode}){
 return <Suspense fallback={<main className="ww-page" data-ww-route-loading><div className="ww-balance"><ServiceNotice kind="loading" compact title={'Opening '+label+'…'}/></div></main>}>{children}</Suspense>;
}
function UtilityPage({kind,heading,title,message}:{kind:'maintenance'|'not-found';heading:string;title:string;message:string}){
 return <main className="ww-page"><div className="ww-balance">
  <header className="ww-heading"><h1>{heading}</h1></header>
  <ServiceNotice kind={kind} title={title} message={message} link={{to:'/',label:'Return home'}}/>
 </div></main>;
}
function Layout(){
 const {pathname,hash}=useLocation(),route=useRef<HTMLDivElement>(null),previous=useRef(pathname);
 const visit=useRef<TravelEssentialsVisit>({});
 const tool=essentialsTool(pathname);
 useLayoutEffect(()=>{
  const changed=previous.current!==pathname;
  previous.current=pathname;
  if(!tool)visit.current={};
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
  if(focusHeading()||!container.querySelector('[data-ww-route-loading]'))return;
  const loading=new MutationObserver(()=>{if(focusHeading())loading.disconnect();});
  loading.observe(container,{childList:true,subtree:true});
  return ()=>loading.disconnect();
 },[pathname,hash,tool]);
 return <><Navbar/><OfflineTravelBanner/><Pip><div className="ww-route-enter" ref={route} key={pathname}><TravelEssentialsVisitContext.Provider value={tool?visit.current:null}><PageServiceBoundary><Outlet/></PageServiceBoundary></TravelEssentialsVisitContext.Provider></div><Footer/></Pip></>;
}
// Keep navigation commits synchronous for trip switches, hash bookmarks and draft handoffs.
// React Router 7 wraps updates in transitions by default; the existing application relies on the v6 commit semantics.
export default function App(){return <BrowserRouter useTransitions={false}><TravelPageMetadata/><WorkspaceIdentityGate><TripProvider><WorkspaceSyncGate><Routes><Route element={<Layout/>}><Route index element={<Home/>}/><Route path="help" element={<RouteContent label="User Guide"><Help/></RouteContent>}/><Route path="privacy" element={<Privacy/>}/><Route path="security" element={<SecurityReport/>}/><Route path="data-sources" element={<RouteContent label="Data Sources"><TravelInformation topic="sources"/></RouteContent>}/><Route path="price-transparency" element={<RouteContent label="Price Transparency"><TravelInformation topic="prices"/></RouteContent>}/><Route path="terms" element={<RouteContent label="Terms of Use"><TravelInformation topic="terms"/></RouteContent>}/><Route path="maintenance" element={<UtilityPage kind="maintenance" heading="WanderWhiz maintenance" title="This page is being worked on." message="Please check again in a little while. You can return home to try a different tool."/>}/>{[ESSENTIALS_PATH,ESSENTIALS_CLOCK_PATH,ESSENTIALS_CURRENCY_PATH,'/weather','/currency','/time'].map(path=><Route key={path} path={path} element={<RouteContent label={ESSENTIALS_LABEL}><TravelEssentials/></RouteContent>}/>)}<Route path="maps" element={<RouteContent label="Explore"><Maps key="food" mode="restaurants"/></RouteContent>}/><Route path="attractions" element={<RouteContent label="Explore"><Maps key="attractions" mode="attractions"/></RouteContent>}/><Route path="events" element={<RouteContent label="Agenda"><Events/></RouteContent>}/><Route path="trip" element={<RouteContent label="My Trip"><TripPlanner/></RouteContent>}/><Route path="trip/draft/:id" element={<RouteContent label="Pip’s draft"><PipDraftReview/></RouteContent>}/><Route path="trip/pip/:id" element={<RouteContent label="My Trip"><PipItinerary/></RouteContent>}/>{['Login','Signup','forgetPassword','profile','update-profile'].map(path=><Route key={path} path={path} element={<Navigate to="/events" replace/>}/>)}<Route path="*" element={<UtilityPage kind="not-found" heading="We took a wrong turn." title="This page wasn’t found." message="The address may have changed. The rest of WanderWhiz is still available."/>}/></Route></Routes></WorkspaceSyncGate></TripProvider></WorkspaceIdentityGate></BrowserRouter>;}
