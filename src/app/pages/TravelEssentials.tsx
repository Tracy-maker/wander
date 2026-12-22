import {lazy,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ESSENTIALS_CLOCK_PATH,ESSENTIALS_CURRENCY_PATH,ESSENTIALS_LABEL,ESSENTIALS_PATH,essentialsTool} from '../../utils/travelEssentialsNavigation';
import {TravelEssentialsVisitContext} from '../components/TravelEssentialsVisit';
import Weather from './Weather';
import WeatherAtmosphere,{type SkyScene} from './WeatherAtmosphere';
import ClockAtmosphere from './ClockAtmosphere';
import {clockAtmosphere,clockPhaseLabel,type ClockAtmosphereScene} from '../../utils/clockAtmosphere';
import TimeDisplay from './TimeDisplay';
const Currency=lazy(()=>import('./Currency'));
const tools=[
 {id:'weather',label:'Weather',path:ESSENTIALS_PATH,title:'Read the sky.',description:'Make a little room for whatever the day brings.',action:'Explore the forecast',background:'linear-gradient(125deg,#163f43,#376d70 67%,#739b91)'},
 {id:'clock',label:'World Clock',path:ESSENTIALS_CLOCK_PATH,title:'Find your moment.',description:'A morning somewhere. An evening back home.',action:'Explore world time',background:'linear-gradient(125deg,#182f43,#405d73 68%,#8b8e9d)'},
 {id:'currency',label:'Currency',path:ESSENTIALS_CURRENCY_PATH,title:'Make the little things count.',description:'Know what a coffee, a ticket or a day out is worth.',action:'Explore exchange rates',background:'linear-gradient(125deg,#3c4e43,#687762 68%,#a0906f)'}
] as const;

function ChapterArtwork({id}:{id:typeof tools[number]['id']}){
 // Decorative instrument drawings, independent of service data (no simulated forecasts, times or rates).
 const shared={fill:'none',stroke:'currentColor',strokeWidth:1.1};
 return <svg aria-hidden="true" focusable="false" viewBox="0 0 340 158" width="100%" height="100%" style={{display:'block',color:'#f6e9ce',overflow:'visible'}}>
  {id==='clock'?<g {...shared}>
   {[22,40,58].map(r=><circle key={r} cx="168" cy="78" r={r} opacity=".55"/>)}
   <ellipse data-draw cx="168" cy="78" rx="139" ry="31" transform="rotate(-15 168 78)" opacity=".48"/>
   <ellipse data-draw cx="168" cy="78" rx="139" ry="31" transform="rotate(15 168 78)" opacity=".36"/>
   <path data-draw d="M168 24V32M168 124V132M114 78H122M214 78H222M168 78L168 42M168 78L197 91" strokeWidth="2" strokeLinecap="round"/>
   <circle cx="168" cy="78" r="3" fill="currentColor"/><circle cx="306" cy="57" r="5" fill="currentColor"/>
  </g>:<g {...shared}>
   <circle cx="82" cy="79" r="43" strokeOpacity=".75"/><circle cx="82" cy="79" r="34" strokeOpacity=".35"/>
   <circle cx="257" cy="79" r="43" strokeOpacity=".75"/><circle cx="257" cy="79" r="34" strokeOpacity=".35"/>
   <path data-draw d="M118 60H221L211 52M221 60L211 68M221 100H118L128 92M118 100L128 108" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
   <g fill="currentColor" stroke="none" fontSize="27" fontWeight="500" textAnchor="middle"><text x="82" y="88">$</text><text x="257" y="88">€</text></g>
   <path strokeDasharray="3 7" d="M12 136H328"/>
  </g>}
 </svg>;
}

function EssentialsChapters({route,visit,tool,compact,sky,clockScene}:{route:ReturnType<typeof useLocation>;visit:React.ContextType<typeof TravelEssentialsVisitContext>;tool:ReturnType<typeof essentialsTool>;compact:boolean;sky:SkyScene;clockScene:ClockAtmosphereScene}){
 const selected=tools.find(chapter=>chapter.id===tool)??tools[0];
 const number=tools.indexOf(selected)+1;
 const scenic=selected.id==='weather'||selected.id==='clock';
 const stage=useRef<HTMLDivElement>(null),art=useRef<HTMLDivElement>(null),copy=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const scene=stage.current,visual=art.current,lettering=copy.current;
  if(!scene||!visual||!lettering||compact)return;
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  let frame:number|null=null;
  let animations:Animation[]=[];
  const reset=()=>{if(frame!==null)cancelAnimationFrame(frame);frame=null;visual.style.transform='';animations.forEach(animation=>animation.cancel());animations=[];};
  const paint=()=>{frame=null;if(preference.matches)return;const r=scene.getBoundingClientRect();const movement=Math.max(0,Math.min(1,(95-r.top)/Math.max(r.height,1)));visual.style.transform=`translateY(${movement*18}px) scale(${1+movement*.06})`;};
  const schedule=()=>{if(frame===null)frame=requestAnimationFrame(paint);};
  const start=()=>{reset();if(preference.matches)return;
   if(typeof visual.animate==='function'){
    animations=[lettering.animate([{opacity:.25,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:450,easing:'cubic-bezier(.2,.8,.2,1)'}),
     visual.animate([{opacity:.15,filter:'blur(3px)'},{opacity:1,filter:'blur(0)'}],{duration:650,easing:'ease-out'})];
    // The lines form on entry, while the page's real forecast/clock/converter stays usable.
    visual.querySelectorAll<SVGGeometryElement>('[data-draw]').forEach((line,i)=>{
     const length=line.getTotalLength();
     animations.push(line.animate([{strokeDasharray:String(length),strokeDashoffset:String(length)},{strokeDasharray:String(length),strokeDashoffset:'0'}],{duration:820,delay:i*75,easing:'ease-out',fill:'backwards'}));
    });
   }
   schedule();
  };
  start();window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);preference.addEventListener('change',start);
  return()=>{reset();window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);preference.removeEventListener('change',start);};
 },[selected.id,compact]);
 function openTool(){
  const heading=stage.current?.closest('main')?.querySelector<HTMLElement>('h1');
  if(!heading)return;
  heading.tabIndex=-1;heading.focus({preventScroll:true});
  const nav=document.querySelector('header.ww-nav')?.getBoundingClientRect().height??80;
  window.scrollTo({top:window.scrollY+heading.getBoundingClientRect().top-nav-16,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 }
 return <nav aria-label="Travel Essentials tools" style={{marginBottom:'clamp(1rem,3vw,2rem)'}}>
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:'8px 24px',paddingBottom:12,borderBottom:'1px solid var(--ww-line)'}}>
   <div><span className="ww-kicker">{ESSENTIALS_LABEL}</span><p className="ww-small" style={{margin:'3px 0 0'}}>Weather, time and money, wherever you go.</p></div>
   <div className="ww-control-segments" style={{inlineSize:'min(100%,26rem)'}}>
    {tools.map(({id,label,path})=>{
     const active=tool===id;
     const restored=id==='weather'?visit?.weatherRoute:undefined;
     return <Link key={id} className="ww-control" data-variant="tab" to={active?{pathname:route.pathname,search:route.search,hash:route.hash}:restored??path}
       state={active?route.state:restored?.state} replace={active} style={{paddingInline:6,transition:'background-color .2s,color .2s',...(active?{background:'#e5efe7',color:'var(--ww-dark)',borderColor:'var(--ww-teal)'}:{})}} aria-current={active?'page':undefined}>{label}</Link>;
    })}
   </div>
  </div>
  {!compact&&<div ref={stage} data-essentials-chapter={selected.id} style={{marginTop:14,borderRadius:24,overflow:'hidden',position:'relative',isolation:'isolate',minHeight:scenic?'clamp(214px,25vw,315px)':undefined,background:selected.background,color:'#fffef9',display:'flex',alignItems:'center',flexWrap:'wrap',gap:16,padding:'clamp(18px,3.5vw,34px)'}}>
   {scenic&&<><div ref={art} data-essentials-art aria-hidden="true" style={{position:'absolute',inset:0,zIndex:-2}}>{selected.id==='weather'?<WeatherAtmosphere sky={sky}/>:<ClockAtmosphere scene={clockScene}/>}</div><div aria-hidden="true" style={{position:'absolute',inset:0,zIndex:-1,background:'linear-gradient(90deg,rgba(14,34,44,.93) 0%,rgba(14,34,44,.69) 44%,rgba(14,34,44,.03) 100%)'}}/></>}
   <div ref={copy} style={{flex:'1 1 260px',minWidth:0,maxWidth:scenic?480:undefined}}>
    <span className="ww-kicker" style={{color:'#f6e9ce'}}>0{number} / 03 · {selected.label}</span>
    <h2 style={{fontSize:'clamp(1.6rem,3vw,2.4rem)',lineHeight:1.13,letterSpacing:'-.035em',fontWeight:750,margin:'6px 0 5px'}}>{selected.title}</h2>
    <p style={{fontSize:14,margin:0,color:'#f2f5ec'}}>{selected.description}</p>{selected.id==='clock'&&<p style={{fontSize:13,color:'#e5e9dc',margin:'8px 0 0'}}>{clockScene.city} · {clockPhaseLabel[clockScene.phase]} <span style={{opacity:.8}}>(approximate daylight)</span></p>}
    <button type="button" onClick={openTool} style={{display:'inline-flex',gap:9,alignItems:'center',minHeight:44,fontSize:14,fontWeight:700,marginTop:8,color:'#fff6d9'}}>{selected.action}<span aria-hidden="true">↓</span></button>
   </div>
   {!scenic&&<div ref={art} data-essentials-art aria-hidden="true" style={{flex:'1 1 170px',height:'clamp(70px,12vw,164px)',minWidth:0,opacity:1}}><ChapterArtwork id={selected.id}/></div>}
  </div>}
 </nav>;
}

export default function TravelEssentials(){
 const route=useLocation();
 const tool=essentialsTool(route.pathname);
 const [sky,setSky]=useState<SkyScene>('neutral');
 const [clockScene,setClockScene]=useState<ClockAtmosphereScene>(()=>clockAtmosphere(new Date()));
 const visit=useContext(TravelEssentialsVisitContext);
 useLayoutEffect(()=>{if(visit&&tool==='weather')visit.weatherRoute=route;},[route,tool,visit]);
 const compact=tool==='weather'&&new URLSearchParams(route.search).has('date');
 const switcher=<EssentialsChapters route={route} visit={visit} tool={tool} compact={compact} sky={sky} clockScene={clockScene}/>;
 // Render only the selected tool: unselected tools must not request data or ask for location.
 if(tool==='currency')return <Currency switcher={switcher}/>;
 if(tool==='clock')return <TimeDisplay switcher={switcher} onAtmosphereChange={setClockScene}/>;
 return <Weather switcher={switcher} onSkyChange={setSky}/>;
}
