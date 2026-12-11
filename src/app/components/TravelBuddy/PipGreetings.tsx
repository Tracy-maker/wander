import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {RefObject} from 'react';
import {Link} from 'react-router-dom';
import {greetingFor,bubblePosition,GREETING_GAP,GREETING_DURATION} from '../../../utils/pipGreetings.mjs';
const key='wanderwhiz.pip.greetings';
export function useGreetingPreference(){
 const [enabled,setEnabled]=useState(()=>{try{return localStorage.getItem(key)!=='off';}catch{return true;}});
 useEffect(()=>{try{localStorage.setItem(key,enabled?'on':'off');}catch{}},[enabled]);
 return [enabled,setEnabled] as const;
}
export default function PipGreetings({enabled,open,launcher,positionKey,dragging}: {enabled: boolean; open: boolean; launcher: RefObject<HTMLElement>; positionKey: unknown; dragging: boolean}){
 const [message,setMessage]=useState<ReturnType<typeof greetingFor> | null>(null),[point,setPoint]=useState<{x: number; y: number} | null>(null);
 const bubble=useRef<HTMLElement>(null),index=useRef(Math.floor(Math.random()*100)),last=useRef(0),hide=useRef<ReturnType<typeof setTimeout>>();
 const paused=useRef(open||dragging);paused.current=open||dragging;
 useEffect(()=>{
  if(!enabled||open||dragging){setMessage(null);return;}
  function show(){
   if(paused.current||document.hidden||document.querySelector('dialog[open]')||Date.now()-last.current<GREETING_GAP)return;
   last.current=Date.now();setMessage(greetingFor(new Date(),index.current++));
   clearTimeout(hide.current);hide.current=setTimeout(()=>setMessage(null),GREETING_DURATION);
  }
  const first=setTimeout(show,1800),interval=setInterval(show,30000);
  const resume=()=>{if(!document.hidden)show();else setMessage(null);};
  document.addEventListener('visibilitychange',resume);
  return()=>{clearTimeout(first);clearInterval(interval);clearTimeout(hide.current);document.removeEventListener('visibilitychange',resume);};
 },[enabled,open,dragging]);
 useLayoutEffect(()=>{
  if(!message||!bubble.current||!launcher.current)return;
  const move=()=>{if(!bubble.current||!launcher.current)return;const rect=launcher.current.getBoundingClientRect(),b=bubble.current.getBoundingClientRect();setPoint(bubblePosition(rect,{width:window.innerWidth,height:window.innerHeight},b.width,b.height));};
  move();window.addEventListener('resize',move);return()=>window.removeEventListener('resize',move);
 },[message,launcher,positionKey]);
 if(!message||!enabled||open||dragging)return null;
 return <aside ref={bubble} className="pip-greeting" aria-label="Pip's little hello" data-period={message.period} style={{left:point?.x??10,top:point?.y??10,visibility:point?'visible':'hidden'}}><div className="pip-greeting-top"><span aria-hidden="true">✦</span><b>Pip says hello!</b><button type="button" aria-label="Dismiss Pip greeting" onClick={()=>setMessage(null)}>×</button></div><p aria-live="polite">{message.text}</p>{message.to&&<Link to={message.to} onClick={()=>setMessage(null)}>{message.action} <span aria-hidden="true">→</span></Link>}</aside>;
}
