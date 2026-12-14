import React,{useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {cityNearPoint} from '../../utils/eventCities.mjs';
import {coordinate} from '../../utils/mapData.mjs';
import './help.css';



import type {CSSProperties} from 'react';
type TrailPoint = {x: number; y: number};
type TrailStage = {at: number; to: number; phase: 'walking' | 'folding'} | {at: number; to: null; phase: 'dock' | 'revealing' | 'landed'};
const tripSyncEnabled=process.env.REACT_APP_TRIP_SYNC_ENABLED==='true';
const guides=[
 {id:'sights',label:'Explore',title:'Find places near you',to:'/attractions',action:'Open Explore',example:'Example: find a place to stay, eat or shop',steps:['Search any city, or choose Current Location. On your phone, tap Filters to see the categories.','Choose Sightseeing, Travel essentials, Transport or Food & drink. Find Accommodation or Supermarkets under Travel essentials.','In Food & drink, pick a cuisine. Under Filters, sort by Recommended or Nearest first.','Open a result for directions, or save it to My Trip → Favorites. A favorite doesn’t have a date yet.']},
 {id:'events',label:'Events',title:'See what’s on that day',to:'/events',action:'Open Events',example:'Example: see what’s on near you on the 14th',steps:['Find a city and choose Set travel city.','Pick a date in the calendar. The activity list follows that date.','Open Details to check the organiser’s time and price. Save an event to Favorites. To schedule it, open your plan in My Trip, choose a listed date, then select Add to day under Saved events.']},
 {id:'weather',label:'Weather',title:'Check what to wear',to:'/weather',action:'Open Weather',example:'Example: check whether you’ll need a rain jacket',steps:['Search for your city, or choose Current location.','Look at today or the next seven days.','Scroll to Dress and pack for suggestions.']},
 {id:'clock',label:'World clock',title:'Check the time in another city',to:'/time',action:'Open World clock',example:'Example: compare your local time with another city',steps:['Add a city in My city clocks.','Pick a city to see its time and whether it’s day or night.','Keep your own clock favourites. They don’t change your trip city.']},
 {id:'currency',label:'Currency',title:'Compare exchange rates',to:'/currency',action:'Open Currency converter',example:'Example: see what 1,000 Russian rubles (RUB) is worth in Australian dollars (AUD)',steps:['Enter the amount you want to convert.','Open From or To and search by country, currency name or code. Choose a currency from each list.','Check the estimate and when the rate was updated. Your bank or exchange counter may charge fees.'],tip:'The currency converter gives you an estimate. It does not exchange money or change your My Trip budget.'},
 {id:'budget',label:'My Trip',title:'Build your plan and log what you spend',to:'/trip',action:'Open My Trip',example:'Example: plan a weekend and record what lunch cost',steps:['In Trips, choose Make a trip. Enter a destination, choose dates or use Custom dates. Leaving from is optional.','Pick Free / no spending planned, Decide later, or set an amount. Review the plan, then choose Save to My Trip.','Find saved places and events in Favorites. Pick a day in your plan when you’re ready to add a stop.','In Spending, record what you actually paid. Tap a date to see its entries. Totals stay separate by currency.'],tip:'Plans and expenses stay in this browser until you choose to back them up. Signing in alone does not move or update a trip.'},
 {id:'pip',label:'Pip',title:'Make a trip with Pip, one question at a time',to:'/trip/pip/preview',action:'See a sample plan',example:'Example: make a free two-day plan, then review it',steps:['In My Trip → Trips, choose Ask Pip to plan. Skip your departure city if it doesn’t apply.','Answer one question at a time: destination, start date, trip length and budget. Choose Custom dates or a free trip if that suits you.','Review the draft and choose Save to My Trip only when it’s ready. You can edit it later in Trips.'],tip:'You can plan without Pip: use Make a trip in My Trip. The sample below is only an example and doesn’t send an AI request.'}
];

function GuideIllustration({id}: {id: string}){
 const t=(x: number,y: number,label: string,props: React.SVGProps<SVGTextElement>={})=><text x={x} y={y} fill="#234944" fontSize="13" fontWeight="650" {...props}>{label}</text>;
 const pill=(x: number,y: number,w: number,label: string)=><g><rect x={x} y={y} width={w} height="28" rx="8" fill="#e1eee3"/>{t(x+9,y+18,label,{fontSize:11})}</g>;
 const blocks: Record<string, React.ReactNode>={
  sights:<><rect x="24" y="44" width="262" height="122" rx="12" fill="#e9efdf"/><path d="M43 128C76 111 103 129 135 104s64-33 125-34M120 49l18 50 64 60" fill="none" stroke="#fff9e9" strokeWidth="9"/><path d="M24 151c37-24 61-21 107 15H24z" fill="#baccaa"/>{[[69,108],[142,89],[232,73],[216,135]].map(([x,y],i)=><g key={x}><circle cx={x} cy={y} r="10" fill="#28665c"/><text x={x} y={y+3.5} textAnchor="middle" fontSize="9" fill="#fff">{i+1}</text></g>)}{t(43,94,'Park',{fontSize:10})}{t(107,73,'Market',{fontSize:10})}{t(239,59,'Inn',{fontSize:10})}{t(230,140,'Station',{fontSize:10})}</>,
  events:<><rect x="24" y="53" width="130" height="103" rx="10" fill="#e9f1e6"/>{t(37,74,'December')}{t(38,103,'12')}{t(75,103,'13')}<rect x="101" y="84" width="32" height="29" rx="7" fill="#28665c"/>{t(110,103,'14',{fill:'#fff'})}{t(38,132,'19')}{t(75,132,'20')}{t(109,132,'21')}{t(171,77,'14 December')}{pill(170,91,112,'Weekend market')}{pill(170,125,80,'Details')}</>,
  weather:<><circle cx="69" cy="82" r="27" fill="#f1c679"/><path d="M44 110c0-14 13-21 24-17 10-18 37-12 40 6 12 0 18 7 18 16 0 8-7 15-17 15H59c-9 0-15-8-15-20Z" fill="#adc9d3"/><path d="m65 137-6 11m24-11-6 11m24-11-6 11" stroke="#588ba0" strokeWidth="4" strokeLinecap="round"/>{t(155,88,'18°C · Showers')}{pill(155,106,118,'Pack a rain jacket')}</>,
  clock:<>{[74,231].map((x,i)=><g key={x}><circle cx={x} cy="87" r="37" fill={i?'#dbe7ef':'#e4eee0'} stroke="#628b83" strokeWidth="2"/><path d={i?'M231 87v-22m0 22h16':'M74 87V61m0 26 20 8'} stroke="#28665c" strokeWidth="3" strokeLinecap="round"/></g>)}{t(37,146,'Your city')}{t(190,146,'Another city')}</>,
  currency:<>{pill(29,43,252,'From · RUB')}{pill(29,78,252,'To · AUD')}<rect x="29" y="120" width="252" height="44" rx="9" fill="#f5ead7"/>{t(41,147,'Estimated amount')}{t(236,148,'⇄',{fontSize:20})}</>,
  budget:<>{pill(26,46,145,'Trip budget · AUD 250')}<rect x="26" y="88" width="250" height="56" rx="10" fill="#f5ead7"/>{t(39,110,'Lunch')}{t(200,110,'AUD 18')}{t(39,131,'14 Dec',{fontSize:11})}{pill(26,150,131,'View in calendar')}</>,
  pip:<>{pill(29,48,174,'Plan a two-day trip')}<path d="M29 96h204a10 10 0 0 1 10 10v18a10 10 0 0 1-10 10H51l-14 9v-9h-8a10 10 0 0 1-10-10v-18a10 10 0 0 1 10-10" fill="#e0ece0"/>{t(36,119,'Pip · Review your draft')}{pill(151,145,124,'Save to My Trip')}</>
 };
 return <svg className="ww-guide-illustration" viewBox="0 0 310 190" aria-hidden="true" focusable="false"><rect x="4" y="4" width="302" height="182" rx="17" fill="#fbfcf6" stroke="#cadaD0"/><path d="M5 25h300" stroke="#dae7d9"/><circle cx="19" cy="15" r="3" fill="#dbad91"/><circle cx="30" cy="15" r="3" fill="#e1c283"/><circle cx="41" cy="15" r="3" fill="#9abca2"/>{blocks[id]}</svg>;
}


const stations=[
 {tool:'weather',name:'Check the weather',story:'Check the forecast for your area before heading out.',quickSteps:['Search a city or use your location.','See today or the next seven days.','Open Dress and pack for suggestions.']},
 {tool:'sights',name:'Explore what’s nearby',story:'Find places to eat and stay, sights to visit, supermarkets and transport on one map.',quickSteps:['Search a city or use your location.','Pick a category. For food, choose a cuisine.','Get directions or save a place to Favorites.']},
 {tool:'events',name:'Find an event',story:'Pick a date to see what’s on.',quickSteps:['Set your travel city.','Choose a day on the calendar.','Open Details for times and tickets. Save to Favorites.']},
 {tool:'budget',name:'Plan in My Trip',story:'Make a trip yourself or let Pip ask one question at a time.',quickSteps:['Review your dates, then save your plan to Trips.','Keep places in Favorites and record payments in Spending.','Finish the trip to keep it in your travel history.']},
 {tool:'currency',name:'Check exchange rates',story:'See what your travel money is worth before you exchange it.',quickSteps:['Enter an amount.','Pick the currency you have and the one you need.','Check the estimate before exchanging money.']}
];

type SceneLine={speaker:string;text:string;x:number;y:number;face:[number,number]};
type StoryScene={src:string;alt:string;lines:[SceneLine,SceneLine]};
const sceneArt:StoryScene[]=[
 {src:'/guide/coast-weather-traveler.webp',alt:'The traveler and a weather technician stop by the coastal shelter, with birds tucked out of the rain.',lines:[
  {speaker:'Weather technician',text:'Rain later, says the forecast.',x:79,y:17,face:[690,275]},
  {speaker:'Traveler',text:'I’ll pack a rain jacket.',x:51,y:22,face:[592,281]},
 ]},
 {src:'/guide/coast-explore-traveler.webp',alt:'The traveler stops to talk with a café worker on a lively coastal street.',lines:[
  {speaker:'Café worker',text:'Looking for a café?',x:20,y:25,face:[221,213]},
  {speaker:'Traveler',text:'Yes. I’ll check Explore.',x:46,y:20,face:[293,229]},
 ]},
 {src:'/guide/coast-events-traveler.webp',alt:'The traveler and another visitor chat beside the night market and music stage.',lines:[
  {speaker:'Market visitor',text:'Night market this weekend.',x:75,y:23,face:[629,276]},
  {speaker:'Traveler',text:'I’ll check when it starts.',x:45,y:28,face:[546,299]},
 ]},
 {src:'/guide/coast-trip-traveler.webp',alt:'Two travelers stop to compare their plans beside the harbour map board.',lines:[
  {speaker:'Fellow traveler',text:'When’s the lookout?',x:84,y:18,face:[806,257]},
  {speaker:'Traveler',text:'Day 2, in My Trip.',x:57,y:21,face:[721,265]},
 ]},
 {src:'/guide/coast-currency-traveler.webp',alt:'The traveler asks an exchange clerk about rates by the ferry plaza.',lines:[
  {speaker:'Exchange clerk',text:'Exchanging money?',x:84,y:16,face:[771,245]},
  {speaker:'Traveler',text:'I’ll compare rates and fees.',x:56,y:20,face:[708,269]},
 ]},
];
function SceneConversation({art}:{art:StoryScene}){
 const id=React.useId().replaceAll(':','');
 return <div className="ww-in-scene-conversation" role="group" aria-label="Scene conversation">
  <svg className="ww-face-motion" aria-hidden="true" focusable="false" viewBox="0 0 960 640" preserveAspectRatio="xMidYMid slice">
   <defs>
    <radialGradient id={id+'fade'}><stop offset="45%" stopColor="white"/><stop offset="100%" stopColor="black"/></radialGradient>
    {art.lines.map(({face},index)=><mask key={index} id={id+index} maskUnits="userSpaceOnUse" x={face[0]-20} y={face[1]-24} width="40" height="48">
     <ellipse cx={face[0]} cy={face[1]} rx="20" ry="24" fill={'url(#'+id+'fade)'}/>
    </mask>)}
   </defs>
   {art.lines.map((line,index)=><g className={'ww-face-beat ww-face-beat-'+index} mask={'url(#'+id+index+')'} key={line.speaker}>
    <image href={art.src} width="960" height="640"/>
   </g>)}
   {art.lines.map(({x,y,face,speaker},index)=>{
    const boxX=x*9.6,boxY=y*6.4,dx=face[0]-boxX;
    const anchor=boxX+Math.max(-62,Math.min(62,dx*.55)),targetY=face[1]-18;
    const path='M '+anchor+' '+(boxY+14)+' Q '+anchor+' '+(targetY-9)+' '+face[0]+' '+targetY;
    return <g className={'ww-speech-leader ww-speech-leader-'+index} key={speaker}>
     <path d={path} className="ww-speech-leader-outline" vectorEffect="non-scaling-stroke"/>
     <path d={path} className="ww-speech-leader-fill" vectorEffect="non-scaling-stroke"/>
    </g>;
   })}
  </svg>
  {art.lines.map((line,index)=><p key={line.speaker} className={'ww-scene-bubble ww-scene-bubble-'+index} style={{left:line.x+'%',top:line.y+'%'} as CSSProperties}>
   {index===0?<span className="sr-only">{line.speaker}: </span>:<b>{line.speaker}</b>}
   <span>{line.text}</span>
  </p>)}
 </div>;
}
function JourneyScene({stop,label,landed,replay}: {stop: number; label: string;landed:boolean;replay:number}){
 const art=sceneArt[stop];
 return <figure className="ww-big-scene" aria-label={label+' illustration'}>
  <div className="ww-scene-field" data-scene={stop+1}>
   <img className="ww-scene-single" src={art.src} width={960} height={640} alt={art.alt} decoding="async"/>
   <figcaption className="ww-scene-caption"><b>{label}</b></figcaption>
   {landed&&<SceneConversation key={replay} art={art}/>}
  </div>
 </figure>;
}

const WALK_MS=3200, REVEAL_MS=780, FOLD_MS=660;
const points=[{x:10,y:70},{x:24,y:52},{x:49,y:37},{x:64,y:57},{x:86,y:36},{x:86.5,y:80.4}];
const legs=[
 [points[0],{x:17,y:67},{x:22,y:61},points[1]],
 [points[1],{x:32,y:51},{x:39,y:45},points[2]],
 [points[2],{x:49,y:45},{x:53,y:50},points[3]],
 [points[3],{x:70,y:52},{x:79,y:47},points[4]]
];
const coinLeg=[points[3],{x:68.5,y:66.3},{x:73.7,y:75.5},{x:77.4,y:74.8},{x:81.5,y:77.5},points[5]];
const stopColors=['#256368','#48744d','#a85635','#725074','#98622c'];
const route=legs.flatMap((leg,i)=>i?leg.slice(1):leg);
const routePoints=(points: TrailPoint[])=>points.map(p=>[p.x*6,p.y*4].join(',')).join(' ');
const svgRoute=routePoints(route), svgCoinRoute=routePoints(coinLeg);
function walkingRoute(start: number,end: number): TrailPoint[] {
 if(start===end)return [points[start]];
 if(end===5)return [...walkingRoute(start,3),...coinLeg.slice(1)];
 if(start===5)return walkingRoute(end,start).reverse();
 if(start>end)return walkingRoute(end,start).reverse();
 return legs.slice(start,end).flatMap((leg,i)=>i?leg.slice(1):leg);
}

function WalkingTraveler({back}: {back: boolean}){
 return <svg className={'ww-hiker-stride'+(back?' ww-hiker-back':'')} viewBox="0 0 1024 1536" aria-hidden="true" focusable="false">
  <defs>
   <clipPath id="ww-hiker-torso"><path d="M0 0H1024V955H668L631 904 599 834 509 857 342 872 299 949H0Z"/></clipPath>
   <clipPath id="ww-hiker-rear"><path d="M331 830L484 850 485 958 441 1060 403 1143 324 1224 275 1320 327 1420 325 1536H50V1271L139 1171 236 1031 293 921Z"/></clipPath>
   <clipPath id="ww-hiker-front"><path d="M391 821L567 810 612 871 657 968 705 1111 775 1230 833 1314 975 1332 982 1536H624L590 1403 539 1305 473 1144 423 1014 373 895Z"/></clipPath>
  </defs>
  <g className="ww-hiker-bob">
   <g className="ww-hiker-boot ww-hiker-boot-rear" clipPath="url(#ww-hiker-rear)"><image href="/guide/traveler-no-hat.webp" width="1024" height="1536"/></g>
   <g className="ww-hiker-boot ww-hiker-boot-front" clipPath="url(#ww-hiker-front)"><image href="/guide/traveler-no-hat.webp" width="1024" height="1536"/></g>
   <image href="/guide/traveler-no-hat.webp" width="1024" height="1536" clipPath="url(#ww-hiker-torso)"/>
  </g>
 </svg>;
}

function TrailOverview({stage,visited,onCurrency}: {stage: TrailStage; visited: number[]; onCurrency: () => void}){
 const from=points[stage.at+1];
 const moving=stage.phase==='walking';
 const traveler=React.useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const node=traveler.current;
  if(!moving||!node||typeof node.animate!=='function'||window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)return;
  const legsToTravel=walkingRoute(stage.at+1,stage.to+1);
  const distances=legsToTravel.map((p,i)=>i?Math.hypot((p.x-legsToTravel[i-1].x)*1.5,p.y-legsToTravel[i-1].y):0);
  const length=distances.reduce((a,b)=>a+b,0);
  let progress=0;
  const frames=legsToTravel.map((p,i)=>({left:p.x+'%',top:p.y+'%',offset:length?(progress+=distances[i])/length:0}));
  const animation=node.animate(frames,{duration:WALK_MS,easing:'ease-in-out',fill:'both'});
  return ()=>animation.cancel();
 },[moving,stage.at,stage.to]);
 return <div className="ww-trail-overview" aria-label="Route map">
  <img className="ww-trail-landscape" src="/guide/archipelago.webp" alt="" {...{fetchPriority:"high"}} draggable={false}/>
  <img className="ww-coin-island-paint" src="/guide/coin-cove-island.webp" alt="" draggable={false}/>
  <svg viewBox="0 0 600 400" className="ww-trail-chart" aria-hidden="true" preserveAspectRatio="none">
   <polyline points={svgRoute} fill="none" stroke="#183939" strokeOpacity=".7" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round"/>
   <polyline points={svgRoute} fill="none" stroke="#fff6d6" strokeWidth="2.4" strokeDasharray="2 5" strokeLinejoin="round" strokeLinecap="round"/>
   <polyline points={svgCoinRoute} fill="none" stroke="#183939" strokeOpacity=".7" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round"/>
   <polyline points={svgCoinRoute} fill="none" stroke="#fff6d6" strokeWidth="2.4" strokeDasharray="2 5" strokeLinejoin="round" strokeLinecap="round"/>
   {points.slice(1).map((p,i)=><g key={i} transform={`translate(${p.x*6} ${p.y*4})`}>
    {(i===stage.at||i===stage.to)&&<circle r="17" fill="#fff9e4" opacity=".66"/>}
    <circle r="11" fill={visited.includes(i)||i===stage.to?stopColors[i]:'#fffae6'} stroke={stopColors[i]} strokeWidth="2"/>
    <g stroke={visited.includes(i)||i===stage.to?'white':stopColors[i]} fill="none" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
     {i===0&&<><circle r="3"/><path d="M0-7v1m0 12v1M-7 0h1m12 0h1M-5-5l1 1m8 8 1 1m0-10-1 1m-8 8-1 1"/></>}
     {i===1&&<><circle r="6"/><path d="m-2 3 1-5 5-2-2 5z"/></>}
     {i===2&&<><rect x="-4" y="-4" width="8" height="8" rx="2"/><path d="M0-7v3m0 8v2m-1-9v6m2-6v6"/></>}
     {i===3&&<><path d="M0 5c-2-2-4-2-6-2v-8c2 0 4 .2 6 2 2-1.8 4-2 6-2v8c-2 0-4 0-6 2Zm0 0v-8"/></>}
     {i===4&&<><circle r="6"/><path d="M-3-2h5m-2-2 2 2-2 2m3 2h-5m2-2-2 2 2 2"/></>}
    </g>
   </g>)}
  </svg>
  <div ref={traveler} className="ww-map-hiker" aria-hidden="true" style={({'--from-x':from.x+'%','--from-y':from.y+'%'} as CSSProperties)}>
   <div className="ww-hiker-shadow"/>
   {moving?<WalkingTraveler back={stage.to<stage.at}/>:<img src="/guide/traveler-no-hat.webp" alt="" draggable={false}/>}
  </div>
  {stage.phase==='dock'&&<button className="ww-coin-cove" type="button" aria-label="Open the Currency stop" onClick={onCurrency}>
   <span aria-hidden="true">Currency</span>
  </button>}
 </div>;
}

export default function Help(){
 const [active,setActive]=useState<string | null>(null),[expanded,setExpanded]=useState(false);
 const [visited,setVisited]=useState<number[]>([]),[directGuide,setDirectGuide]=useState(false);
 const guideSummary=useRef<HTMLElement>(null);
 useEffect(()=>{if(directGuide)guideSummary.current?.focus();},[directGuide]);
 function openToolGuide(tool='weather'){setDirectGuide(true);setActive(tool);setExpanded(true);if(directGuide)guideSummary.current?.focus();}
 const [localCity,setLocalCity]=useState<string | null>(null),[locationStatus,setLocationStatus]=useState('');
 const lookUpLocalCity=()=>{
  if(!navigator.geolocation){setLocationStatus('Location unavailable. You can search for your city in Weather.');return;}
  setLocationStatus('Finding your city…');
  navigator.geolocation.getCurrentPosition(({coords})=>{
   const point=coordinate(coords.latitude,coords.longitude);
   const city=point&&cityNearPoint(point);
   if(city){setLocalCity((city.name as string));setLocationStatus('');}
   else setLocationStatus('City not found. You can search for your city in Weather.');
  },()=>setLocationStatus('Location unavailable. You can search for your city in Weather.'),{maximumAge:60000,timeout:8000});
 };
 const [stage,setStage]=useState<TrailStage>({at:-1,to:null,phase:'dock'}),[guided,setGuided]=useState(true);
 const [sceneReplay,setSceneReplay]=useState(0);
 const stop=stage.at;
 const moving=stage.phase!=='landed'&&stage.phase!=='dock';
 const station=stations[stop],stationGuide=station&&guides.find(g=>g.id===station.tool);
 const showScene=stop>=0&&['revealing','landed','folding'].includes(stage.phase);
 const landed=stage.phase==='landed';
 const visibleGuides=directGuide?guides:guides.filter(g=>g.id==='currency'||visited.some(i=>stations[i].tool===g.id)||(visited.includes(3)&&['sights','clock','pip'].includes(g.id)));
 const guide=visibleGuides.find(g=>g.id===active)||stationGuide||visibleGuides[0];
 function arrive(index: number){
  setVisited(old=>old.includes(index)?old:[...old,index]);
  setActive(stations[index].tool);
  setStage({at:index,to:null,phase:'landed'});
 }
 function goTo(index: number,animate=false){
  if(index<0||index>=stations.length||(landed&&index===stop)||(animate&&moving))return;
  setExpanded(false);
  if(animate)setStage({at:stop,to:index,phase:landed?'folding':'walking'});
  else arrive(index);
 }
 useEffect(()=>{
  const {at,to,phase}=stage;
  const delay=phase==='folding'?FOLD_MS:phase==='walking'?WALK_MS:phase==='revealing'?REVEAL_MS:null;
  if(delay===null)return;
  const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const timer=setTimeout(()=>{
   if(phase==='folding')setStage({at,to,phase:'walking'});
   else if(phase==='walking')setStage({at:to,to:null,phase:'revealing'});
   else arrive(at);
  },reduce?0:delay);
  return ()=>clearTimeout(timer);
 },[stage]);
 return <main className="ww-page ww-quick-start"><div className="ww-shell">
  <header className="ww-heading"><div><span className="ww-kicker">QUICK START</span><h1>Plan your first trip.</h1>
   <p>Build a daily itinerary from saved places, or start with just a destination.</p>
  </div></header>
  <section className="ww-first-trip-guide" aria-labelledby="ww-first-trip-guide-title">
   <h2 id="ww-first-trip-guide-title">How it works</h2>
   <div className="ww-first-trip-actions"><Link to="/attractions">Start with Explore <span aria-hidden="true">→</span></Link><Link to="/trip#trip-starter">Make a trip instead</Link><Link to="/trip/pip/preview">Open the Melbourne example</Link></div>
   <ol>
    <li><span aria-hidden="true">01</span><div><h3>Save places</h3><p>In Explore, choose Save to keep a place for later, or Add to trip to put it on a day.</p></div></li>
    <li><span aria-hidden="true">02</span><div><h3>Plan each day</h3><p>Start with a city and a date. Add your own stops or ask Pip for suggestions.</p></div></li>
    <li><span aria-hidden="true">03</span><div><h3>Track your trip</h3><p>Open your daily map. Record expenses as you go.</p></div></li>
   </ol>
  </section>
  <section className="ww-journey" aria-label="The island trail">
   <div className="ww-journey-visual">
    <div className="ww-trail-stage" style={({'--walk-ms':WALK_MS+'ms','--fold-ms':FOLD_MS+'ms','--reveal-ms':REVEAL_MS+'ms','--focus-x':points[stop+1].x+'%','--focus-y':points[stop+1].y+'%'} as CSSProperties)}>
     <TrailOverview stage={stage} visited={visited} onCurrency={()=>goTo(4,guided)}/>
     {showScene&&<div className={'ww-scene-layer ww-scene-'+stage.phase}><JourneyScene key={stop} stop={stop} label={stationGuide!.label} landed={landed} replay={sceneReplay}/></div>}
    </div>
    <nav className="ww-journey-stops" aria-label="Journey stops">{stations.map((s,i)=><button key={s.tool} type="button" aria-current={landed&&stop===i?'step':undefined} onClick={()=>goTo(i,guided&&!moving)}><span className="ww-stop-name">{guides.find(g=>g.id===s.tool)?.label}</span></button>)}</nav>
    <div className="ww-trail-mode" aria-label="Trail playback">
     <button type="button" aria-pressed={guided} onClick={()=>setGuided(true)}>Walk between stops</button>
     <button type="button" aria-pressed={!guided} onClick={()=>setGuided(false)}>Jump to stops</button>
     {landed&&<button type="button" className="ww-trail-replay" onClick={()=>setSceneReplay(n=>n+1)}>Replay conversation</button>}
    </div>
   </div>
   <div className="ww-journey-copy"><div className="ww-journey-story" data-tool={landed?station.tool:"overview"} data-phase={stage.phase} aria-live="polite">
    {stage.phase==='dock'&&<div className="ww-dock-entry">
     <p className="ww-story-eyebrow">The island trail</p>
     <h2>Start at the dock</h2>
     <p className="ww-story-intro">Start the walk at the dock or pick an island. Use Jump to stops if you’d rather go straight there.</p>
     <button className="ww-secondary" type="button" onClick={()=>{setGuided(true);goTo(0,true);}}>Start the trail</button>
     <button className="ww-guide-skip" type="button" onClick={()=>openToolGuide()}>Skip to the tool guide</button>
    </div>}
    {moving&&<p className="ww-small" role="status">{stage.phase==='folding'?'Back to the map…':stage.phase==='walking'?'Walking to the next island…':'Arriving…'}</p>}
    {landed&&<>
     <div className="ww-story-content">
     <p className="ww-story-eyebrow">{stationGuide!.label}</p>
     <h2>{station.name}</h2><p className="ww-story-intro">{station.tool==='weather'&&localCity?`Near ${localCity}? Check the forecast before you head out.`:station.story}</p>
     <div className="ww-journey-links"><Link to={stationGuide!.to}>{stationGuide!.action}</Link><a href="#guide-tools" onClick={()=>{setActive(station.tool);setExpanded(true);}}>Show me how</a></div>
     {station.tool==='weather'&&!localCity&&<div className="ww-story-locate"><button type="button" onClick={lookUpLocalCity} disabled={locationStatus==='Finding your city…'}>Use my location</button>{locationStatus&&<p role="status">{locationStatus}</p>}</div>}
     <ol className="ww-landing-steps">{(tripSyncEnabled&&station.tool==='budget'?station.quickSteps.slice(0,2):station.quickSteps).map(step=><li key={step}>{step}</li>)}
      {tripSyncEnabled&&station.tool==='budget'&&<li><span><Link to="/trip#trip-sync">Back up or copy trips</Link> (optional).</span></li>}
     </ol>
     </div>
     <div className="ww-journey-pager"><button type="button" disabled={stop===0} onClick={()=>goTo(stop-1,guided)}>Previous stop</button><button type="button" disabled={stop===stations.length-1} onClick={()=>goTo(stop+1,guided)}>{stop===3?'Go to Currency':'Next stop'}</button></div>
    </>}
   </div></div>
  </section>
  {(landed||directGuide)&&<details className="ww-guide-details" id="guide-tools" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}>
   <summary ref={guideSummary}>How to use each tool</summary>
   <h2 id="explore-guide">What do you want to do?</h2>
   <nav className="ww-guide-nav" aria-label="Guide topics">{visibleGuides.map(g=><button type="button" key={g.id} aria-pressed={active===g.id} aria-controls="guide-panel" onClick={()=>setActive(g.id)}>{g.label}</button>)}</nav>
   <section className="ww-panel ww-guide-section" id="guide-panel" aria-labelledby="guide-current">
    <figure><GuideIllustration id={guide.id}/><figcaption>{guide.example}</figcaption></figure>
    <div><h2 id="guide-current">{guide.title}</h2><ol>{guide.steps.map(s=><li key={s}>{s}</li>)}</ol>
    {guide.tip&&<p className="ww-small">{guide.tip}</p>}
    {tripSyncEnabled&&guide.id==='budget'&&<p className="ww-small">To move your trips to another device, back them up on the first device. On the other device, sign in to the same account and copy the missing trips. This is a manual copy, not automatic sync.</p>}
    <div className="ww-guide-links"><Link to={guide.to}>{guide.action}</Link>
     {tripSyncEnabled&&guide.id==='budget'&&<Link to="/trip#trip-sync">Backup and copying options</Link>}
     {guide.id==='budget'&&<Link to="/privacy">How travel data is stored</Link>}
     {guide.id==='pip'&&<Link to="/trip">Open My Trip to ask Pip</Link>}
    </div></div>
   </section>
  </details>}
 </div></main>;
}
