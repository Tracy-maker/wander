import {useEffect,useId,useRef} from 'react';
import type {ClockAtmosphereScene,ClockPhase} from '../../utils/clockAtmosphere';

const palettes:Record<ClockPhase,{top:string;air:string;horizon:string;ridge:string;ground:string;light:string}>={
 dawn:{top:'#2d3f5a',air:'#756179',horizon:'#d9957a',ridge:'#606b79',ground:'#334451',light:'#ffe0ab'},
 day:{top:'#336581',air:'#78a8ad',horizon:'#d5ccb0',ridge:'#5d8790',ground:'#315f65',light:'#fff0c0'},
 dusk:{top:'#26354c',air:'#79596b',horizon:'#d48972',ridge:'#62556e',ground:'#30394f',light:'#ffd8a4'},
 night:{top:'#0e1a31',air:'#1b3353',horizon:'#435875',ridge:'#304864',ground:'#192e47',light:'#e2edf6'}
};
const stars=[[522,51],[568,84],[609,38],[625,122],[670,57],[702,25],[730,67],[755,45],[790,28],[803,98],[833,64],[869,105],[881,34],[925,53],[966,29],[977,85]];

export default function ClockAtmosphere({scene}: {scene:ClockAtmosphereScene}){
 const id=useId(),art=useRef<SVGSVGElement>(null),celestial=useRef<SVGGElement>(null);
 const colors=palettes[scene.phase],night=scene.phase==='night';
 const travel=night?((scene.minute+360)%1440)/1440:Math.max(.02,Math.min(.98,(scene.minute-300)/840));
 const x=520+travel*421,y=238-172*Math.sin(travel*Math.PI);
 useEffect(()=>{
  const frame=art.current,body=celestial.current;
  if(!frame||!body||typeof frame.animate!=='function')return;
  const preference=matchMedia('(prefers-reduced-motion: reduce)'),bounds=frame.getBoundingClientRect();
  if(preference.matches||document.hidden||bounds.bottom<=0||bounds.top>=innerHeight)return;
  const animations=[frame.animate([{opacity:.27},{opacity:1}],{duration:700,easing:'ease-out'}),
   body.animate([{transform:'translateY(12px)',opacity:.4},{transform:'translateY(0)',opacity:1}],{duration:830,easing:'cubic-bezier(.2,.65,.25,1)'})];
  const stop=()=>animations.forEach(animation=>animation.cancel());
  const motionChanged=()=>{if(preference.matches)stop();};
  const visibilityChanged=()=>{if(document.hidden)stop();};
  const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>!entry.isIntersecting))stop();});
  observer.observe(frame);preference.addEventListener('change',motionChanged);document.addEventListener('visibilitychange',visibilityChanged);
  return()=>{stop();observer.disconnect();preference.removeEventListener('change',motionChanged);document.removeEventListener('visibilitychange',visibilityChanged);};
 },[scene.phase,scene.city]);
 return <svg ref={art} aria-hidden="true" focusable="false" data-clock-scene={scene.phase} data-clock-minute={scene.minute}
  viewBox="0 0 1000 350" preserveAspectRatio="xMaxYMid slice" style={{display:'block',width:'100%',height:'100%'}}>
  <defs>
   <linearGradient id={id+'-sky'} x2="0" y2="1"><stop stopColor={colors.top}/><stop offset=".55" stopColor={colors.air}/><stop offset=".85" stopColor={colors.horizon}/><stop offset="1" stopColor={colors.ground}/></linearGradient>
   <radialGradient id={id+'-halo'}><stop stopColor={colors.light} stopOpacity={night?.26:.46}/><stop offset="1" stopColor={colors.light} stopOpacity="0"/></radialGradient>
   <linearGradient id={id+'-sea'} x2="0" y2="1"><stop stopColor={colors.ridge}/><stop offset="1" stopColor={colors.ground}/></linearGradient>
  </defs>
  <path d="M0 0H1000V350H0Z" fill={'url(#'+id+'-sky)'}/>
  <g fill={colors.light} opacity={night?.75:scene.phase==='day'?0:.28}>
   {stars.map(([cx,cy],i)=><circle key={i} cx={cx} cy={cy} r={i%5===0?1.85:1.1} opacity={.5+(i%4)*.16}/>)}
  </g>
  <g fill="none" stroke={colors.light} opacity=".33">
   <path d="M511 239C579 25 859 6 950 239" strokeDasharray="2 7"/>
   <path d="M506 239H963M554 234v10m54-10v10m55-10v10m54-10v10m54-10v10m55-10v10m54-10v10m54-10v10"/>
   <ellipse cx="731" cy="231" rx="162" ry="103" opacity=".52"/>
   <ellipse cx="731" cy="231" rx="107" ry="103" opacity=".42"/>
   <ellipse cx="731" cy="231" rx="47" ry="103" opacity=".42"/>
  </g>
  <g ref={celestial}>
   <circle cx={x} cy={y} r={night?85:143} fill={'url(#'+id+'-halo)'}/>
   {night?<path transform={`translate(${x} ${y})`} d="M7-16A18 18 0 1 0 16 8 15 15 0 0 1 7-16Z" fill={colors.light}/>:<circle cx={x} cy={y} r={scene.phase==='day'?17:21} fill={colors.light}/>}
  </g>
  <path d="M0 267Q75 245 154 265T313 262Q383 231 473 265T636 266Q702 244 788 265Q874 248 1000 266V350H0Z" fill={colors.ridge} opacity=".7"/>
  <path d="M0 282Q102 272 206 291T421 287Q526 268 633 284T844 280Q919 270 1000 284V350H0Z" fill={'url(#'+id+'-sea)'}/>
  <path d="M472 301H937M591 312H982M399 327H904M740 337H975" fill="none" stroke={colors.light} strokeWidth="1" opacity=".16"/>
 </svg>;
}
