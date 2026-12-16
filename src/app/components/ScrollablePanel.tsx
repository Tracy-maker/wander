import {useId,useLayoutEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import './scrollable-panel.css';

interface ScrollablePanelProps {
 label:string;
 initialItems?:number;
 resetKey?: string|number;
 className?:string;
 reserveHint?:boolean;
 compactOnMobile?:boolean;
 children:ReactNode;
}

/**
 * Mark ordinary item wrappers with data-scroll-item. On wider layouts (or with compactOnMobile),
 * the first N measured items determine the initial viewport, subject to the
 * host's available height. Never crop, paginate or virtualize the items.
 */
export default function ScrollablePanel({label,initialItems,resetKey,className,reserveHint=false,compactOnMobile=false,children}:ScrollablePanelProps){
 const viewport=useRef<HTMLDivElement>(null),content=useRef<HTMLDivElement>(null),hintId=useId();
 const [overflow,setOverflow]=useState(false);
 useLayoutEffect(()=>{
  const view=viewport.current,node=content.current;
  if(!view||!node)return;
  const media=window.matchMedia('(min-width:851px)');
  let frame=0;
  const measure=()=>{
    const items=node.querySelectorAll('[data-scroll-item]');
    if((media.matches||compactOnMobile)&&initialItems!==undefined&&initialItems>0&&items.length>initialItems&&items[initialItems-1]){
     const edge=items[initialItems-1].getBoundingClientRect().bottom-node.getBoundingClientRect().top;
     view.style.setProperty('--ww-scroll-item-edge',Math.ceil(edge)+'px');
    }else view.style.removeProperty('--ww-scroll-item-edge');
    setOverflow((media.matches||compactOnMobile)&&getComputedStyle(view).overflowY!=='visible'&&view.scrollHeight>view.clientHeight+1);
  };
  const schedule=()=>{
   window.cancelAnimationFrame(frame);
   frame=window.requestAnimationFrame(measure);
  };
  const resize=new ResizeObserver(schedule);
  resize.observe(view);resize.observe(node);
  node.querySelectorAll('[data-scroll-item]').forEach(item=>resize.observe(item));
  const changes=new MutationObserver(schedule);
  changes.observe(node,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open']});
  media.addEventListener('change',schedule);
  if(compactOnMobile)measure();else schedule();
  return()=>{window.cancelAnimationFrame(frame);resize.disconnect();changes.disconnect();media.removeEventListener('change',schedule);};
 },[initialItems,compactOnMobile]);
 useLayoutEffect(()=>{if(viewport.current)viewport.current.scrollTop=0;},[resetKey]);
 return <div className={'ww-scroll-panel'+(compactOnMobile?' ww-scroll-panel--compact-mobile':'')+(className?' '+className:'')}>
  <div className="ww-scroll-panel-viewport" ref={viewport} role="region" aria-label={label} tabIndex={overflow?0:undefined}
   aria-describedby={overflow?hintId:undefined}>
   <div ref={content} className="ww-scroll-panel-content">{children}</div>
  </div>
  {(overflow||reserveHint)&&<p id={hintId} aria-hidden={!overflow} className={'ww-scroll-panel-hint'+(!overflow?' ww-scroll-panel-hint-reserved':'')}>Scroll to see more <span aria-hidden="true">↓</span></p>}
 </div>;
}
