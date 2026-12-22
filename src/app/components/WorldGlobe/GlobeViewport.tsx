import React,{Component,Suspense,lazy,useCallback,useEffect,useRef,useState} from 'react';
import type {GlobeProps} from './WorldGlobe';

const Globe=lazy(()=>import('./WorldGlobe'));
const overlay:React.CSSProperties={position:'absolute',bottom:'.4rem',fontSize:'.72rem',background:'var(--clock-panel)',color:'var(--ww-ink)',borderRadius:'.45rem',padding:'.35rem',zIndex:3};
type Props=Omit<GlobeProps,'onFailure'|'onReady'|'active'>&{fallback:React.ReactNode};
class GlobeBoundary extends Component<{onFailure:()=>void;children:React.ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(){this.props.onFailure();}
 render(){return this.state.failed?null:this.props.children;}
}
function canRender(){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return false;
 const memory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory;
 if(memory!==undefined&&memory<3)return false;
 try{
   const context=document.createElement('canvas').getContext('webgl2',{failIfMajorPerformanceCaveat:true});
   if(!context)return false;
   context.getExtension('WEBGL_lose_context')?.loseContext();
   return true;
 }catch{return false;}
}
export default function GlobeViewport({fallback,...props}:Props){
 const [enabled,setEnabled]=useState(false),[ready,setReady]=useState(false),[supported,setSupported]=useState(false);
 const viewport=useRef<HTMLDivElement>(null);
 const [active,setActive]=useState(false);
 const failure=useCallback(()=>{setEnabled(false);setReady(false);setSupported(false);},[]);
 const loaded=useCallback(()=>setReady(true),[]);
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
   const update=()=>{const allowed=canRender();setSupported(allowed);setEnabled(allowed);setReady(false);};
   const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){update();observer.disconnect();}},{rootMargin:'100px'});
   if(viewport.current)observer.observe(viewport.current);
   media.addEventListener('change',update);
   return()=>{observer.disconnect();media.removeEventListener('change',update);};
 },[]);
 return <div ref={viewport} className="ww-globe-viewport" style={{position:'relative',width:'100%',display:'grid',placeItems:'center',aspectRatio:enabled?'1/1':'2/1',maxHeight:enabled?'68svh':undefined}} data-globe={enabled&&ready?'3d':'2d'}>
  {(!enabled||!ready)&&fallback}
  {enabled&&<div className="ww-globe-stage" style={{visibility:ready?'visible':'hidden',position:'absolute',inset:0,borderRadius:'.75rem',overflow:'hidden',background:'var(--clock-panel)',transition:'background-color .35s',touchAction:'none'}}>
   <GlobeBoundary onFailure={failure}><Suspense fallback={null}><Globe {...props} active={active} onReady={loaded} onFailure={failure}/></Suspense></GlobeBoundary>
   {ready&&<span className="ww-globe-help" style={{...overlay,left:'.5rem',maxWidth:'65%',pointerEvents:'none'}}>{matchMedia('(pointer: coarse)').matches?'Drag · pinch':'Drag · scroll to zoom'}</span>}
  </div>}
  {supported&&<button className="ww-globe-mode" style={{...overlay,right:'.5rem',minHeight:32}} type="button" onClick={()=>{setEnabled(!enabled);setReady(false);}}>{enabled?'2D map':'3D globe'}</button>}
 </div>;
}
