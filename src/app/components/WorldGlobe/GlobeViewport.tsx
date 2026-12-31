import React,{Component,Suspense,lazy,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {GlobeProps,GlobeFailure} from './WorldGlobe';

const overlay:React.CSSProperties={fontSize:'.72rem',background:'var(--clock-panel)',color:'var(--ww-ink)',borderRadius:'.45rem',padding:'.35rem',overflowWrap:'anywhere'};
type Props=Omit<GlobeProps,'onFailure'|'onReady'|'onRestoreFocus'|'active'|'reducedMotion'|'textureRevision'>&{fallback:React.ReactNode};
class GlobeBoundary extends Component<{onFailure:(reason:GlobeFailure)=>void;children:React.ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(){this.props.onFailure('renderer');}
 render(){return this.state.failed?null:this.props.children;}
}
function canRender(){
 try{
   const context=document.createElement('canvas').getContext('webgl2');
   if(!context)return false;
   context.getExtension('WEBGL_lose_context')?.loseContext();
   return true;
 }catch{return false;}
}
export default function GlobeViewport({fallback,...props}:Props){
 const [enabled,setEnabled]=useState(false),[ready,setReady]=useState(false),[failed,setFailed]=useState<GlobeFailure|null>(null),[attempted,setAttempted]=useState(false);
 const [attempt,setAttempt]=useState(0);
 const [textureRevision,setTextureRevision]=useState(0);
 const run=useRef(0);
 // A failed lazy import/renderer is remounted on an explicit retry.
 const Globe=useMemo(()=>lazy(()=>import('./WorldGlobe')),[attempt]);
 const viewport=useRef<HTMLDivElement>(null);
 const modeControl=useRef<HTMLButtonElement>(null);
 const restoreFocus=useCallback(()=>modeControl.current?.focus(),[]);
 const [active,setActive]=useState(false);
 const [reducedMotion,setReducedMotion]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
 const start=useCallback((refreshTextures=false)=>{
   const next=++run.current;
   setAttempt(next);setAttempted(true);setReady(false);
   if(refreshTextures)setTextureRevision(next);
   const allowed=canRender();setFailed(allowed?null:'webgl');setEnabled(allowed);
 },[]);
 const stop=()=>{++run.current;setEnabled(false);setReady(false);setFailed(null);};
 const failure=useCallback((reason:GlobeFailure)=>{
   if(attempt!==run.current)return;
   ++run.current;setEnabled(false);setReady(false);setFailed(reason);
 },[attempt]);
 const loaded=useCallback(()=>{if(attempt===run.current)setReady(true);},[attempt]);
 // A blocked graphics driver or stalled texture/chunk must not leave a
 // seemingly inert retry button forever; keep the accessible map available.
 useEffect(()=>{
   if(!enabled||ready)return;
   const timeout=window.setTimeout(()=>failure('timeout'),25000);
   return()=>window.clearTimeout(timeout);
 },[enabled,ready,failure]);
 useEffect(()=>{
   let inView=false;
   const sync=()=>setActive(inView&&!document.hidden);
   const visibility=new IntersectionObserver(([entry])=>{inView=entry.isIntersecting&&entry.intersectionRatio>=.02;sync();},{threshold:.02});
   if(viewport.current)visibility.observe(viewport.current);
   document.addEventListener('visibilitychange',sync);
   return()=>{visibility.disconnect();document.removeEventListener('visibilitychange',sync);};
 },[]);

 useEffect(()=>{
   const media=matchMedia('(prefers-reduced-motion: reduce)');
   const motion=()=>setReducedMotion(media.matches);
   const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){start();observer.disconnect();}},{rootMargin:'100px'});
   if(viewport.current)observer.observe(viewport.current);
   media.addEventListener('change',motion);
   return()=>{observer.disconnect();media.removeEventListener('change',motion);};
 },[start]);
 return <div className="ww-globe-shell" style={{minWidth:0}}><div ref={viewport} className="ww-globe-viewport" style={{position:'relative',width:'100%',display:'grid',placeItems:'center',aspectRatio:enabled?'1/1':'2/1',maxHeight:enabled?'68svh':undefined}} data-globe={enabled&&ready?'3d':'2d'} data-globe-status={enabled?(ready?'ready':'loading'):failed??'map'}>
  {(!enabled||!ready)&&fallback}
  {enabled&&<div className="ww-globe-stage" style={{visibility:ready?'visible':'hidden',position:'absolute',inset:0,borderRadius:'.75rem',overflow:'hidden',background:'var(--clock-panel)',transition:reducedMotion?'none':'background-color .35s',touchAction:'none'}}>
   <GlobeBoundary onFailure={failure}><Suspense fallback={null}><Globe {...props} textureRevision={textureRevision} active={active} reducedMotion={reducedMotion} onReady={loaded} onFailure={failure} onRestoreFocus={restoreFocus}/></Suspense></GlobeBoundary>
  </div>}
  </div>
  {attempted&&<div className="ww-globe-controls" style={{display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:'.25rem .5rem',marginBlockStart:'.25rem',minWidth:0}}>
  {ready&&<span className="ww-globe-help" style={{...overlay,flex:'1 1 auto',minWidth:0}}>{matchMedia('(pointer: coarse)').matches?'Drag · pinch':'Drag · scroll to zoom'}</span>}
  {(enabled&&!ready||failed)&&<span role="status" style={{...overlay,flex:'1 1 12rem',minWidth:0}}>{enabled?'Loading 3D globe…':failed==='webgl'?'3D graphics unavailable in this browser. Check hardware acceleration or try another browser.':failed==='texture'?'Earth imagery could not load. Check your connection and retry.':failed==='context'?'3D graphics was interrupted. Retry to reconnect.':failed==='timeout'?'3D loading took too long. Please retry.':'3D could not start. Please retry.'}</span>}
  <button ref={modeControl} className="ww-globe-mode" style={{...overlay,minHeight:44,maxWidth:'100%',marginInlineStart:'auto'}} type="button" onClick={enabled?stop:()=>start(!!failed)}>{enabled?(ready?'2D map':'Cancel 3D'):failed?'Retry 3D globe':'3D globe'}</button>
  </div>}
 </div>;
}
