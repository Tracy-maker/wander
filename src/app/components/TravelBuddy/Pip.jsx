import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import PipMascot from './PipMascot';
import PipGreetings,{useGreetingPreference} from './PipGreetings';
import {greetingFor} from '../../../utils/pipGreetings.mjs';
import {DOCKS,clampPosition,readPipPreferences} from '../../../utils/pipPosition.mjs';
const dailyMessage='Aww, my lovely traveler! I’m a little tired and my free allowance is all used up for today. Time for a tiny rest! If you have more questions, jot them down in your little notebook and bring them to me tomorrow (after midnight UTC). I’m so happy I could help you today. Keep smiling and enjoy your day! ♡';
const busyMessage='Pip is a little busy. Try again in a moment.';
const topics={'/':'Plan a trip','/maps':'Find local food','/attractions':'Discover things to do','/weather':'What should I pack?','/events':'Find events','/time':'Understand local time','/trip':'Plan my itinerary'};
const labels={left:'Left',right:'Right',top:'Top',bottom:'Bottom',float:'Floating · drag anywhere'};
const viewport=()=>({width:window.innerWidth,height:window.innerHeight});
export default function Pip({children}){
 const {pathname}=useLocation(),topic=topics[pathname]||'Explore a destination';
 const [prefs,setPrefs]=useState(()=>readPipPreferences(window.localStorage));
 const [view,setView]=useState(viewport),[open,setOpen]=useState(false),[settings,setSettings]=useState(false);
 const [greetings,setGreetings]=useGreetingPreference(),[dragging,setDragging]=useState(false);
 const [question,setQuestion]=useState(''),[messages,setMessages]=useState([]),[busy,setBusy]=useState(false),[destination,setDestination]=useState(null);
 const request=useRef(null),gesture=useRef(null),suppressClick=useRef(false),panel=useRef(null),launcher=useRef(null),input=useRef(null),messageList=useRef(null),restoreFocus=useRef(false);
 const update=useCallback(patch=>setPrefs(old=>({...old,...patch})),[]);
 useEffect(()=>{try{localStorage.setItem('wanderwhiz.pip.v2',JSON.stringify(prefs));}catch{}},[prefs]);
 useEffect(()=>{const resize=()=>setView(viewport());window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
 useEffect(()=>()=>request.current?.abort(),[]);
 useEffect(()=>{if(open)input.current?.focus({preventScroll:true});else if(restoreFocus.current){launcher.current?.focus({preventScroll:true});restoreFocus.current=false;}},[open]);
 useEffect(()=>{if(messageList.current)messageList.current.scrollTop=messageList.current.scrollHeight;},[messages,busy,open]);
 const ask=useCallback(async(text,location=null)=>{
  const q=text.trim();if(!q||request.current)return;
  const controller=new AbortController();request.current=controller;
  const timer=setTimeout(()=>controller.abort(),30000);
  setQuestion('');setBusy(true);setMessages(m=>[...m,{role:'You',text:q}]);
  try{
   const res=await fetch(process.env.REACT_APP_AGENT_URL||'/api/travel-agent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q.slice(0,500),location}),signal:controller.signal});
   const data=await res.json().catch(()=>({}));
   if(!res.ok||typeof data.answer!=='string')throw Error(data.code==='DAILY_LIMIT'?dailyMessage:res.status===429?busyMessage:'Live AI is unavailable right now. You can still explore the travel tools.');
   setMessages(m=>[...m,{role:'Pip',text:data.answer}]);
  }catch(e){setMessages(m=>[...m,{role:'Pip',text:controller.signal.aborted?'Pip took a little too long. Please try again.':[dailyMessage,busyMessage].includes(e.message)?e.message:'Live AI is unavailable right now. You can still explore the travel tools.'}]);}
  finally{clearTimeout(timer);if(request.current===controller){request.current=null;setBusy(false);}}
 },[]);
 useEffect(()=>{const show=e=>{setOpen(true);if(e.detail?.location)setDestination(e.detail.location);if(e.detail?.question)ask(e.detail.question,e.detail.location||null);};window.addEventListener('pip-open',show);return()=>window.removeEventListener('pip-open',show);},[ask]);
 const close=()=>{restoreFocus.current=true;setOpen(false);setSettings(false);};
 useEffect(()=>{if(!open)return;const escape=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){restoreFocus.current=true;setOpen(false);setSettings(false);}};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[open]);
 const launchBox={width:76,height:76},panelBox={width:Math.min(384,view.width-16),height:Math.min(520,view.height-16)};
 const freeLaunch=clampPosition(prefs.launcher,view,launchBox),freePanel=clampPosition(prefs.panel||{x:view.width-panelBox.width-16,y:view.height-panelBox.height-16},view,panelBox);
 function startDrag(e,kind){
  if(e.button!==0||!e.isPrimary)return;
  if(kind==='panel'&&prefs.dock!=='float')return;
  const el=kind==='launcher'?launcher.current:panel.current,rect=el.getBoundingClientRect();
  suppressClick.current=false;gesture.current={kind,id:e.pointerId,x:e.clientX,y:e.clientY,left:rect.left,top:rect.top,width:rect.width,height:rect.height,moved:false};e.currentTarget.setPointerCapture(e.pointerId);
 }
 function moveDrag(e){
  const g=gesture.current;if(!g||g.id!==e.pointerId)return;
  const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(!g.moved&&Math.hypot(dx,dy)<6)return;
  g.moved=true;suppressClick.current=true;setDragging(true);
  const point=clampPosition({x:g.left+dx,y:g.top+dy},viewport(),{width:g.width,height:g.height});
  update({dock:'float',[g.kind]:point});
 }
 function endDrag(e){if(gesture.current?.id===e.pointerId){gesture.current=null;setDragging(false);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
 function moveKey(e,kind){if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const rect=(kind==='launcher'?launcher.current:panel.current).getBoundingClientRect();const step=e.shiftKey?48:16;const point=clampPosition({x:rect.left+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),y:rect.top+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)},viewport(),{width:rect.width,height:rect.height});update({dock:'float',[kind]:point});}
 const handlers=kind=>({onPointerDown:e=>startDrag(e,kind),onPointerMove:moveDrag,onPointerUp:endDrag,onPointerCancel:endDrag,onLostPointerCapture:endDrag,onKeyDown:e=>moveKey(e,kind)});
 return <div className="pip-layout"><div className="pip-content">{children}</div>{open?<aside ref={panel} className={'pip-panel pip-'+prefs.dock} style={{'--pip-size':prefs.size+'%',...(prefs.dock==='float'?{left:freePanel.x,top:freePanel.y,width:panelBox.width,height:panelBox.height}:{})}} aria-label="Pip travel assistant">
 <header><div className="pip-panel-name"><PipMascot/><strong>Pip · Your travel buddy</strong></div><button className="pip-move" aria-label="Move Pip panel" title="Drag in Floating mode or use arrow keys" {...handlers('panel')}>⠿</button><button aria-label="Pip settings" aria-expanded={settings} onClick={()=>setSettings(s=>!s)}>⚙</button><button aria-label="Minimise Pip" onClick={close}>−</button></header>
 {settings&&<div className="pip-settings"><label>Position <select aria-label="Pip position" value={prefs.dock} onChange={e=>update({dock:e.target.value})}>{DOCKS.map(d=><option key={d} value={d}>{labels[d]}</option>)}</select></label>{prefs.dock!=='float'&&<label>Size <input aria-label="Pip size" type="range" min="26" max="45" value={prefs.size} onChange={e=>update({size:Number(e.target.value)})}/></label>}<button onClick={()=>update({dock:'right',size:32,launcher:null,panel:null})}>Reset position</button><label className="pip-greeting-toggle"><input type="checkbox" checked={greetings} onChange={e=>setGreetings(e.target.checked)}/> Friendly greetings</label><small>Drag Pip to move freely. Your preference is saved on this device.</small></div>}
 <div className="pip-messages" ref={messageList} aria-live="polite"><p>{greetings?greetingFor(new Date()).text:"Hi! I'm Pip. Let's explore together."}</p><button onClick={()=>{setQuestion(topic);input.current?.focus();}}>{topic}</button>{destination&&<p className="pip-location">Destination: {destination.label}<button onClick={()=>setDestination(null)} aria-label="Clear destination">×</button></p>}{messages.map((m,i)=><p key={i}><b>{m.role}: </b>{m.text}</p>)}{busy&&<p role="status">Thinking…</p>}<nav aria-label="Pip shortcuts"><Link to="/maps">Food</Link> · <Link to="/attractions">Places</Link> · <Link to="/trip">My trip</Link></nav></div>
 <form onSubmit={e=>{e.preventDefault();ask(question,destination);}}><input ref={input} aria-label="Ask Pip" maxLength={500} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask Pip…"/><button disabled={busy||!question.trim()}>Send</button></form><small className="pip-privacy">Free AI · Daily limits apply. Questions and selected destinations are shared with the chat service.</small></aside>:<button ref={launcher} className={'pip-launch pip-launch-'+prefs.dock} style={prefs.dock==='float'?{left:freeLaunch.x,top:freeLaunch.y}:{}} aria-label="Ask Pip" title="Ask Pip · drag to move" {...handlers('launcher')} onClick={e=>{if(suppressClick.current&&e.detail!==0){suppressClick.current=false;return;}setOpen(true);}}><span className="pip-bob"><PipMascot/></span><span>Ask Pip</span></button>}<PipGreetings enabled={greetings} open={open} dragging={dragging} launcher={launcher} positionKey={JSON.stringify([prefs.dock,prefs.launcher,view])}/></div>;
}
