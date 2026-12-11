import React,{useEffect,useRef,useState} from 'react';
import type {CSSProperties} from 'react';
import {Link} from 'react-router-dom';
import {cityNearPoint} from '../../utils/eventCities.mjs';
import {coordinate} from '../../utils/mapData.mjs';
import './help.css';



type TrailPoint = {x: number; y: number};
type TrailStage = {at: number; to: number; phase: 'walking' | 'folding'} | {at: number; to: null; phase: 'dock' | 'revealing' | 'landed'};
const guides=[
 {id:'food',label:'Food',title:'Find somewhere to eat',to:'/maps',action:'Open Food',example:'Example: pizza near where you’re staying',steps:['Search for a city, or choose Current location.','Use Cuisine and Distance to narrow the list.','Open a result for details, or tap Save to keep it.']},
 {id:'sights',label:'Things to do',title:'Pick a place to visit',to:'/attractions',action:'Open Things to do',example:'Example: save a garden for tomorrow',steps:['Search for a city to see nearby places.','Choose a distance and open a place you like.','Tap Save. Look for it later in My Trip.']},
 {id:'events',label:'Events',title:'See what’s on that day',to:'/events',action:'Open Events',example:'Example: see what’s on near you on the 14th',steps:['Find a city and choose Set travel city.','Pick a date in the calendar. The activity list follows that date.','Use Details to check the organiser’s date and price before you go.']},
 {id:'weather',label:'Weather',title:'Check what to wear',to:'/weather',action:'Open Weather',example:'Example: check whether you’ll need a rain jacket',steps:['Search for your city, or choose Current location.','Look at today or the next seven days.','Scroll to Dress and pack for suggestions.']},
 {id:'clock',label:'World clock',title:'Check the time in another city',to:'/time',action:'Open World clock',example:'Example: compare your local time with another city',steps:['Add a city in My city clocks.','Pick a city to see its time and whether it’s day or night.','Keep your own clock favourites. They don’t change your trip city.']},
 {id:'currency',label:'Currency',title:'Compare exchange rates',to:'/currency',action:'Open Currency converter',example:'Example: see what 1,000 Russian rubles (RUB) is worth in Australian dollars (AUD)',steps:['Enter the amount you want to convert.','Open From or To and search by country, currency name or code. Choose a currency from each list.','Check the estimate and when the rate was updated. Your bank or exchange counter may charge fees.'],tip:'Coin Cove gives you an estimate. It does not exchange money or change your My Trip budget.'},
 {id:'budget',label:'My Trip',title:'Find your saves and track spending',to:'/trip',action:'Open My Trip',example:'Example: set a budget of AUD 250 and record lunch',steps:['Open My Trip to find places and events you saved.','Choose a currency and save your budget.','Add an expense with a date. Tap a date in the spending calendar to see its entries.'],tip:'Totals stay separate by currency. There is no automatic conversion. Your saves stay in this browser.'},
 {id:'pip',label:'Pip',title:'Ask for help with a plan',to:'/trip/pip/preview',action:'See a sample plan',example:'Example: ask for a two-day plan within your budget',steps:['Tap the floating Pip button and say where you want to go, for how long and what you can spend.','If a draft appears, check the dates, prices and travel times before you tap Save itinerary.','Open the saved plan from My Trip. If Pip is unavailable, you can still save places and track spending yourself.'],tip:'The sample plan shows the layout. It does not make an AI request.'}
];

function GuideIllustration({id,saved=false}: {id: string; saved?: boolean}){
 const t=(x: number,y: number,label: string,props: React.SVGProps<SVGTextElement>={})=><text x={x} y={y} fill="#234944" fontSize="13" fontWeight="650" {...props}>{label}</text>;
 const pill=(x: number,y: number,w: number,label: string)=><g><rect x={x} y={y} width={w} height="28" rx="8" fill="#e1eee3"/>{t(x+9,y+18,label,{fontSize:11})}</g>;
 const blocks: Record<string, React.ReactNode>={
  food:<>{pill(26,39,258,'⌕  Your city')}{pill(26,77,91,'Cuisine')}{pill(123,77,88,'Distance')}<path fill="#e5aa6c" d="M40 124l65-8-36 54z"/><circle cx="66" cy="134" r="4" fill="#a24b37"/><circle cx="81" cy="129" r="4" fill="#a24b37"/>{t(119,142,'Pizza nearby')}{pill(218,126,65,saved?'♥ Saved':'♡ Save')}</>,
  sights:<><path d="M24 152 64 90l23 34 27-47 38 75" fill="#c6dbc5"/><path d="M29 151 61 116l16 15 26-28 40 48" fill="#91b593"/><circle cx="107" cy="68" r="11" fill="#e7bb78"/>{t(160,109,'Botanic garden')}{pill(161,126,101,'♡ Save place')}</>,
  events:<><rect x="24" y="53" width="130" height="103" rx="10" fill="#e9f1e6"/>{t(37,74,'December')}{t(38,103,'12')}{t(75,103,'13')}<rect x="101" y="84" width="32" height="29" rx="7" fill="#28665c"/>{t(110,103,'14',{fill:'#fff'})}{t(38,132,'19')}{t(75,132,'20')}{t(109,132,'21')}{t(171,77,'14 December')}{pill(170,91,112,'Weekend market')}{pill(170,125,80,'Details')}</>,
  weather:<><circle cx="69" cy="82" r="27" fill="#f1c679"/><path d="M44 110c0-14 13-21 24-17 10-18 37-12 40 6 12 0 18 7 18 16 0 8-7 15-17 15H59c-9 0-15-8-15-20Z" fill="#adc9d3"/><path d="m65 137-6 11m24-11-6 11m24-11-6 11" stroke="#588ba0" strokeWidth="4" strokeLinecap="round"/>{t(155,88,'18°C · Showers')}{pill(155,106,118,'Pack a rain jacket')}</>,
  clock:<>{[74,231].map((x,i)=><g key={x}><circle cx={x} cy="87" r="37" fill={i?'#dbe7ef':'#e4eee0'} stroke="#628b83" strokeWidth="2"/><path d={i?'M231 87v-22m0 22h16':'M74 87V61m0 26 20 8'} stroke="#28665c" strokeWidth="3" strokeLinecap="round"/></g>)}{t(37,146,'Your city')}{t(190,146,'Another city')}</>,
  currency:<>{pill(29,43,252,'From · RUB')}{pill(29,78,252,'To · AUD')}<rect x="29" y="120" width="252" height="44" rx="9" fill="#f5ead7"/>{t(41,147,'Estimated amount')}{t(236,148,'⇄',{fontSize:20})}</>,
  budget:<>{pill(26,46,145,'Trip budget · AUD 250')}<rect x="26" y="88" width="250" height="56" rx="10" fill="#f5ead7"/>{t(39,110,'Lunch')}{t(200,110,'AUD 18')}{t(39,131,'14 Dec',{fontSize:11})}{pill(26,150,131,'View in calendar')}</>,
  pip:<>{pill(29,48,174,'Plan a two-day trip')}<path d="M29 96h204a10 10 0 0 1 10 10v18a10 10 0 0 1-10 10H51l-14 9v-9h-8a10 10 0 0 1-10-10v-18a10 10 0 0 1 10-10" fill="#e0ece0"/>{t(36,119,'Pip · Review your draft')}{pill(151,145,124,'Save itinerary')}</>
 };
 return <svg className="ww-guide-illustration" viewBox="0 0 310 190" aria-hidden="true" focusable="false"><rect x="4" y="4" width="302" height="182" rx="17" fill="#fbfcf6" stroke="#cadaD0"/><path d="M5 25h300" stroke="#dae7d9"/><circle cx="19" cy="15" r="3" fill="#dbad91"/><circle cx="30" cy="15" r="3" fill="#e1c283"/><circle cx="41" cy="15" r="3" fill="#9abca2"/>{blocks[id]}</svg>;
}


const stations=[
 {tool:'weather',short:'Cloudwatch Isle',name:'Check the weather',story:'Check the forecast for your area before heading out.',quickSteps:['Search a city or use your location.','See today or the next seven days.','Open Dress and pack for suggestions.']},
 {tool:'food',short:'Willowmere',name:'Find lunch nearby',story:'Find something good to eat and save it for later.',quickSteps:['Find your city.','Filter by cuisine or distance.','Open a result and tap Save.']},
 {tool:'events',short:'Lantern Bay',name:'Find an event',story:'Pick a date to see what’s on.',quickSteps:['Set your travel city.','Choose a day on the calendar.','Open Details for times and tickets.']},
 {tool:'budget',short:'Wisteria Cove',name:'Plan in My Trip',story:'Plan it yourself, or ask Pip for an optional AI draft.',quickSteps:['Find the places and events you saved.','Choose a currency and set a budget.','Add expenses and view them by date.']},
 {tool:'currency',short:'Coin Cove',name:'Check exchange rates',story:'Stop by the island exchange booth to see what your travel money is worth.',quickSteps:['Enter an amount.','Pick the currency you have and the one you need.','Check the estimate before exchanging money.']}
];

const sceneArt: {position: string; alt: string; src?: string}[]=[
 {position:'left top',alt:'A windy island lookout, clouds, birds and a weather station'},
 {position:'right top',alt:'A food stall and picnic under a willow in a sunny garden'},
 {position:'left bottom',alt:'Lanterns and a music stage at an evening market'},
 {position:'right bottom',alt:'A quiet cove and a travel journal beside a cottage'},
 {position:'center',src:'/guide/coin-cove-arrival.webp',alt:'A painted island exchange house beside a wooden footbridge and turquoise sea'}
];
function JourneyScene({stop,label,name}: {stop: number; label: string; name: string}){
 const art=sceneArt[stop];
 return <figure className="ww-big-scene" aria-label={label+' island'}>
  <div className="ww-scene-field ww-scene-still" key={stop} data-scene={stop+1} style={{'--scene-position':art.position} as CSSProperties}>
   <img className={art.src?"ww-scene-single":"ww-scene-atlas"} src={art.src||"/guide/island-scenes.png"} alt={art.alt} {...{fetchPriority:"high"}}/>
   <div className="ww-scene-caption"><b>{label}</b><small>{name}</small></div>
   <span className="ww-scene-traveler" aria-hidden="true"><img className="ww-scene-traveler-art" src="/guide/traveler.png" alt="" draggable={false}/></span>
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
function walkingRoute(start: number,end: number): TrailPoint[]{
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
   <g className="ww-hiker-boot ww-hiker-boot-rear" clipPath="url(#ww-hiker-rear)"><image href="/guide/traveler.png" width="1024" height="1536"/></g>
   <g className="ww-hiker-boot ww-hiker-boot-front" clipPath="url(#ww-hiker-front)"><image href="/guide/traveler.png" width="1024" height="1536"/></g>
   <image href="/guide/traveler.png" width="1024" height="1536" clipPath="url(#ww-hiker-torso)"/>
  </g>
 </svg>;
}

function TrailOverview({stage,visited,onCoinCove}: {stage: TrailStage; visited: number[]; onCoinCove: () => void}){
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
     {i===1&&<><path d="M-6 0H6L4 5h-8L-6 0Zm2 0 2-4m6 4-2-4M0 1v2"/></>}
     {i===2&&<><rect x="-4" y="-4" width="8" height="8" rx="2"/><path d="M0-7v3m0 8v2m-1-9v6m2-6v6"/></>}
     {i===3&&<><path d="M0 5c-2-2-4-2-6-2v-8c2 0 4 .2 6 2 2-1.8 4-2 6-2v8c-2 0-4 0-6 2Zm0 0v-8"/></>}
     {i===4&&<><circle r="6"/><path d="M-3-2h5m-2-2 2 2-2 2m3 2h-5m2-2-2 2 2 2"/></>}
    </g>
   </g>)}
  </svg>
  <div ref={traveler} className="ww-map-hiker" aria-hidden="true" style={{'--from-x':from.x+'%','--from-y':from.y+'%'} as CSSProperties}>
   <div className="ww-hiker-shadow"/>
   {moving?<WalkingTraveler back={stage.to<stage.at}/>:<img src="/guide/traveler.png" alt="" draggable={false}/>}
  </div>
  {stage.phase==='dock'&&<button className="ww-coin-cove" type="button" aria-label="Coin Cove: currency guide" onClick={onCoinCove}>
   <span aria-hidden="true">Coin Cove</span>
  </button>}
 </div>;
}

export default function Help(){
 const [active,setActive]=useState<string | null>(null),[practiceSaved,setPracticeSaved]=useState(false),[expanded,setExpanded]=useState(false);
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
   if(city){setLocalCity(city.name as string);setLocationStatus('');}
   else setLocationStatus('City not found. You can search for your city in Weather.');
  },()=>setLocationStatus('Location unavailable. You can search for your city in Weather.'),{maximumAge:60000,timeout:8000});
 };
 const [stage,setStage]=useState<TrailStage>({at:-1,to:null,phase:'dock'});
 const stop=stage.at;
 const moving=stage.phase!=='landed'&&stage.phase!=='dock';
 const station=stations[stop],stationGuide=station&&guides.find(g=>g.id===station.tool);
 const showScene=stop>=0&&['revealing','landed','folding'].includes(stage.phase);
 const landed=stage.phase==='landed';
 const visibleGuides=directGuide?guides:guides.filter(g=>g.id==='currency'||visited.some(i=>stations[i].tool===g.id)||(visited.includes(3)&&['sights','clock','pip'].includes(g.id)));
 const guide=visibleGuides.find(g=>g.id===active)||stationGuide||visibleGuides[0];
 function goTo(index: number){
  if(moving||index<0||index>=stations.length||index===stop)return;
  setExpanded(false);
  setStage({at:stop,to:index,phase:landed?'folding':'walking'});
 }
 useEffect(()=>{
  const {at,to,phase}=stage;
  const delay=phase==='folding'?FOLD_MS:phase==='walking'?WALK_MS:phase==='revealing'?REVEAL_MS:null;
  if(delay===null)return;
  const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const timer=setTimeout(()=>{
   if(phase==='folding')setStage({at,to,phase:'walking'});
   else if(phase==='walking')setStage({at:to,to:null,phase:'revealing'});
   else {setVisited(old=>old.includes(at)?old:[...old,at]);setActive(stations[at].tool);setStage({at,to:null,phase:'landed'});}
  },reduce?0:delay);
  return ()=>clearTimeout(timer);
 },[stage]);
 return <main className="ww-page ww-quick-start"><div className="ww-shell">
  <header className="ww-heading"><div><span className="ww-kicker">QUICK START</span><h1>Plan your first trip.</h1>
   <p>WanderWhiz puts places to eat, things to do, events and trip planning in one place. I built it so you can find something to do, save it and keep track of what you spend without switching between apps.</p>
  </div></header>
  <section className="ww-journey" aria-label="The island trail">
   <div className="ww-journey-visual">
    <div className="ww-trail-stage" style={{'--walk-ms':WALK_MS+'ms','--fold-ms':FOLD_MS+'ms','--reveal-ms':REVEAL_MS+'ms','--focus-x':points[stop+1].x+'%','--focus-y':points[stop+1].y+'%'} as CSSProperties}>
     <TrailOverview stage={stage} visited={visited} onCoinCove={()=>goTo(4)}/>
     {showScene&&<div className={'ww-scene-layer ww-scene-'+stage.phase}><JourneyScene stop={stop} label={stationGuide!.label} name={station.short}/></div>}
    </div>
    <nav className="ww-journey-stops" aria-label="Journey stops">{stations.map((s,i)=><button key={s.tool} type="button" aria-current={landed&&stop===i?'step':undefined} disabled={moving||(landed&&stop===i)} onClick={()=>goTo(i)}>{s.short}</button>)}</nav>
   </div>
   <div className="ww-journey-copy"><div className="ww-journey-story" data-tool={landed?station.tool:"overview"} data-phase={stage.phase} aria-live="polite">
    {stage.phase==='dock'&&<div className="ww-dock-entry">
     <p className="ww-story-eyebrow">The island trail</p>
     <h2>Start at the dock</h2>
     <p className="ww-story-intro">Pick an island or follow the trail. Coin Cove is an optional stop for checking exchange rates.</p>
     <button className="ww-secondary" type="button" onClick={()=>goTo(0)}>Start the trail</button>
     <button className="ww-guide-skip" type="button" onClick={()=>openToolGuide()}>Skip to the tool guide</button>
    </div>}
    {moving&&<p className="ww-small" role="status">{stage.phase==='folding'?'Back to the map…':stage.phase==='walking'?'Walking to the next island…':'Arriving…'}</p>}
    {landed&&<>
     <div className="ww-story-content">
     <p className="ww-story-eyebrow">{station.short} <span>{stationGuide!.label}</span></p>
     <h2>{station.name}</h2><p className="ww-story-intro">{station.tool==='weather'&&localCity?`Near ${localCity}? Check the forecast before you head out.`:station.story}</p>
     {station.tool==='weather'&&!localCity&&<div className="ww-story-locate"><button type="button" onClick={lookUpLocalCity} disabled={locationStatus==='Finding your city…'}>Use my location</button>{locationStatus&&<p role="status">{locationStatus}</p>}</div>}
     <ol className="ww-landing-steps">{station.quickSteps.map(step=><li key={step}>{step}</li>)}</ol>
     <div className="ww-journey-links"><Link to={stationGuide!.to}>{stationGuide!.action}</Link><a href="#guide-tools" onClick={()=>{setActive(station.tool);setExpanded(true);}}>Show me how</a></div>
     </div>
     <div className="ww-journey-pager"><button type="button" disabled={stop===0} onClick={()=>goTo(stop-1)}>Previous stop</button><button type="button" disabled={stop===stations.length-1} onClick={()=>goTo(stop+1)}>{stop===3?'Visit Coin Cove':'Next stop'}</button></div>
    </>}
   </div></div>
  </section>
  {(landed||directGuide)&&<details className="ww-guide-details" id="guide-tools" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}>
   <summary ref={guideSummary}>How to use each tool</summary>
   <h2 id="explore-guide">What do you want to do?</h2>
   <nav className="ww-guide-nav" aria-label="Guide topics">{visibleGuides.map(g=><button type="button" key={g.id} aria-pressed={active===g.id} aria-controls="guide-panel" onClick={()=>setActive(g.id)}>{g.label}</button>)}</nav>
   <section className="ww-panel ww-guide-section" id="guide-panel" aria-labelledby="guide-current">
    <figure><GuideIllustration id={guide.id} saved={practiceSaved}/><figcaption>{guide.example}</figcaption>
    {active==='food'&&<div className="ww-guide-practice">
     <button className="ww-secondary" type="button" aria-pressed={practiceSaved} onClick={()=>setPracticeSaved(old=>!old)}>{practiceSaved?'Undo example save':'Try saving this example'}</button>
     <p className="ww-small" role="status">{practiceSaved?'Saved in this example. On the real site, you’ll find saved places in My Trip.':'Practice only. This won’t change your trip.'}</p>
    </div>}</figure>
    <div><h2 id="guide-current">{guide.title}</h2><ol>{guide.steps.map(s=><li key={s}>{s}</li>)}</ol>
    {guide.tip&&<p className="ww-small">{guide.tip}</p>}<Link to={guide.to}>{guide.action}</Link></div>
   </section>
  </details>}
 </div></main>;
}
