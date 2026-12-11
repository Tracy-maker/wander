import React,{useCallback,useEffect,useRef,useState} from 'react';
import type {CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode} from 'react';
import type {ItineraryDraft} from '../../../utils/pipItinerary.mjs';
import type {PipPreferences} from '../../../utils/pipPosition.mjs';
import {Link,useLocation} from 'react-router-dom';
import {validateItinerary,saveItinerary} from '../../../utils/pipItinerary.mjs';
import PipMascot from './PipMascot';
import PipGreetings,{useGreetingPreference} from './PipGreetings';
import {greetingFor} from '../../../utils/pipGreetings.mjs';
import {quickReplies,smallTalk,offlineMoodReply} from '../../../utils/pipSmallTalk.mjs';
import {directClock,globalClock,looksLikeToolCall} from '../../../utils/pipDirectTools.mjs';
import {clampPosition,readPipPreferences} from '../../../utils/pipPosition.mjs';
type Destination = {lat: number; lng: number; label: string};
type Message = {role: 'You' | 'Pip'; text: string; error?: boolean; to?: string; action?: string};
type DragTarget = 'launcher' | 'panel';
type DragGesture = {kind: DragTarget; id: number; x: number; y: number; left: number; top: number; width: number; height: number; moved: boolean};
const topics: Record<string,string>={'/':'Plan a trip','/maps':'Find local food','/attractions':'Discover things to do','/weather':'What should I pack?','/events':'Find events','/time':'Understand local time','/trip':'Plan my itinerary'};
const planRequest=(text: string)=>/\b(?:itinerary|(?:plan|make|create).{0,45}(?:trip|travel)|travel plan)\b|行程|旅行计划/i.test(text);
const viewport=()=>({width:window.innerWidth,height:window.innerHeight});
export default function Pip({children}: {children: ReactNode}){
 const {pathname}=useLocation(),topic=topics[pathname]||'Explore a destination';
 const [prefs,setPrefs]=useState(()=>readPipPreferences(window.localStorage));
 const [view,setView]=useState(viewport),[open,setOpen]=useState(false),[settings,setSettings]=useState(false);
 const [greetings,setGreetings]=useGreetingPreference(),[dragging,setDragging]=useState(false);
 const [draft,setDraft]=useState<ItineraryDraft | null>(null),[saveError,setSaveError]=useState('');
 const [question,setQuestion]=useState(''),[messages,setMessages]=useState<Message[]>([]),[busy,setBusy]=useState(false),[destination,setDestination]=useState<Destination | null>(null);
 const conversation=useRef<Message[]>([]);
 useEffect(()=>{conversation.current=messages;},[messages]);
 const request=useRef<AbortController | null>(null),gesture=useRef<DragGesture | null>(null),suppressClick=useRef(false),panel=useRef<HTMLElement>(null),launcher=useRef<HTMLButtonElement>(null),input=useRef<HTMLInputElement>(null),messageList=useRef<HTMLDivElement>(null),restoreFocus=useRef(false);
 const update=useCallback((patch: Partial<PipPreferences>)=>setPrefs(old=>({...old,...patch})),[]);
 useEffect(()=>{try{localStorage.setItem('wanderwhiz.pip.v2',JSON.stringify(prefs));}catch{}},[prefs]);
 useEffect(()=>{const resize=()=>setView(viewport());window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
 useEffect(()=>()=>request.current?.abort(),[]);
 useEffect(()=>{if(open)input.current?.focus({preventScroll:true});else if(restoreFocus.current){launcher.current?.focus({preventScroll:true});restoreFocus.current=false;}},[open]);
 useEffect(()=>{if(messageList.current)messageList.current.scrollTop=messageList.current.scrollHeight;},[messages,busy,open]);
 const ask=useCallback(async(text: string,location: Destination | null=null)=>{
  const q=text.trim();if(!q||request.current)return;
  const local=smallTalk(q)||directClock(q);if(local){setQuestion('');setMessages(m=>[...m,{role:'You',text:q},{role:'Pip',...local}]);return;}
  const historyAtRequest=conversation.current;
  const prior=historyAtRequest.filter((m,i,all)=>!m.error&&!(m.role==='You'&&all[i+1]?.error)).slice(-6).map(m=>({role:m.role==='You'?'user':'assistant',content:m.text.slice(0,500)}));
  const controller=new AbortController();request.current=controller;
  const timer=setTimeout(()=>controller.abort(),30000);
  setQuestion('');setBusy(true);setMessages(m=>[...m,{role:'You',text:q}]);
  const wantsPlan=planRequest(q)||historyAtRequest.filter(m=>m.role==='You').slice(-3).some(m=>planRequest(m.text));
  const tryAgain=(text: string,showManual=wantsPlan)=>{
   setQuestion(current=>current||q);
   setMessages(m=>[...m,{role:'Pip',error:true,text,...(showManual?{to:'/trip#trip-starter',action:'Make a plan without Pip'}:{})}]);
  };
  try{
   const cityClock=await globalClock(q,{signal:controller.signal});
   if(cityClock){setMessages(m=>[...m,{role:'Pip',...cityClock}]);return;}
   const res=await fetch(process.env.REACT_APP_AGENT_URL||'/api/travel-agent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q.slice(0,500),location,history:prior}),signal:controller.signal});
   const data=await res.json().catch(()=>({})) as {answer?: unknown; itineraryIncomplete?: unknown; itinerary?: Record<string,unknown>};
   if(!res.ok||typeof data.answer!=='string')throw Object.assign(Error('Chat unavailable'),{status:res.status});
   if(data.itineraryIncomplete){tryAgain(data.answer,true);return;}
   const reply: Message={role:'Pip',text:looksLikeToolCall(data.answer)?"I couldn't get a reliable answer just now. Could you try again?":data.answer};
   if(data.itinerary){
    try{
     setDraft(validateItinerary({...data.itinerary,conversation:[...historyAtRequest,{role:'You',text:q},reply]}));
     setSaveError('');
    }catch{tryAgain("I couldn't finish your plan. Send your request again and I'll give it another go.",true);return;}
   }
   setMessages(m=>[...m,reply]);
  }catch(e){
   const support=offlineMoodReply(q);if(support){setMessages(m=>[...m,{role:'Pip',text:support}]);return;}
   const {status}=e as {status?: number};
   tryAgain(status===429?"I’m a bit busy right now. Wait a little, then send your message again.":status===403?"Open WanderWhiz in its own tab and send your message again.":wantsPlan?"I couldn’t finish your plan. Send your request again and I’ll give it another go.":"I couldn’t answer just now. Send your message again and I’ll try again.");
  }
  finally{clearTimeout(timer);if(request.current===controller){request.current=null;setBusy(false);}}
 },[]);
 useEffect(()=>{const show=(event: Event)=>{const e=event as CustomEvent<{location?: Destination; question?: string}>;update({panel:null});setOpen(true);if(e.detail?.location)setDestination(e.detail.location);if(e.detail?.question)ask(e.detail.question,e.detail.location||null);};window.addEventListener('pip-open',show);return()=>window.removeEventListener('pip-open',show);},[ask,update]);
 const close=()=>{restoreFocus.current=true;setOpen(false);setSettings(false);};
 useEffect(()=>{if(!open)return;const escape=(e: KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){restoreFocus.current=true;setOpen(false);setSettings(false);}};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[open]);
 const launchBox={width:76,height:76},panelBox={width:Math.max(1,Math.min(384,view.width-16)),height:Math.max(1,Math.min(520,view.height-16))};
 const freeLaunch=clampPosition(prefs.launcher,view,launchBox);
 const anchor={x:freeLaunch.x+panelBox.width<=view.width-8?freeLaunch.x:freeLaunch.x+launchBox.width-panelBox.width,y:freeLaunch.y+launchBox.height+8+panelBox.height<=view.height-8?freeLaunch.y+launchBox.height+8:freeLaunch.y-panelBox.height-8};
 const freePanel=clampPosition(prefs.panel||anchor,view,panelBox);
 function startDrag(e: ReactPointerEvent<HTMLElement>,kind: DragTarget){
  if(e.button!==0||!e.isPrimary)return;
  const el=kind==='launcher'?launcher.current:panel.current,rect=el!.getBoundingClientRect();
  suppressClick.current=false;gesture.current={kind,id:e.pointerId,x:e.clientX,y:e.clientY,left:rect.left,top:rect.top,width:rect.width,height:rect.height,moved:false};e.currentTarget.setPointerCapture(e.pointerId);
 }
 function moveDrag(e: ReactPointerEvent<HTMLElement>){
  const g=gesture.current;if(!g||g.id!==e.pointerId)return;
  const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(!g.moved&&Math.hypot(dx,dy)<6)return;
  g.moved=true;suppressClick.current=true;setDragging(true);
  const point=clampPosition({x:g.left+dx,y:g.top+dy},viewport(),{width:g.width,height:g.height});
  update({dock:'float',[g.kind]:point});
 }
 function endDrag(e: ReactPointerEvent<HTMLElement>){if(gesture.current?.id===e.pointerId){gesture.current=null;setDragging(false);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
 function moveKey(e: ReactKeyboardEvent<HTMLElement>,kind: DragTarget){if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const rect=(kind==='launcher'?launcher.current:panel.current)!.getBoundingClientRect();const step=e.shiftKey?48:16;const point=clampPosition({x:rect.left+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),y:rect.top+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)},viewport(),{width:rect.width,height:rect.height});update({dock:'float',[kind]:point});}
 const handlers=(kind: DragTarget)=>({onPointerDown:(e: ReactPointerEvent<HTMLElement>)=>startDrag(e,kind),onPointerMove:moveDrag,onPointerUp:endDrag,onPointerCancel:endDrag,onLostPointerCapture:endDrag,onKeyDown:(e: ReactKeyboardEvent<HTMLElement>)=>moveKey(e,kind)});
 return <div className="pip-layout"><div className="pip-content">{children}</div>{open?<aside ref={panel} className={'pip-panel pip-'+prefs.dock} style={{'--pip-size':prefs.size+'%',...(prefs.dock==='float'?{left:freePanel.x,top:freePanel.y,width:panelBox.width,height:panelBox.height}:{})} as CSSProperties} aria-label="Pip travel assistant">
 <header><div className="pip-panel-name"><PipMascot/><strong>Pip · Your travel buddy</strong></div><button className="pip-move" aria-label="Move Pip panel" title="Drag anywhere or use arrow keys" {...handlers('panel')}>⠿</button><button aria-label="Pip settings" aria-expanded={settings} onClick={()=>setSettings(s=>!s)}>⚙</button><button aria-label="Minimise Pip" onClick={close}>−</button></header>
 {settings&&<div className="pip-settings"><label className="pip-greeting-toggle"><input type="checkbox" checked={greetings} onChange={e=>setGreetings(e.target.checked)}/> Friendly greetings</label><small>Drag Pip or its chat window anywhere. Use arrow keys to move it. Your position is saved on this device.</small></div>}
 <div className="pip-messages" ref={messageList} aria-live="polite"><p>{greetings?greetingFor(new Date()).text:"Hi! I'm Pip. Let's explore together."}</p><div className="pip-quick" aria-label="Chat with Pip">{quickReplies.map(q=><button key={q} disabled={busy} onClick={()=>ask(q)}>{q}</button>)}<button disabled={busy} onClick={()=>{setQuestion(topic);input.current?.focus();}}>{topic}</button></div>{destination&&<p className="pip-location">Destination: {destination.label}<button onClick={()=>setDestination(null)} aria-label="Clear destination">×</button></p>}{messages.map((m,i)=><p key={i} style={{whiteSpace:'pre-wrap'}}><b>{m.role}: </b>{m.role==='Pip'?String(m.text).split(/(\*\*[^*]+\*\*)/g).map((part,j)=>part.startsWith('**')&&part.endsWith('**')?<strong key={j}>{part.slice(2,-2)}</strong>:<React.Fragment key={j}>{part}</React.Fragment>):m.text}{m.to&&<><br/><Link to={m.to} onClick={m.to==='/trip#trip-starter'?close:undefined}>{m.action} →</Link></>}</p>)}{draft&&<section className="ww-panel"><h3>{draft.destination}</h3><label>Accommodation or area <input value={draft.accommodation||''} onChange={e=>setDraft(d=>({...d!,accommodation:e.target.value}))} placeholder="Hotel or neighbourhood"/></label><label>Transport <select value={draft.transport||''} onChange={e=>setDraft(d=>({...d!,transport:e.target.value}))}><option value="">Choose transport</option><option>Walking</option><option>Public transport</option><option>Driving</option></select></label><p>Accommodation and transport are saved for reference; route times are not yet verified.</p><p>{draft.days.length} days · {draft.currency} {draft.budget} budget</p><p>Suggested activities and estimated costs require confirmation.</p><button type="button" onClick={()=>{try{const p=saveItinerary(window.localStorage,draft);setDraft(null);setSaveError('');setMessages(m=>[...m,{role:'Pip',text:'Your itinerary is saved!',to:'/trip/pip/'+p.id,action:'View my itinerary'}]);}catch(e){setSaveError((e as Error).message||'I couldn’t save that plan. Check whether your browser allows this site to save data.');}}}>Save itinerary</button> <button type="button" onClick={()=>{setDraft(null);setSaveError('');}}>Discard</button></section>}{saveError&&<p role="alert">{saveError}</p>}{busy&&<p role="status">Generating… This may take a little longer.</p>}<nav aria-label="Pip shortcuts"><Link to="/maps">Food</Link> · <Link to="/attractions">Places</Link> · <Link to="/trip">My trip</Link></nav></div>
 <form onSubmit={e=>{e.preventDefault();ask(question,destination);}}><input ref={input} aria-label="Ask Pip" maxLength={500} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask Pip…"/><button disabled={busy||!question.trim()}>Send</button></form><small className="pip-privacy">Your recent messages and chosen destination may be sent to the service that helps Pip answer.</small></aside>:<button ref={launcher} className={'pip-launch pip-launch-'+prefs.dock} style={prefs.dock==='float'?{left:freeLaunch.x,top:freeLaunch.y}:{}} aria-label="Ask Pip" title="Chat with Pip · drag anywhere" {...handlers('launcher')} onClick={e=>{if(suppressClick.current&&e.detail!==0){suppressClick.current=false;return;}update({panel:null});setOpen(true);}}><span className="pip-bob"><PipMascot/></span><span>Ask Pip</span></button>}<PipGreetings enabled={greetings} open={open} dragging={dragging} launcher={launcher} positionKey={JSON.stringify([prefs.dock,prefs.launcher,view])}/></div>;
}
