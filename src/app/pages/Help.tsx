import {AGENDA_LABEL,AGENDA_PATH} from '../../utils/agendaNavigation';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {FiClock,FiCloudLightning,FiDollarSign,FiMapPin,FiMoon,FiNavigation,FiX} from 'react-icons/fi';
import {cityNearPoint} from '../../utils/eventCities.mjs';
import {coordinate} from '../../utils/mapData.mjs';
import './help.css';
import TravelStory from './TravelStory';
import type {TravelChapter} from './TravelStory';



import type {CSSProperties} from 'react';
type TrailPoint = {x: number; y: number};
type TrailStage = {at: number; to: number; phase: 'walking' | 'folding'} | {at: number; to: null; phase: 'dock' | 'revealing' | 'landed'};
const tripSyncEnabled=process.env.REACT_APP_TRIP_SYNC_ENABLED==='true';
const guides=[
 {id:'sights',label:'Explore',title:'Find places near you',to:'/attractions',action:'Open Explore',example:'Example: find a place to stay, eat or shop',steps:['Search any city, or choose Current Location. On your phone, tap Filters to see the categories.','Choose Sightseeing, Food & Drink, Stays, Transport or Travel Essentials. Use Stays for accommodation and Travel Essentials for things like supermarkets.','In Food & drink, pick a cuisine. Under Filters, sort by Recommended or Nearest first.','Open a result for directions, or save it to My Trip → Favorites. A favorite doesn’t have a date yet.']},
 {id:'events',label:AGENDA_LABEL,title:'See local events and holidays',to:AGENDA_PATH,action:'Open '+AGENDA_LABEL,example:'Example: see what’s on near you on the 14th',steps:['Find a city and choose Set travel city.','Pick a date to see its events and public holidays. If the list is long, scroll inside it for more.','Open Details to check the organiser’s time and price. Save an event to Favorites. To schedule it, open your plan in My Trip, choose a listed date, then select Add to day under Saved events.']},
 {id:'weather',label:'Weather',title:'Check what to wear',to:'/weather',action:'Open Weather',example:'Example: check whether you’ll need a rain jacket',steps:['Search for your city, or choose Current location.','Look at today or the next seven days.','Open Dress and pack for clothing and packing suggestions.']},
 {id:'clock',label:'World clock',title:'Check the time in another city',to:'/time',action:'Open World clock',example:'Example: compare your local time with another city',steps:['Add a city in My city clocks.','Pick a city to see its time and whether it’s day or night.','Keep your own clock favourites. They don’t change your trip city.']},
 {id:'currency',label:'Currency',title:'Compare exchange rates',to:'/currency',action:'Open Currency converter',example:'Example: see what 1,000 Russian rubles (RUB) is worth in Australian dollars (AUD)',steps:['Enter the amount you want to convert.','Open From or To and search by country, currency name or code. Choose a currency from each list.','Check the estimate and when the rate was updated. Your bank or exchange counter may charge fees.'],tip:'The currency converter gives you an estimate. It does not exchange money or change your My Trip budget.'},
 {id:'budget',label:'My Trip',title:'Build your plan and log what you spend',to:'/trip',action:'Open My Trip',example:'Example: plan a weekend and record what lunch cost',steps:['In Trips, choose Make a trip. Choose where you’re leaving from and where you’re going, then pick your dates.','Pick Free / no spending planned, Decide later, or set an amount. Review the plan, then choose Save to My Trip.','Find saved places and events in Favorites. Pick a day in your plan when you’re ready to add a stop.','In Spending, record what you actually paid. Tap a date to see its entries. Totals stay separate by currency.'],tip:'Plans and expenses stay in this browser until you choose to back them up. Signing in alone does not move or update a trip.'},
 {id:'what-if',label:'What If',title:'Try a different plan without losing the original',to:'/trip',action:'Open My Trip to try What If',example:'Example: bad weather changes your Melbourne trip.',steps:['In My Trip, open a saved trip, choose a day, then tap What If.','Choose one change: Bad weather, Sleep more, Walk less, Spend less, Less time or Skip a stop.','Compare Original and Suggested. Keep original if you prefer it. On your own trip, choose Use this plan when it’s available, or Undo afterward.'],tip:'Open any of your saved trips to try it. Some changes need checked routes, times or prices before they can be applied.'},
 {id:'pip',label:'Pip',title:'Make a trip with Pip, one question at a time',to:'/trip/pip/preview',action:'See a sample plan',example:'Example: make a free two-day plan, then review it',steps:['In My Trip → Trips, choose Ask Pip to plan. Choose both your departure city and destination.','Answer one question at a time: destination, start date, trip length and budget. Choose Custom dates or a free trip if that suits you.','Review the draft and choose Save to My Trip only when it’s ready. You can edit it later in Trips.'],tip:'You can plan without Pip: use Make a trip in My Trip. The sample below is only an example and doesn’t send an AI request.'}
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
 return <div className="ww-guide-art"><svg className="ww-guide-illustration" viewBox="0 0 310 190" aria-hidden="true" focusable="false"><rect x="4" y="4" width="302" height="182" rx="17" fill="#fbfcf6" stroke="#cadaD0"/><path d="M5 25h300" stroke="#dae7d9"/><circle cx="19" cy="15" r="3" fill="#dbad91"/><circle cx="30" cy="15" r="3" fill="#e1c283"/><circle cx="41" cy="15" r="3" fill="#9abca2"/>{blocks[id]}</svg><PaintedPip key={id} still/></div>;
}


const stations=[
 {tool:'weather',name:'Check the weather',story:'Check the forecast for your area before heading out.',quickSteps:['Search a city or use your location.','See today or the next seven days.','Open Dress and pack for suggestions.']},
 {tool:'sights',name:'Explore what’s nearby',story:'Find places to eat and stay, sights to visit, supermarkets and transport on one map.',quickSteps:['Search a city or use your location.','Pick a category. For food, choose a cuisine.','Get directions or save a place to Favorites.']},
 {tool:'events',name:'Check the agenda',story:'Pick a date to see local events and holidays.',quickSteps:['Set your travel city.','Choose a day on the calendar.','Open Details for times and tickets. Save to Favorites.']},
 {tool:'budget',name:'Plan in My Trip',story:'Make a trip yourself or let Pip ask one question at a time.',quickSteps:['Review your dates, then save your plan to Trips.','Keep places in Favorites and record payments in Spending.','Finish the trip to keep it in your travel history.']},
 {tool:'currency',name:'Check exchange rates',story:'See what your travel money is worth before you exchange it.',quickSteps:['Enter an amount.','Choose the currencies to convert.','Check the conversion estimate.']}
];

const sceneArt: {alt: string; src: string}[]=[
 {src:'/guide/island-scene-weather-integrated.webp',alt:'A windy island lookout, clouds, birds and a weather station; the traveler rests on a stone bench'},
 {src:'/guide/willowmere-explore-integrated.webp',alt:'A village under a willow tree with a map stand, market, inn and railway stop; the traveler studies the map'},
 {src:'/guide/island-scene-agenda-integrated.webp',alt:'Lanterns and a music stage at an evening market; the traveler holds an event programme'},
 {src:'/guide/island-scene-my-trip-integrated.webp',alt:'A quiet cove and a travel journal beside a cottage; the traveler relaxes on the bench'},
 {src:'/guide/coin-cove-arrival-integrated.webp',alt:'A painted island exchange house beside a wooden footbridge and turquoise sea; the traveler holds a coin purse'}
];
const storyScenes=[
 {id:'rain',example:'See how bad weather could change your day.',title:'Bad weather',line:'“Let’s make a plan for this weather.”',image:'/guide/what-if-bad-weather-bench.webp',alt:'A traveler sits on a station bench with a map, beside windows showing a storm, snow and summer haze',Icon:FiCloudLightning},
 {id:'sleep',example:'See what still fits if you leave an hour later.',title:'Sleep more',line:'“Let’s take the morning slowly.”',image:'/guide/what-if-courtyard-breakfast-seated.webp',alt:'A traveler sits with a cup at a courtyard breakfast table',Icon:FiMoon},
 {id:'walk',example:'Compare a shorter walking route with the same stops.',title:'Walk less',line:'“That footbridge is a shortcut.”',image:'/guide/what-if-riverside-footbridge-integrated.webp',alt:'A footbridge on a short path through a riverside park, where the traveler stops to enjoy the view',Icon:FiNavigation},
 {id:'spend',example:'See what you could skip or swap to spend less.',title:'Spend less',line:'“A picnic with a view?”',image:'/guide/what-if-market-picnic-seated.webp',alt:'A traveler unwraps a sandwich on a picnic blanket beside a market',Icon:FiDollarSign},
 {id:'time',example:'See which stops still fit if you need to finish early.',title:'Less time',line:'“We can still make it to the lookout.”',image:'/guide/what-if-hill-town-watch.webp',alt:'A traveler checks her watch at a stone lookout above a railway town',Icon:FiClock},
 {id:'skip',example:'Compare the rest of your day without the extra stop.',title:'Skip a stop',line:'“Let’s keep going and skip the detour.”',image:'/guide/what-if-woodland-map.webp',alt:'A traveler kneels to read a map at a woodland fork near a waterfall',Icon:FiMapPin}
] as const;
type StorySceneId=typeof storyScenes[number]['id'];
const chapterTitles=['Before we set off.','Where shall we go?','What’s happening today?','Our day, our way.','A little travel money.'];
const journeyChapters:TravelChapter[]=stations.map((station,index)=>{
 const guide=guides.find(item=>item.id===station.tool)!;
 return {id:station.tool,label:guide.label,title:chapterTitles[index],text:station.story,
  ...sceneArt[index],steps:station.quickSteps,to:guide.to,action:'Continue to '+guide.label};
});

type PipPlacement={left:number;top:number;x:number;y:number;rest?:string;duration:number;size?:'tiny'|'story'};
// Scene-relative anchors sit on visible surfaces or in clear air beside the girl.
const toolPip:readonly PipPlacement[]=[
 {left:63,top:53,x:-200,y:-14,rest:'railing',duration:1450},
 {left:82,top:60,x:200,y:-20,rest:'map board',duration:1400},
 {left:26,top:38,x:0,y:-185,rest:'market stall',duration:1500},
 {left:50,top:59,x:150,y:-96,rest:'bench',duration:1550,size:'tiny'},
 {left:83,top:45,x:-140,y:-250,rest:'counter',duration:1450}
];
const storyPip:Record<StorySceneId,PipPlacement>={
 rain:{left:29,top:59,x:130,y:-75,rest:'suitcase',duration:1600,size:'story'},
 sleep:{left:25,top:55,x:-60,y:-145,rest:'table edge',duration:1800,size:'story'},
 walk:{left:50,top:44,x:175,y:-45,rest:'bridge railing',duration:1400},
 spend:{left:54,top:43,x:156,y:-28,duration:1350,size:'story'},
 time:{left:55,top:51,x:-125,y:-114,rest:'stone ledge',duration:1550,size:'story'},
 skip:{left:47,top:45,x:-75,y:-135,rest:'branch',duration:1650,size:'story'}
};

// Reuse the painted sprite as three overlapping pieces so the wings can pivot
// independently without moving or redrawing Pip's face.
const pipWings=[
 {clipPath:'polygon(0 0,28% 0,35% 42%,45% 62%,31% 88%,0 72%)',transformOrigin:'38% 54%',fold:'rotate(-22deg) scale(.42,.62)'},
 {clipPath:'polygon(62% 52%,74% 40%,100% 37%,100% 82%,56% 82%,59% 65%)',transformOrigin:'63% 60%',fold:'rotate(24deg) scale(.48,.64)'}
];
const sceneOverlay={inset:0,width:'100%',height:'100%',aspectRatio:'auto'};
function PaintedPip({placement,still=false}:{placement?:PipPlacement;still?:boolean}){
 const pip=useRef<HTMLSpanElement>(null);
 const perch=Boolean(placement?.rest);
 useLayoutEffect(()=>{
  const el=pip.current;
  if(still||!el?.animate)return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let animations:Animation[]=[];
  const play=()=>{
   animations.forEach(animation=>animation.cancel());animations=[];
   if(reduced.matches)return;
   const x=placement?.x??-36,y=placement?.y??-34;
   const path=[
    `translate(${x}%,${y}%)`,
    `translate(${x*.38}%,${y*.38-22}%) rotate(${x>0?5:-5}deg)`,
    ...(perch?['translate(4%,-8%)','scale(1.02,.94)']:[])
   ];
   const duration=placement?.duration??1550;
   animations.push(el.animate([...path,'translate(0,0)'].map((transform,i)=>({
    transform,offset:perch?[0,.44,.78,.89,1][i]:[0,.48,1][i]
   })),{duration,easing:'cubic-bezier(.24,.62,.36,1)',fill:'both'}));
   el.querySelectorAll<HTMLElement>('.ww-pip-wing').forEach((wing,i)=>{
    const beat=`rotate(${i?21:-20}deg) scaleY(.75)`;
    const tuck=pipWings[i].fold;
    const frames=perch?['none',beat,'none',beat,'none',tuck]:['none',beat,'none'];
    animations.push(wing.animate(frames.map(transform=>({transform})),{
     duration:perch?duration:280,
     delay:perch?0:i*26, iterations:perch?1:4,easing:'ease-in-out',fill:'both'
    }));
   });
  };
  play();reduced.addEventListener('change',play);
  return ()=>{reduced.removeEventListener('change',play);animations.forEach(animation=>animation.cancel());};
 },[placement,still,perch]);
 const style:CSSProperties|undefined=placement?{inset:'auto',left:placement.left+'%',top:placement.top+'%',width:placement.size==='tiny'?'clamp(13px,3%,20px)':placement.size==='story'?'clamp(21px,6%,42px)':'clamp(18px,4.5%,30px)',translate:'-50% -95%'}:undefined;
 return <span ref={pip} className="ww-painted-pip" data-perch={placement?.rest} aria-hidden="true" style={style}>
  {pipWings.map(({fold,...shape})=><span key={fold} className="ww-pip-wing" style={{...shape,transform:perch?fold:undefined}}/>)}
  <span className="ww-pip-body" style={{clipPath:'polygon(28% 10%,74% 10%,73% 48%,62% 65%,61% 73%,30% 86%,25% 65%,34% 53%,27% 38%)'}}/>
 </span>;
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
  const nextImage=new Image();nextImage.src=storyScenes[0].image;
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
 const placement=selected?storyPip[selected.id]:toolPip[stop];
 return <figure className="ww-big-scene" aria-label={sceneLabel+' illustration'}>
  <div className={'ww-scene-field ww-scene-still'+(selected?' ww-whatif-scene':'')} data-scene={stop+1} data-story={selected?.id}>
   {selected
    ?<img className="ww-scene-single" src={selected.image} alt={selected.alt}/>
    :<img className="ww-scene-single" src={art.src} alt={art.alt} {...{fetchPriority:"high"}}/>}
   <figcaption className="ww-scene-caption"><b>{sceneLabel}</b></figcaption>
   <div className="ww-scene-traveler" aria-hidden="true" style={sceneOverlay}>
    <PaintedPip key={selected?.id??label} placement={placement}/>
   </div>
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

const STRAW_GAIT='/guide/traveler-straw-walk.webp';

function WalkingTraveler({moving,back,gaitReady}: {moving: boolean; back: boolean; gaitReady?: boolean}){
 return <div className={'ww-hiker-stride'+(back?' ww-hiker-back':'')} aria-hidden="true">
  <span className="ww-hiker-pose" data-walking={moving?'true':undefined} data-gait={moving&&gaitReady?'ready':undefined}/>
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
 useEffect(()=>{
  const gait=new Image();
  gait.onload=()=>setGaitReady(true);
  gait.src=STRAW_GAIT;
  return ()=>{gait.onload=null;};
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
   <WalkingTraveler moving={moving} back={back} gaitReady={gaitReady}/>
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
  <header className="ww-heading"><div><span className="ww-kicker">QUICK START</span><h1>Plan your first trip.</h1>
   <p>Save places, plan each day, and see how the plan could change before you commit.</p>
   <a className="ww-story-jump" href="#guide-travel-story">Read the island journey <span aria-hidden="true">↓</span></a>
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
     <TrailOverview stage={stage} visited={visited} onCurrency={keyboard=>goTo(4,true,keyboard)}/>
     {showScene&&<div className={'ww-scene-layer ww-scene-'+stage.phase}><JourneyScene key={stop} stop={stop} label={stationGuide!.label} interactive={landed} story={story} setStory={setStory}/></div>}
    </div>
    <nav ref={stopNavigation} className="ww-journey-stops" aria-label="Journey stops">{stations.map((s,i)=><button key={s.tool} type="button" aria-current={landed&&stop===i?'step':undefined} onClick={()=>goTo(i,!moving)}><span className="ww-stop-name">{guides.find(g=>g.id===s.tool)?.label}</span></button>)}</nav>
   </div>
   <div className="ww-journey-copy"><div className="ww-journey-story" data-tool={landed?station.tool:"overview"} data-phase={stage.phase} aria-live="polite">
    {stage.phase==='dock'&&<div className="ww-dock-entry">
     <p className="ww-story-eyebrow">The island trail</p>
     <h2>Start at the dock</h2>
     <p className="ww-story-intro">Start at the dock or choose an island.</p>
     <button className="ww-secondary" type="button" onClick={e=>goTo(0,true,e.detail===0)}>Start the trail</button>
     <button className="ww-guide-skip" type="button" onClick={()=>openToolGuide()}>Skip to the tool guide</button>
    </div>}
    {moving&&<p className="ww-small" role="status">{stage.phase==='folding'?'Back to the map…':stage.phase==='walking'?'Walking to the next island…':'Arriving…'}</p>}
    {landed&&<>
     <div className="ww-story-content" id={station.tool==='budget'?'ww-my-trip-story':undefined}>
     {selectedStory?<div className="ww-whatif-example">
      <p className="ww-story-eyebrow">My Trip · What If</p>
      <h2>{selectedStory.title}</h2>
      <p className="ww-whatif-example-line">{selectedStory.line}</p>
      <p className="ww-story-intro">{selectedStory.example}</p>
      <div className="ww-whatif-example-links"><Link className="ww-secondary" to="/trip#trip-plans">Try What If</Link>{selectedStory.id==='rain'&&<Link to="/weather" aria-label="Check the weather">Weather</Link>}</div>
     </div>:<>
     <p className="ww-story-eyebrow">{stationGuide!.label}</p>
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
  <TravelStory id="guide-travel-story" title="From the dock to the next adventure." intro="Scroll from island to island at your own pace. Each chapter shows a little of what you can do on your trip." chapters={journeyChapters}/>
 </div></main>;
}
