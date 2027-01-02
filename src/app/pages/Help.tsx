import PublicArtwork, {useArtworkBackground} from "../components/PublicArtwork";
import {runtimeArtworkUrl} from "../../utils/visualAssets";
import {AGENDA_LABEL,AGENDA_PATH} from '../../utils/agendaNavigation';
import React,{useEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {FiClock,FiCloudLightning,FiDollarSign,FiMapPin,FiMoon,FiNavigation,FiX} from 'react-icons/fi';
import {cityNearPoint} from '../../utils/eventCities.mjs';
import {coordinate} from '../../utils/mapData.mjs';
import './help.css';
import {scenarioGuidance} from '../components/WhatIfGuidance';
import TravelStory from './TravelStory';
import type {TravelChapter} from './TravelStory';



import type {CSSProperties} from 'react';
type TrailPoint = {x: number; y: number};
type TrailStage = {at: number; to: number; phase: 'walking' | 'folding'} | {at: number; to: null; phase: 'dock' | 'revealing' | 'landed'};
const tripSyncEnabled=process.env.REACT_APP_TRIP_SYNC_ENABLED==='true';
const guides=[
 {id:'sights',label:'Explore',title:'Find places near you',to:'/attractions',action:'Open Explore',example:'Find a café, museum or hotel in your next city.',steps:['Search a city or use your location.','Choose Sightseeing, Food & Drink, Stays, Transport or Travel Essentials. Use Stays for accommodation.','Open a place for directions, or save it to My Trip → Favorites.'],tip:'Use Filters for cuisine or sorting. Opening hours, prices and directions may be missing; check with the venue.'},
 {id:'events',label:AGENDA_LABEL,title:'Find events and holidays',to:AGENDA_PATH,action:'Open '+AGENDA_LABEL,example:'Find something to do on a free afternoon.',steps:['Choose a city and tap Set travel city.','Pick a date to see events and public holidays.','Open Details, check the time and price, then save an event to Favorites. In your saved trip, select the listed date in Itinerary, then choose Add stop → Favorites & Pip → Saved events and Add to day.'],tip:'Events and holidays may be missing or change. Check the organiser’s website before booking.'},
 {id:'weather',label:'Weather',title:'Check what to wear',to:'/weather',action:'Open Weather',example:'Do you need a rain jacket today?',steps:['Search a city or use your location.','Check today’s weather or pick one of the next seven days.','Open Dress and pack for ideas on what to bring.'],tip:'Forecasts can change. Follow local official warnings in dangerous weather.'},
 {id:'clock',label:'World clock',title:'Check the time in another city',to:'/time',action:'Open World clock',example:'Is it a good time to call home?',steps:['Add a city in My city clocks.','Select the city to see its local time.','Keep the cities you need.'],tip:'Adding a clock does not change your trip destination.'},
 {id:'currency',label:'Currency',title:'See what something costs in your currency',to:'/currency',action:'Open Currency converter',example:'How much is 1,000 RUB in AUD?',steps:['Enter the amount.','Choose the From and To currencies.','See the estimated amount and when the rate was updated.'],tip:'This is a guide rate, not an exchange. Your bank may charge fees. It does not change your trip budget.'},
 {id:'budget',label:'My Trip',title:'Plan your trip and track spending',to:'/trip',action:'Open My Trip',example:'Plan a weekend away and remember what you spent.',steps:['Tap Make a trip. Choose your cities, dates and budget: Free activities only, Decide later or I have a budget.','Save your trip. Open Itinerary, choose a date and Add stop; use the menu beside a stop to edit it.','Use Set times or Let Pip suggest times when needed. Check estimated times, unknown venue hours and travel buffers before Save times. Visits without a suitable time remain in your plan.','Open Routes, choose Walk or Drive and Show route. An incomplete route keeps the verified legs. Record actual payments in Spending.'],tip:'Your plans and spending stay in this browser unless you explicitly copy, back up or enable private sync where available. Signing in alone does not move or update a trip.'},
 {id:'what-if',label:'What If',title:'Try a different plan without losing the original',to:'/trip',action:'Open My Trip to try What If',example:'Rain in Melbourne? Change today’s plans.',steps:['Open a saved trip and choose a day.','Tap What If and choose one change.','Compare the original and suggestion, including changes and any unknown time, route or price. Choose Use this plan if ready, Keep original, or Undo afterward.']},
 {id:'pip',label:'Pip',title:'Make a trip with Pip, one question at a time',to:'/trip/pip/preview',action:'See a sample plan',example:'Let Pip help plan a two-day trip.',steps:['In My Trip → My Journeys, tap Ask Pip to plan.','Tell Pip where, when and your budget. A free trip or no budget is fine.','Review the draft and choose Save to My Trip only when it’s ready. Check any proposed visit times, travel buffers and stops that need another day.'],tip:'You can also make a trip yourself. The example is not a live AI request.'}
];

function GuideIllustration({id}: {id: string}){
 const t=(x: number,y: number,label: string,props: React.SVGProps<SVGTextElement>={})=><text x={x} y={y} fill="#234944" fontSize="13" fontWeight="650" {...props}>{label}</text>;
 const pill=(x: number,y: number,w: number,label: string)=><g><rect x={x} y={y} width={w} height="28" rx="8" fill="#e1eee3"/>{t(x+9,y+18,label,{fontSize:11})}</g>;
 const blocks: Record<string, React.ReactNode>={
  sights:<><rect x="24" y="44" width="262" height="122" rx="12" fill="#e9efdf"/><path d="M43 128C76 111 103 129 135 104s64-33 125-34M120 49l18 50 64 60" fill="none" stroke="#fff9e9" strokeWidth="9"/><path d="M24 151c37-24 61-21 107 15H24z" fill="#baccaa"/>{[[69,108],[142,89],[232,73],[216,135]].map(([x,y],i)=><g key={x}><circle cx={x} cy={y} r="10" fill="#28665c"/><text x={x} y={y+3.5} textAnchor="middle" fontSize="9" fill="#fff">{i+1}</text></g>)}{t(43,94,'Park',{fontSize:10})}{t(107,73,'Market',{fontSize:10})}{t(239,59,'Inn',{fontSize:10})}{t(230,140,'Station',{fontSize:10})}</>,
  events:<><rect x="24" y="53" width="130" height="103" rx="10" fill="#e9f1e6"/>{t(37,74,'December')}{t(38,103,'12')}{t(75,103,'13')}<rect x="101" y="84" width="32" height="29" rx="7" fill="#28665c"/>{t(110,103,'14',{fill:'#fff'})}{t(38,132,'19')}{t(75,132,'20')}{t(109,132,'21')}{t(171,77,'14 December')}{pill(170,91,112,'Weekend market')}{pill(170,125,80,'Details')}</>,
  'what-if':<>{pill(25,48,130,'Bad weather')}{pill(25,94,112,'Original')}{pill(171,94,112,'Suggested')}{t(30,151,'Compare before you apply',{fontSize:12})}</>,
  weather:<><circle cx="69" cy="82" r="27" fill="#f1c679"/><path d="M44 110c0-14 13-21 24-17 10-18 37-12 40 6 12 0 18 7 18 16 0 8-7 15-17 15H59c-9 0-15-8-15-20Z" fill="#adc9d3"/><path d="m65 137-6 11m24-11-6 11m24-11-6 11" stroke="#588ba0" strokeWidth="4" strokeLinecap="round"/>{t(155,88,'18°C · Showers')}{pill(155,106,118,'Pack a rain jacket')}</>,
  clock:<>{[74,231].map((x,i)=><g key={x}><circle cx={x} cy="87" r="37" fill={i?'#dbe7ef':'#e4eee0'} stroke="#628b83" strokeWidth="2"/><path d={i?'M231 87v-22m0 22h16':'M74 87V61m0 26 20 8'} stroke="#28665c" strokeWidth="3" strokeLinecap="round"/></g>)}{t(37,146,'Your city')}{t(190,146,'Another city')}</>,
  currency:<>{pill(29,43,252,'From · RUB')}{pill(29,78,252,'To · AUD')}<rect x="29" y="120" width="252" height="44" rx="9" fill="#f5ead7"/>{t(41,147,'Estimated amount')}{t(236,148,'⇄',{fontSize:20})}</>,
  budget:<>{pill(26,46,145,'Trip budget · AUD 250')}<rect x="26" y="88" width="250" height="56" rx="10" fill="#f5ead7"/>{t(39,110,'Lunch')}{t(200,110,'AUD 18')}{t(39,131,'14 Dec',{fontSize:11})}{pill(26,150,131,'View in calendar')}</>,
  pip:<>{pill(29,48,174,'Plan a two-day trip')}<path d="M29 96h204a10 10 0 0 1 10 10v18a10 10 0 0 1-10 10H51l-14 9v-9h-8a10 10 0 0 1-10-10v-18a10 10 0 0 1 10-10" fill="#e0ece0"/>{t(36,119,'Pip · Review your draft')}{pill(151,145,124,'Save to My Trip')}</>
 };
 return <div className="ww-guide-art"><svg className="ww-guide-illustration" viewBox="0 0 310 190" aria-hidden="true" focusable="false"><rect x="4" y="4" width="302" height="182" rx="17" fill="#fbfcf6" stroke="#cadaD0"/><path d="M5 25h300" stroke="#dae7d9"/><circle cx="19" cy="15" r="3" fill="#dbad91"/><circle cx="30" cy="15" r="3" fill="#e1c283"/><circle cx="41" cy="15" r="3" fill="#9abca2"/>{blocks[id]}</svg><PaintedPip/></div>;
}


const stations=[
 {tool:'weather',name:'Check the weather',story:'Heading out? Check the forecast for your area first.',quickSteps:['Search a city or use your location.','See today or the next seven days.','Open Dress and pack for suggestions.']},
 {tool:'sights',name:'Explore what’s nearby',story:'Hungry or curious? Find places to eat, stay or explore on one map.',quickSteps:['Search a city or use your location.','Pick a category. For food, choose a cuisine.','Get directions or save a place to Favorites.']},
 {tool:'events',name:'Check the agenda',story:'A free afternoon? See what’s on when you’re there.',quickSteps:['Set your travel city.','Choose a day on the calendar.','Open Details for times and tickets. Save to Favorites.']},
 {tool:'budget',name:'Plan in My Trip',story:'Plan at your own pace, or let Pip help you get started.',quickSteps:['Review your dates, then save your plan to Trips.','Edit daily stops in Itinerary; check the map in Routes.','Finish the trip in Overview to keep it in your travel history.']},
 {tool:'currency',name:'Check exchange rates',story:'Spotted something you like? See what it costs in your currency.',quickSteps:['Enter an amount.','Choose the currencies to convert.','Check the conversion estimate.']}
];

const sceneArt: {alt: string; src: string; width:number; height:number}[]=[
 {src:'/guide/user-guide/weather.webp',width:1600,height:900,alt:'A woman checks the weather on her phone under the arches of a city square with Pip nearby'},
 {src:'/guide/user-guide/explore.webp',width:1500,height:1000,alt:'A woman checks her phone along a flower-lined shopping street in the old city with Pip nearby'},
 {src:'/guide/user-guide/agenda.webp',width:1500,height:1000,alt:'A woman checks an event programme at an evening city-square festival with Pip nearby'},
 {src:'/guide/user-guide/trip.webp',width:1500,height:1000,alt:'A woman writes in her travel journal at a sidewalk café with her phone and coffee with Pip nearby'},
 {src:'/guide/user-guide/currency.webp',width:1500,height:1000,alt:'A woman checks travel money on her phone while buying bread at a city market with Pip nearby'}
];
const storyScenes=[
 {id:'rain',example:'If it’s pouring outside, you could find a more comfortable way to spend the day.',title:'Bad weather',line:'“Let’s make a plan for this weather.”',image:'/guide/user-guide/rain.webp',alt:'A woman reads a paperback with a coffee inside a café while rain falls outside with Pip nearby',Icon:FiCloudLightning},
 {id:'sleep',example:'A little extra sleep sounds good. See what you can still do if you leave an hour later.',title:'Sleep more',line:'“Let’s take the morning slowly.”',image:'/guide/user-guide/sleep.webp',alt:'A woman takes an unhurried morning in a sunlit guesthouse room with Pip nearby',Icon:FiMoon},
 {id:'walk',example:'Tired feet? See whether a shorter route could take you to the same places.',title:'Walk less',line:'“Could a shorter route save some walking?”',image:'/guide/user-guide/walk.webp',alt:'A woman checks her phone at a city tram stop with Pip nearby',Icon:FiNavigation},
 {id:'spend',example:'Want to leave a little more money for tomorrow? See what you could skip or swap.',title:'Spend less',line:'“Let’s try the local bakery.”',image:'/guide/user-guide/spend.webp',alt:'A woman chooses an inexpensive snack at a city bakery with Pip nearby',Icon:FiDollarSign},
 {id:'time',example:'Need to catch a train? See which places still fit before you have to leave.',title:'Less time',line:'“Let’s leave enough time for the train.”',image:'/guide/user-guide/time.webp',alt:'A woman checks her watch and ticket inside a grand railway station with Pip nearby',Icon:FiClock},
 {id:'skip',example:'Not feeling that extra detour? See what the rest of the day could look like without it.',title:'Skip a stop',line:'“Let’s keep going and skip the detour.”',image:'/guide/user-guide/skip.webp',alt:'A woman holding a camera notices a small ginger cat at a cobblestone street fork with Pip nearby',Icon:FiMapPin}
] as const;
type StorySceneId=typeof storyScenes[number]['id'];
function WhatIfScenarioGuide(){
 const [page,setPage]=useState(0);
 const scenario=storyScenes[page],guidance=scenarioGuidance[scenario.id],Icon=scenario.Icon;
 return <section className="ww-whatif-guide" style={{gridColumn:"1/-1",borderTop:"1px solid #d4e2d7",paddingTop:12}} aria-labelledby="adaptive-guide-title">
  <header className="ww-whatif-guide-header" style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:7,flexWrap:"wrap"}}>
   <div><h3 id="adaptive-guide-title" style={{fontWeight:700}}>Choose what you want to change</h3><p>Plans change. Your trip can too.</p></div>
   <span className="ww-whatif-guide-count" aria-live="polite">Scenario {page+1} of {storyScenes.length}</span>
  </header>
  <div className="ww-guide-nav ww-whatif-guide-tabs" style={{marginTop:10}} role="group" aria-label="Choose a scenario example">
   {storyScenes.map(({id,title,Icon:SceneIcon},index)=><button key={id} type="button" aria-pressed={index===page} aria-controls="ww-whatif-guide-page" style={{gap:6,minHeight:44,flex:"1 0 125px",justifyContent:"center"}} onClick={()=>setPage(index)}><SceneIcon aria-hidden="true"/><span>{title}</span></button>)}
  </div>
  <article id="ww-whatif-guide-page" className="ww-whatif-guide-page" style={{background:"#f7faf4",border:"1px solid #d4e2d7",borderRadius:12,padding:12}} aria-labelledby="ww-whatif-guide-scenario" aria-live="polite">
   <div className="ww-whatif-guide-page-title" style={{display:"flex",gap:8,marginBottom:8}}><Icon aria-hidden="true" style={{flex:"none",marginTop:4,color:"#276a65"}}/><div><h4 id="ww-whatif-guide-scenario" style={{fontWeight:700,color:"#245e57"}}>{scenario.title}</h4><p>{guidance.purpose}</p></div></div>
   <ol aria-label="How to use this scenario" style={{listStyle:"decimal"}}>{guidance.steps.map(step=><li key={step}>{step}</li>)}</ol>
   <p className="ww-reading-note ww-whatif-guide-example" style={{background:"#fffaf0",padding:8,borderLeft:"3px solid #d7a26f"}}><strong>Example: </strong>{guidance.example}</p>
  </article>
  <div className="ww-journey-pager ww-whatif-guide-pager" style={{justifyContent:"space-between"}} aria-label="Scenario pages">
   <button type="button" disabled={page===0} style={{minHeight:44}} onClick={()=>setPage(x=>Math.max(0,x-1))}>‹ Previous</button>
   <span aria-hidden="true">{page+1} / {storyScenes.length}</span>
   <button type="button" disabled={page===storyScenes.length-1} style={{minHeight:44}} onClick={()=>setPage(x=>Math.min(storyScenes.length-1,x+1))}>Next ›</button>
  </div>
  <details className="ww-guide-details ww-whatif-guide-checks">
   <summary>What to check before applying</summary>
   <ul style={{listStyle:"disc",paddingLeft:20}}><li>Some visit times are estimates. Check unknown opening hours and missing routes. You can leave a flexible stop for another day.</li>
   <li>Bookings, paid activities, activities already started and must-keep stops stay protected. Unknown prices are not free.</li>
   <li>Ready: use the new plan. Needs review: check the details or change your choices. No suitable alternative: keep the original or try again.</li>
   <li>Use this plan saves your changes. Keep original leaves your trip as it was. Undo restores the previous day if you have not changed it again. You can remove a flexible stop even if its new route cannot be checked.</li></ul>
  </details>
 </section>;
}

const chapterTitles=['Check the weather.','Find places to explore.','See what’s on.','Plan your day, your way.','Check exchange rates.'];
const journeyChapters:TravelChapter[]=stations.map((station,index)=>{
 const guide=guides.find(item=>item.id===station.tool)!;
 return {id:station.tool,label:guide.label,title:chapterTitles[index],text:station.story,
  ...sceneArt[index],steps:station.quickSteps,to:guide.to,action:'Continue to '+guide.label};
});

// Pip remains a small visual accent in the technical diagrams, never on the photos.
function PaintedPip(){
 const artwork=useArtworkBackground("/guide/pip-storybook-blue.webp");
 return <span className="ww-painted-pip" style={{"--pip-art":artwork} as React.CSSProperties} aria-hidden="true"><span className="ww-pip-body"/></span>;
}

function GuideVoice({label}:{label:string}){
 return <div className="ww-guide-eyebrow"><p className="ww-story-eyebrow">{label}</p>
  <button type="button" className="ww-guide-pip" aria-label="Ask Pip about this tool" onClick={e=>window.dispatchEvent(new CustomEvent('pip-open',{detail:{trigger:e.currentTarget}}))}>
   <PublicArtwork src="/guide/pip-storybook-blue.webp" alt="" aria-hidden="true" width={192} height={142}/> Ask Pip
  </button>
 </div>;
}

function JourneyScene({stop,label,interactive,story,setStory}: {stop: number; label: string; interactive: boolean; story: StorySceneId|null; setStory: (id: StorySceneId|null)=>void}){
 const art=sceneArt[stop];
 const [opening,setOpening]=useState(false);
 const openButton=useRef<HTMLButtonElement>(null),closeButton=useRef<HTMLButtonElement>(null);
 const timer=useRef<number | undefined>(undefined),nextFocus=useRef<'open'|'close'>();
 const active=interactive&&stop===3;
 useEffect(()=>()=>window.clearTimeout(timer.current),[]);
 useEffect(()=>{
  if(!active){window.clearTimeout(timer.current);nextFocus.current=undefined;setOpening(false);return;}
  const nextImage=new Image();nextImage.onerror=()=>{nextImage.onerror=null;nextImage.src=storyScenes[0].image;};nextImage.src=runtimeArtworkUrl(storyScenes[0].image)??storyScenes[0].image;
 },[active]);
 useEffect(()=>{
  if(nextFocus.current==='close'&&story){closeButton.current?.focus({preventScroll:true});nextFocus.current=undefined;}
  if(nextFocus.current==='open'&&!story){openButton.current?.focus({preventScroll:true});nextFocus.current=undefined;}
 },[story]);
 function openStory(){
  if(opening)return;
  const reveal=()=>{nextFocus.current='close';setStory('rain');setOpening(false);};
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){reveal();return;}
  setOpening(true);
  timer.current=window.setTimeout(reveal,230);
 }
 const selected=active?storyScenes.find(item=>item.id===story):undefined;
 const sceneLabel=selected?'What If':label;
 return <figure className="ww-big-scene" aria-label={sceneLabel+' illustration'}>
  <div className={'ww-scene-field ww-scene-still'+(selected?' ww-whatif-scene':'')} data-scene={stop+1} data-story={selected?.id}>
   {selected
    ?<PublicArtwork key={selected.id} className="ww-scene-single ww-guide-slide" src={selected.image} alt={selected.alt}/>
    :<PublicArtwork key={label} className="ww-scene-single" src={art.src} alt={art.alt} {...{fetchPriority:"high"}}/>}
   <figcaption className="ww-scene-caption"><b>{sceneLabel}</b></figcaption>
   {active&&!selected&&<button ref={openButton} type="button" className={'ww-scene-speech'+(opening?' ww-scene-speech-nudge':'')} aria-label="What if plans change? Open What If scene" aria-controls="ww-my-trip-story" aria-expanded={false} onClick={openStory}>“What if plans change?”</button>}
   {selected&&<>
    <div className="ww-scene-story-tools">
     <button ref={closeButton} className="ww-scene-back" type="button" aria-label="Back to My Trip illustration" onClick={()=>{nextFocus.current='open';setStory(null);}}><FiX aria-hidden="true"/></button>
    </div>
    <div className="ww-scene-choices" role="group" aria-label="What If scenes" aria-controls="ww-my-trip-story">
     {storyScenes.map(({id,title,Icon})=><button key={id} type="button" aria-pressed={selected.id===id} onClick={()=>setStory(id)}><Icon aria-hidden="true"/><span>{title}</span></button>)}
    </div>
   </>}
  </div>
 </figure>;
}


const WALK_MS=3800, REVEAL_MS=780, FOLD_MS=660;
// Schematic tutorial trail across the fictional city's squares and central bridge.
const points=[{x:14,y:89},{x:22,y:77},{x:29,y:52},{x:62,y:53},{x:80,y:36},{x:83,y:58}];
const legs=[
 [points[0],{x:17,y:84},{x:19,y:80},points[1]],
 [points[1],{x:24,y:68},{x:27,y:60},points[2]],
 [points[2],{x:27,y:62},{x:32,y:66},{x:39,y:62},{x:46.5,y:55.5},{x:49,y:53.7},{x:57,y:53.4},points[3]],
 [points[3],{x:65,y:51},{x:69,y:46},{x:74,y:40},points[4]]
];
const coinLeg=[points[3],{x:66,y:55},{x:73,y:59},{x:79,y:60},points[5]];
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

const GUIDE_GAIT='/guide/user-guide/guide-walker-walk.webp';

function WalkingTraveler({moving,back,gaitReady,gaitSource}: {moving: boolean; back: boolean; gaitReady?: boolean;gaitSource:string}){
 const still=useArtworkBackground("/guide/user-guide/guide-walker-still.webp");
 return <div className={'ww-hiker-stride'+(back?' ww-hiker-back':'')} aria-hidden="true">
  <span className="ww-hiker-pose" style={{"--ww-hiker-still":still,"--ww-hiker-gait":'url("'+gaitSource+'")'} as React.CSSProperties} data-walking={moving?'true':undefined} data-gait={moving&&gaitReady?'ready':undefined}/>
 </div>;
}

function TrailOverview({stage,visited,onCurrency}: {stage: TrailStage; visited: number[]; onCurrency: (keyboard: boolean) => void}){
 const from=points[stage.at+1];
 const moving=stage.phase==='walking';
 const routeForStage=moving&&stage.to!==null?walkingRoute(stage.at+1,stage.to+1):null;
 const firstHorizontal=routeForStage?.slice(1).find(p=>Math.abs(p.x-from.x)>0.01);
 const back=Boolean(firstHorizontal&&firstHorizontal.x<from.x);
 const traveler=React.useRef<HTMLDivElement>(null);
 const [gaitReady,setGaitReady]=useState(false);
 const [gaitSource,setGaitSource]=useState(GUIDE_GAIT);
 useEffect(()=>{
  const gait=new Image();
  gait.onload=()=>{setGaitSource(gait.src);setGaitReady(true);};
  gait.onerror=()=>{gait.onerror=null;gait.src=GUIDE_GAIT;};
  gait.src=runtimeArtworkUrl(GUIDE_GAIT)??GUIDE_GAIT;
  return ()=>{gait.onload=null;gait.onerror=null;};
 },[]);
 useEffect(()=>{
  const node=traveler.current;
  if(!moving||!node||typeof node.animate!=='function'||window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)return;
  const legsToTravel=walkingRoute(stage.at+1,stage.to+1);
  const map=node.parentElement;
  const width=map?.clientWidth||600,height=map?.clientHeight||400;
  const distances=legsToTravel.map((p,i)=>i?Math.hypot((p.x-legsToTravel[i-1].x)*width/100,(p.y-legsToTravel[i-1].y)*height/100):0);
  const length=distances.reduce((a,b)=>a+b,0);
  // Fit complete left-right strides to each route without rushing the cadence.
  const cycles=Math.max(3,Math.min(5,Math.round(length/(node.clientWidth*1.35))));
  node.style.setProperty('--stride-ms',(WALK_MS/cycles)+'ms');
  let progress=0;
  const frames=legsToTravel.map((p,i)=>({left:p.x+'%',top:p.y+'%',offset:length?(progress+=distances[i])/length:0}));
  const timing={duration:WALK_MS,easing:'cubic-bezier(.24,.04,.76,.96)',fill:'both' as const};
  const animation=node.animate(frames,timing);
  let direction=back?-1:1;
  const facing=frames.map(({offset},i)=>{
   const dx=(legsToTravel[i+1]?.x??legsToTravel[i].x)-legsToTravel[i].x;
   if(Math.abs(dx)>.01)direction=dx<0?-1:1;
   return {offset,transform:'scaleX('+direction+')',easing:'steps(1, end)'};
  });
  const turn=node.querySelector('.ww-hiker-stride')?.animate(facing,timing);
  return ()=>{animation.cancel();turn?.cancel();};
 },[moving,stage.at,stage.to,back]);
 return <div className="ww-trail-overview" aria-label="Illustrative tool route map">
  <PublicArtwork className="ww-trail-landscape" src="/guide/user-guide/overview.webp" alt="" {...{fetchPriority:"high"}} draggable={false}/>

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
   <WalkingTraveler moving={moving} back={back} gaitReady={gaitReady} gaitSource={gaitSource}/>
  </div>
  {stage.phase==='dock'&&<button className="ww-coin-cove" type="button" aria-label="Open the Currency stop" onClick={e=>onCurrency(e.detail===0)}>
   <span aria-hidden="true">Currency</span>
  </button>}
 </div>;
}

export default function Help(){
 const [params]=useSearchParams();
 const linkedWhatIf=params.get('tool')==='what-if';
 const [active,setActive]=useState<string | null>(linkedWhatIf?'what-if':null),[expanded,setExpanded]=useState(linkedWhatIf);
 const [visited,setVisited]=useState<number[]>([]),[directGuide,setDirectGuide]=useState(linkedWhatIf);
 const guideSummary=useRef<HTMLElement>(null);
 const stopNavigation=useRef<HTMLElement>(null);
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
 const [stage,setStage]=useState<TrailStage>({at:-1,to:null,phase:'dock'});
 const [story,setStory]=useState<StorySceneId|null>(null);
 const stop=stage.at;
 const moving=stage.phase!=='landed'&&stage.phase!=='dock';
 const station=stations[stop],stationGuide=station&&guides.find(g=>g.id===station.tool);
 const showScene=stop>=0&&['revealing','landed','folding'].includes(stage.phase);
 const landed=stage.phase==='landed';
 const selectedStory=landed&&stop===3?storyScenes.find(scene=>scene.id===story):undefined;
 const visibleGuides=directGuide?guides:guides.filter(g=>g.id==='currency'||visited.some(i=>stations[i].tool===g.id)||(visited.includes(3)&&['sights','clock','pip','what-if'].includes(g.id)));
 const guide=visibleGuides.find(g=>g.id===active)||stationGuide||visibleGuides[0];
 function arrive(index: number){
  setVisited(old=>old.includes(index)?old:[...old,index]);
  setActive(stations[index].tool);
  setStage({at:index,to:null,phase:'landed'});
 }
 function goTo(index: number,animate=true,keyboard=false){
  if(index<0||index>=stations.length||(landed&&index===stop)||(animate&&moving))return;
  // Keep keyboard focus on a persistent control before the dock or pager unmounts.
  if(keyboard)stopNavigation.current?.querySelectorAll('button')[index]?.focus({preventScroll:true});
  setExpanded(false);
  setStory(null);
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
  <header className="ww-home-hero ww-guide-cover" data-cinema-cover><div><span className="ww-kicker">EXPLORE YOUR WAY</span><h1>User Guide</h1><h2>Plan your first trip.</h2>
   <p>Find places, plan your days and keep track of your trip. Start wherever you like.</p>
   <a className="ww-story-jump" href="#guide-travel-story">Browse the illustrated guide <span aria-hidden="true">↓</span></a>
  </div><PublicArtwork className="ww-home-hero-art" src="/guide/user-guide/trip.webp" alt="" aria-hidden="true" loading="eager"/></header>
  <section className="ww-first-trip-guide" aria-labelledby="ww-first-trip-guide-title">
   <h2 id="ww-first-trip-guide-title">How it works</h2>
   <div className="ww-first-trip-actions"><Link to="/attractions">Start with Explore <span aria-hidden="true">→</span></Link><Link to="/trip#trip-starter">Make a trip instead</Link><Link to="/trip/pip/preview">Open the Melbourne example</Link></div>
   <ol>
    <li><span aria-hidden="true">01</span><div><h3>Save places</h3><p>Save a place in Explore, or add it to a day in your trip.</p></div></li>
    <li><span aria-hidden="true">02</span><div><h3>Plan each day</h3><p>Choose your city and dates. Add places yourself or ask Pip for ideas.</p></div></li>
    <li><span aria-hidden="true">03</span><div><h3>Track your trip</h3><p>Check your daily map and record what you spend.</p></div></li>
   </ol>
  </section>
  <section className="ww-journey" aria-label="Interactive tool trail">
   <div className="ww-journey-visual">
    <div className="ww-trail-stage" style={({'--walk-ms':WALK_MS+'ms','--fold-ms':FOLD_MS+'ms','--reveal-ms':REVEAL_MS+'ms','--focus-x':points[stop+1].x+'%','--focus-y':points[stop+1].y+'%'} as CSSProperties)}>
     <TrailOverview stage={stage} visited={visited} onCurrency={keyboard=>goTo(4,true,keyboard)}/>
     {showScene&&<div className={'ww-scene-layer ww-scene-'+stage.phase}><JourneyScene key={stop} stop={stop} label={stationGuide!.label} interactive={landed} story={story} setStory={setStory}/></div>}
    </div>
    <nav ref={stopNavigation} className="ww-journey-stops ww-label-grid" aria-label="Journey stops">{stations.map((s,i)=><button key={s.tool} type="button" aria-current={landed&&stop===i?'step':undefined} onClick={()=>goTo(i,!moving)}><span className="ww-stop-name">{guides.find(g=>g.id===s.tool)?.label}</span></button>)}</nav>
   </div>
   <div className="ww-journey-copy"><div className="ww-journey-story" data-tool={landed?station.tool:"overview"} data-phase={stage.phase} aria-live="polite">
    {stage.phase==='dock'&&<div className="ww-dock-entry">
     <GuideVoice label="Interactive tool trail"/>
     <h2>Choose your first tool</h2>
     <p className="ww-story-intro">Choose a tool on the map, or skip to the guide. This is an example, not a real route.</p>
     <button className="ww-secondary" type="button" onClick={e=>goTo(0,true,e.detail===0)}>Start the trail</button>
     <button className="ww-guide-skip" type="button" onClick={()=>openToolGuide()}>Skip to the tool guide</button>
    </div>}
    {moving&&<p className="ww-small" role="status">{stage.phase==='folding'?'Back to the map…':stage.phase==='walking'?'Moving to the next tool…':'Arriving…'}</p>}
    {landed&&<>
     <div className="ww-story-content" key={selectedStory?.id??station.tool} id={station.tool==='budget'?'ww-my-trip-story':undefined}>
     {selectedStory?<div className="ww-whatif-example">
      <GuideVoice label="My Trip · What If"/>
      <h2>{selectedStory.title}</h2>
      <p className="ww-whatif-example-line">{selectedStory.line}</p>
      <p className="ww-story-intro">In your saved trip, choose a day and open What If.</p>
      <ol className="ww-landing-steps" aria-label={selectedStory.title+' instructions'}>{scenarioGuidance[selectedStory.id].steps.map(step=><li key={step}><span>{step}</span></li>)}</ol>
      <p className="ww-small">Nothing changes until you confirm. Undo is available after applying.</p>
      <div className="ww-whatif-example-links"><Link className="ww-secondary" to="/trip#trip-plans">Try What If</Link>{selectedStory.id==='rain'&&<Link to="/weather" aria-label="Check the weather">Weather</Link>}</div>
     </div>:<>
     <GuideVoice label={stationGuide!.label}/>
     <h2>{station.name}</h2><p className="ww-story-intro">{station.tool==='weather'&&localCity?`Near ${localCity}? Check the forecast before you head out.`:station.story}</p>
     <div className="ww-journey-links"><Link to={stationGuide!.to}>{stationGuide!.action}</Link><a href="#guide-tools" onClick={()=>{setActive(station.tool);setExpanded(true);}}>Show me how</a></div>
     {station.tool==='weather'&&!localCity&&<div className="ww-story-locate"><button type="button" onClick={lookUpLocalCity} disabled={locationStatus==='Finding your city…'}>Use my location</button>{locationStatus&&<p role="status">{locationStatus}</p>}</div>}
     <ol className="ww-landing-steps">{(tripSyncEnabled&&station.tool==='budget'?station.quickSteps.slice(0,2):station.quickSteps).map(step=><li key={step}>{step}</li>)}
      {tripSyncEnabled&&station.tool==='budget'&&<li><span><Link to="/trip#trip-sync">Back up or copy trips</Link> (optional).</span></li>}
     </ol>
     </>}
     </div>
     <div className="ww-journey-pager"><button type="button" disabled={stop===0} onClick={e=>goTo(stop-1,true,e.detail===0)}>Previous stop</button><button type="button" disabled={stop===stations.length-1} onClick={e=>goTo(stop+1,true,e.detail===0)}>{stop===3?'Go to Currency':'Next stop'}</button></div>
    </>}
   </div></div>
  </section>
  {(landed||directGuide)&&<details className="ww-guide-details" id="guide-tools" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}>
   <summary ref={guideSummary}>How to use each tool</summary>
   <h2 id="explore-guide">What do you want to do?</h2>
   <nav className="ww-guide-nav" aria-label="Guide topics">{visibleGuides.map(g=><button type="button" key={g.id} aria-pressed={active===g.id} aria-controls="guide-panel" onClick={()=>setActive(g.id)}>{g.label}</button>)}</nav>
   <section className="ww-panel ww-guide-section" data-topic={guide.id} style={guide.id==='what-if'?{gridTemplateColumns:"minmax(95px,min(23%,180px)) minmax(0,1fr)",gap:12}:undefined} id="guide-panel" aria-labelledby="guide-current">
    <figure><GuideIllustration id={guide.id}/><figcaption>{guide.example}</figcaption></figure>
    <div><h2 id="guide-current">{guide.title}</h2>{guide.id==='what-if'?<details className="ww-guide-details ww-whatif-guide-intro"><summary>How it works</summary><ol style={{listStyle:"decimal"}}>{guide.steps.map(s=><li key={s}>{s}</li>)}</ol></details>:<ol style={{listStyle:"decimal"}}>{guide.steps.map(s=><li key={s}>{s}</li>)}</ol>}
    {guide.tip&&<details className="ww-guide-details ww-guide-important"><summary>Good to know</summary><p>{guide.tip}</p>{tripSyncEnabled&&guide.id==='budget'&&<p>Back up your trips on the first device. On the other device, sign in to the same account and copy missing trips. This is a manual copy, not automatic sync.</p>}</details>}
    <div className="ww-guide-links"><Link to={guide.to}>{guide.action}</Link>
     {tripSyncEnabled&&guide.id==='budget'&&<Link to="/trip#trip-sync">Backup and copying options</Link>}
     {guide.id==='budget'&&<Link to="/privacy">How travel data is stored</Link>}
     {guide.id==='pip'&&<Link to="/trip">Open My Trip to ask Pip</Link>}
    </div></div>
    {guide.id==='what-if'&&<WhatIfScenarioGuide/>}
   </section>
  </details>}
  <TravelStory id="guide-travel-story" title="A little help along the way." intro="Take your time, or jump right to whatever is on your mind today." chapters={journeyChapters}/>
 </div></main>;
}
