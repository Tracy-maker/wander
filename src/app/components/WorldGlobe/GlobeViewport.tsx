import React,{Component,Suspense,lazy,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {GlobeProps} from './WorldGlobe';

const overlay:React.CSSProperties={position:'absolute',bottom:'.4rem',fontSize:'.72rem',background:'var(--clock-panel)',color:'var(--ww-ink)',borderRadius:'.45rem',padding:'.35rem',zIndex:3};
type Props=Omit<GlobeProps,'onFailure'|'onReady'|'active'|'reducedMotion'>&{fallback:React.ReactNode};
class GlobeBoundary extends Component<{onFailure:()=>void;children:React.ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(){this.props.onFailure();}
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
 const [enabled,setEnabled]=useState(false),[ready,setReady]=useState(false),[failed,setFailed]=useState(false),[attempted,setAttempted]=useState(false);
 const [attempt,setAttempt]=useState(0);
 const run=useRef(0);
 // A failed lazy import/renderer is remounted on an explicit retry.
 const Globe=useMemo(()=>lazy(()=>import('./WorldGlobe')),[attempt]);
 const viewport=useRef<HTMLDivElement>(null);
 const [active,setActive]=useState(false);
 const [reducedMotion,setReducedMotion]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
 const start=useCallback(()=>{
   const next=++run.current;
   setAttempt(next);setAttempted(true);setReady(false);
   const allowed=canRender();setFailed(!allowed);setEnabled(allowed);
 },[]);
 const stop=()=>{++run.current;setEnabled(false);setReady(false);setFailed(false);};
 const failure=useCallback(()=>{
   if(attempt!==run.current)return;
   ++run.current;setEnabled(false);setReady(false);setFailed(true);
 },[attempt]);
 const loaded=useCallback(()=>{if(attempt===run.current)setReady(true);},[attempt]);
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
 return <div ref={viewport} className="ww-globe-viewport" style={{position:'relative',width:'100%',display:'grid',placeItems:'center',aspectRatio:enabled?'1/1':'2/1',maxHeight:enabled?'68svh':undefined}} data-globe={enabled&&ready?'3d':'2d'}>
  {(!enabled||!ready)&&fallback}
  {enabled&&<div className="ww-globe-stage" style={{visibility:ready?'visible':'hidden',position:'absolute',inset:0,borderRadius:'.75rem',overflow:'hidden',background:'var(--clock-panel)',transition:'background-color .35s',touchAction:'none'}}>
   <GlobeBoundary onFailure={failure}><Suspense fallback={null}><Globe {...props} active={active} reducedMotion={reducedMotion} onReady={loaded} onFailure={failure}/></Suspense></GlobeBoundary>
   {ready&&<span className="ww-globe-help" style={{...overlay,left:'.5rem',maxWidth:'65%',pointerEvents:'none'}}>{matchMedia('(pointer: coarse)').matches?'Drag · pinch':'Drag · scroll to zoom'}</span>}
  </div>}
  {attempted&&<button className="ww-globe-mode" style={{...overlay,right:'.5rem',minHeight:32}} type="button" onClick={enabled?stop:start}>{enabled?'2D map':failed?'Retry 3D globe':'3D globe'}</button>}
 </div>;
}
