import {useEffect,useRef,useState} from 'react';
import PipMascot from './PipMascot';
// Kept out of the main chat bundle; no WebGL work for reduced-motion or hidden tabs.
export default function PipSpatial({size}:{size:number}){
 const host=useRef<HTMLSpanElement>(null),[ready,setReady]=useState(false);
 useEffect(()=>{
  const node=host.current;if(!node)return;
  let cancel=false,failed=false,dispose:(()=>void)|undefined,timer=0;setReady(false);
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  function fallback(){dispose?.();dispose=undefined;setReady(false);}
  function unavailable(){failed=true;fallback();}
  function shown(){return node!.getBoundingClientRect().width>0;}
  function stop(){window.clearTimeout(timer);fallback();}
  function schedule(){
   window.clearTimeout(timer);if(cancel||failed||motion.matches||document.hidden||dispose||!shown())return;
   timer=window.setTimeout(()=>{if(cancel||failed||motion.matches||document.hidden||!shown())return;
    void import('./PipSpatialModel').then(({createPipSpatial})=>{if(cancel||failed||motion.matches||document.hidden||dispose||!shown())return;
     try{dispose=createPipSpatial(node!,size,()=>setReady(true));}catch{unavailable();}
    }).catch(()=>unavailable());
   },600);
  }
  function changed(){if(motion.matches)stop();else schedule();}
  function visible(){if(!document.hidden)schedule();}
  const observer=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(()=>{if(shown())schedule();else stop();});observer?.observe(node);motion.addEventListener('change',changed);document.addEventListener('visibilitychange',visible);node.addEventListener('pip-spatial-failed',unavailable);schedule();
  return()=>{cancel=true;observer?.disconnect();window.clearTimeout(timer);dispose?.();motion.removeEventListener('change',changed);document.removeEventListener('visibilitychange',visible);node.removeEventListener('pip-spatial-failed',unavailable);};
 },[size]);
 return <span ref={host} style={{display:'block',position:'relative',width:size,height:size}}><span style={{display:'block',visibility:ready?'hidden':'visible'}}><PipMascot/></span></span>;
}
