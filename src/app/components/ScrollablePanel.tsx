import {useId,useLayoutEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import './scrollable-panel.css';

interface ScrollablePanelProps {
 label:string;
 initialItems?:number;
 mobileItems?:number;
 resetKey?: string|number;
 className?:string;
 reserveHint?:boolean;
 compactOnMobile?:boolean;
 mobileOnly?:boolean;
 children:ReactNode;
}

/**
 * Mark ordinary item wrappers with data-scroll-item. On wider layouts (or with compactOnMobile),
 * the first N measured items determine the initial viewport, subject to the
 * host's available height. Never crop, paginate or virtualize the items.
 */
export default function ScrollablePanel({label,initialItems,mobileItems,resetKey,className,reserveHint=false,compactOnMobile=false,mobileOnly=false,children}:ScrollablePanelProps){
 const viewport=useRef<HTMLDivElement>(null),content=useRef<HTMLDivElement>(null),hintId=useId();
 const [overflow,setOverflow]=useState(false);
 useLayoutEffect(()=>{
  const view=viewport.current,node=content.current;
  if(!view||!node)return;
  const media=window.matchMedia('(min-width:851px)');
  let frame=0;
  const measure=()=>{
    const enabled=media.matches?!mobileOnly:compactOnMobile||mobileOnly;
    const shown=media.matches?initialItems:mobileItems??initialItems;
    const items=Array.from(node.querySelectorAll('[data-scroll-item]')).filter(item=>item.closest('.ww-scroll-panel-content')===node&&item.getClientRects().length);
    if(enabled&&shown!==undefined&&shown>0&&items.length>shown){
     const edge=items[shown-1].getBoundingClientRect().bottom-node.getBoundingClientRect().top;
     view.style.setProperty('--ww-scroll-item-edge',Math.ceil(edge)+'px');
    }else view.style.removeProperty('--ww-scroll-item-edge');
    setOverflow(enabled&&getComputedStyle(view).overflowY!=='visible'&&view.scrollHeight>view.clientHeight+1);
  };
  const schedule=()=>{
   window.cancelAnimationFrame(frame);
   frame=window.requestAnimationFrame(measure);
  };
  // Small city lists also run inside mobile/in-app WebKit. Missing observer
  // APIs may reduce auto-resizing, but never throw out the whole form.
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
  resize?.observe(view);resize?.observe(node);
  node.querySelectorAll('[data-scroll-item]').forEach(item=>resize?.observe(item));
  const changes=typeof MutationObserver==='function'?new MutationObserver(schedule):null;
  changes?.observe(node,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open']});
  if(typeof media.addEventListener==='function')media.addEventListener('change',schedule);
  else media.addListener?.(schedule);
  if(!resize)window.addEventListener('resize',schedule);
  if(compactOnMobile||mobileOnly)measure();else schedule();
  return()=>{window.cancelAnimationFrame(frame);resize?.disconnect();changes?.disconnect();if(typeof media.removeEventListener==='function')media.removeEventListener('change',schedule);else media.removeListener?.(schedule);window.removeEventListener('resize',schedule);};
 },[initialItems,mobileItems,compactOnMobile,mobileOnly]);
 useLayoutEffect(()=>{if(viewport.current)viewport.current.scrollTop=0;},[resetKey]);
 return <div className={'ww-scroll-panel'+(mobileOnly?' ww-scroll-panel--mobile-only':compactOnMobile?' ww-scroll-panel--compact-mobile':'')+(className?' '+className:'')}>
  <div className="ww-scroll-panel-viewport" ref={viewport} role="region" aria-label={label} tabIndex={overflow?0:undefined}
   aria-describedby={overflow?hintId:undefined}>
   <div ref={content} className="ww-scroll-panel-content">{children}</div>
  </div>
  {(overflow||reserveHint)&&<p id={hintId} aria-hidden={!overflow} className={'ww-scroll-panel-hint'+(!overflow?' ww-scroll-panel-hint-reserved':'')}>Scroll to see more <span aria-hidden="true">↓</span></p>}
 </div>;
}
