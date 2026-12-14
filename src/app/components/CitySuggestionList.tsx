import {useRef} from 'react';

type Props={id:string;active:number;options:{key:string;label:string}[];onPick:(index:number)=>void};

export default function CitySuggestionList({id,active,options,onPick}:Props){
 const touchStart=useRef<{id:number;x:number;y:number}|null>(null);
 return <ul role="listbox" aria-label="Suggested cities" id={id} className="ww-city-typeahead-list">
  {options.map(({key,label},index)=><li role="option" aria-selected={index===active} key={key} id={id+'-'+index}
   onPointerDown={event=>{
    event.preventDefault();
    if(event.pointerType==='touch')touchStart.current={id:event.pointerId,x:event.clientX,y:event.clientY};
   }}
   onPointerCancel={()=>{touchStart.current=null;}}
   onPointerUp={event=>{
    const start=touchStart.current;
    touchStart.current=null;
    if(event.pointerType==='touch'&&start?.id===event.pointerId&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<12)onPick(index);
   }}
   onClick={()=>onPick(index)}>
   {label}
  </li>)}
 </ul>;
}
