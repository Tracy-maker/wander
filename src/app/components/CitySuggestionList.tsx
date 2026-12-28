import {useLayoutEffect,useRef} from 'react';
import ScrollablePanel from './ScrollablePanel';

type Props={id:string;active:number;options:{key:string;label:string}[];onPick:(key:string)=>void};

export default function CitySuggestionList({id,active,options,onPick}:Props){
 const touchStart=useRef<{id:number;key:string;x:number;y:number}|null>(null);
 const list=useRef<HTMLUListElement>(null);
 useLayoutEffect(()=>{
  const item=list.current?.children[active];
  if(!item||!list.current)return;
  const parent=list.current.closest<HTMLElement>('.ww-scroll-panel-viewport');
  const viewport=parent&&parent.clientHeight&&parent.scrollHeight>parent.clientHeight+1?parent:list.current;
  const row=item.getBoundingClientRect(),bounds=viewport.getBoundingClientRect();
  if(row.bottom>bounds.bottom||row.top<bounds.top)
   viewport.scrollTop+=row.bottom>bounds.bottom?row.bottom-bounds.bottom:row.top-bounds.top;
 },[active,options.length]);
 return <ScrollablePanel label="City suggestion list" initialItems={4} className="ww-city-suggestions-panel" mobileOnly>
 <ul ref={list} role="listbox" aria-label="Suggested cities" id={id} className="ww-city-typeahead-list">
  {options.map(({key,label},index)=><li data-scroll-item role="option" aria-selected={index===active} key={key} id={id+'-'+index}
   onPointerDown={event=>{
    event.preventDefault();
    if(event.pointerType==='touch')touchStart.current={id:event.pointerId,key,x:event.clientX,y:event.clientY};
   }}
   onPointerCancel={()=>{touchStart.current=null;}}
   onPointerUp={event=>{
    const start=touchStart.current;
    touchStart.current=null;
    if(event.pointerType==='touch'&&start?.id===event.pointerId&&start.key===key&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<12)onPick(key);
   }}
   onClick={()=>onPick(key)}>
   {label}
  </li>)}
 </ul></ScrollablePanel>;
}
