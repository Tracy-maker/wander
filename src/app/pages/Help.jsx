import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import './help.css';



const guides=[
 {id:'food',label:'Food',title:'Find somewhere to eat',to:'/maps',action:'Open Food',example:'Example: pizza near Melbourne',steps:['Search for a city, or choose Current location.','Use Cuisine and Distance to narrow the list.','Open a result for details, or tap Save to keep it.']},
 {id:'sights',label:'Things to do',title:'Pick a place to visit',to:'/attractions',action:'Open Things to do',example:'Example: save a garden for tomorrow',steps:['Search for a city to see nearby places.','Choose a distance and open a place you like.','Tap Save. Look for it later in My Trip.']},
 {id:'events',label:'Events',title:'See what’s on that day',to:'/events',action:'Open Events',example:'Example: see what’s on in Melbourne on the 14th',steps:['Find a city and choose Set travel city.','Pick a date in the calendar. The activity list follows that date.','Use Details to check the organiser’s date and price before you go.']},
 {id:'weather',label:'Weather',title:'Check what to wear',to:'/weather',action:'Open Weather',example:'Example: check whether you’ll need a rain jacket',steps:['Search for your city, or choose Current location.','Look at today or the next seven days.','Scroll to Dress and pack for suggestions.']},
 {id:'clock',label:'World clock',title:'Check the time in another city',to:'/time',action:'Open World clock',example:'Example: compare Melbourne and Tokyo',steps:['Add a city in My city clocks.','Pick a city to see its time and whether it’s day or night.','Keep your own clock favourites. They don’t change your trip city.']},
 {id:'budget',label:'My Trip',title:'Find your saves and track spending',to:'/trip',action:'Open My Trip',example:'Example: set a budget of AUD 250 and record lunch',steps:['Open My Trip to find places and events you saved.','Choose a currency and save your budget.','Add an expense with a date. Tap a date in the spending calendar to see its entries.'],tip:'Totals stay separate by currency. There is no automatic conversion. Your saves stay in this browser.'},
 {id:'pip',label:'Pip',title:'Ask for help with a plan',to:'/trip/pip/preview',action:'See a sample plan',example:'Example: ask for two days in Melbourne for AUD 250',steps:['Tap the floating Pip button and say where you want to go, for how long and what you can spend.','If a draft appears, check the dates, prices and travel times before you tap Save itinerary.','Open the saved plan from My Trip. If Pip is unavailable, you can still save places and track spending yourself.'],tip:'The sample plan shows the layout. It does not make an AI request.'}
];

function GuideIllustration({id,saved=false}){
 const t=(x,y,label,props={})=><text x={x} y={y} fill="#234944" fontSize="13" fontWeight="650" {...props}>{label}</text>;
 const pill=(x,y,w,label)=><g><rect x={x} y={y} width={w} height="28" rx="8" fill="#e1eee3"/>{t(x+9,y+18,label,{fontSize:11})}</g>;
 const blocks={
  food:<>{pill(26,39,258,'⌕  Melbourne')}{pill(26,77,91,'Cuisine')}{pill(123,77,88,'Distance')}<path fill="#e5aa6c" d="M40 124l65-8-36 54z"/><circle cx="66" cy="134" r="4" fill="#a24b37"/><circle cx="81" cy="129" r="4" fill="#a24b37"/>{t(119,142,'Pizza nearby')}{pill(218,126,65,saved?'♥ Saved':'♡ Save')}</>,
  sights:<><path d="M24 152 64 90l23 34 27-47 38 75" fill="#c6dbc5"/><path d="M29 151 61 116l16 15 26-28 40 48" fill="#91b593"/><circle cx="107" cy="68" r="11" fill="#e7bb78"/>{t(160,109,'Botanic garden')}{pill(161,126,101,'♡ Save place')}</>,
  events:<><rect x="24" y="53" width="130" height="103" rx="10" fill="#e9f1e6"/>{t(37,74,'December')}{t(38,103,'12')}{t(75,103,'13')}<rect x="101" y="84" width="32" height="29" rx="7" fill="#28665c"/>{t(110,103,'14',{fill:'#fff'})}{t(38,132,'19')}{t(75,132,'20')}{t(109,132,'21')}{t(171,77,'14 December')}{pill(170,91,112,'Weekend market')}{pill(170,125,80,'Details')}</>,
  weather:<><circle cx="69" cy="82" r="27" fill="#f1c679"/><path d="M44 110c0-14 13-21 24-17 10-18 37-12 40 6 12 0 18 7 18 16 0 8-7 15-17 15H59c-9 0-15-8-15-20Z" fill="#adc9d3"/><path d="m65 137-6 11m24-11-6 11m24-11-6 11" stroke="#588ba0" strokeWidth="4" strokeLinecap="round"/>{t(155,88,'18°C · Showers')}{pill(155,106,118,'Pack a rain jacket')}</>,
  clock:<>{[74,231].map((x,i)=><g key={x}><circle cx={x} cy="87" r="37" fill={i?'#dbe7ef':'#e4eee0'} stroke="#628b83" strokeWidth="2"/><path d={i?'M231 87v-22m0 22h16':'M74 87V61m0 26 20 8'} stroke="#28665c" strokeWidth="3" strokeLinecap="round"/></g>)}{t(37,146,'Melbourne')}{t(213,146,'Tokyo')}</>,
  budget:<>{pill(26,46,145,'Trip budget · AUD 250')}<rect x="26" y="88" width="250" height="56" rx="10" fill="#f5ead7"/>{t(39,110,'Lunch')}{t(200,110,'AUD 18')}{t(39,131,'14 Dec',{fontSize:11})}{pill(26,150,131,'View in calendar')}</>,
  pip:<>{pill(29,48,174,'Plan two days in Melbourne')}<path d="M29 96h204a10 10 0 0 1 10 10v18a10 10 0 0 1-10 10H51l-14 9v-9h-8a10 10 0 0 1-10-10v-18a10 10 0 0 1 10-10" fill="#e0ece0"/>{t(36,119,'Pip · Review your draft')}{pill(151,145,124,'Save itinerary')}</>
 };
 return <svg className="ww-guide-illustration" viewBox="0 0 310 190" aria-hidden="true" focusable="false"><rect x="4" y="4" width="302" height="182" rx="17" fill="#fbfcf6" stroke="#cadaD0"/><path d="M5 25h300" stroke="#dae7d9"/><circle cx="19" cy="15" r="3" fill="#dbad91"/><circle cx="30" cy="15" r="3" fill="#e1c283"/><circle cx="41" cy="15" r="3" fill="#9abca2"/>{blocks[id]}</svg>;
}


const stations=[
 {tool:'weather',short:'Cloudlook Isle',name:'Before you go',story:'You’re in Melbourne for the day. Check the forecast first so you know what to wear and whether to pack a jacket.'},
 {tool:'food',short:'Picnic Grove',name:'Find lunch nearby',story:'Open Food, pick a cuisine, then save a place you’d like to try. You can find it again later without searching twice.'},
 {tool:'events',short:'Lantern Bay',name:'Pick an afternoon event',story:'Tap a date in Events to see what’s on that day. Open Details to check the ticket price and timing.'},
 {tool:'budget',short:'Journal Cove',name:'Keep the day in My Trip',story:'Open My Trip to see your saves. Add lunch to today’s spending and see how much of your budget is left.'}
];

const sceneArt=[
 {position:'left top',alt:'A windy island lookout, clouds, birds and a weather station'},
 {position:'right top',alt:'A food stall and picnic under a willow in a sunny garden'},
 {position:'left bottom',alt:'Lanterns and a music stage at an evening market'},
 {position:'right bottom',alt:'A quiet cove and a travel journal beside a cottage'}
];
function JourneyScene({stop,label,name}){
 const art=sceneArt[stop];
 return <figure className="ww-big-scene" aria-label={label+' island'}>
  <div className="ww-scene-field ww-scene-still" key={stop} data-scene={stop+1} style={{'--scene-position':art.position}}>
   <img className="ww-scene-atlas" src="/guide/island-scenes.png" alt={art.alt} fetchPriority="high"/>
   <div className="ww-scene-caption"><b>{label}</b><small>{name}</small></div>
   <span className="ww-scene-traveler" aria-hidden="true"><img className="ww-scene-traveler-art" src="/guide/traveler.png" alt="" draggable={false}/></span>
  </div>
 </figure>;
}


const WALK_MS=3200, REVEAL_MS=780, FOLD_MS=660;
const points=[{x:9,y:68},{x:26,y:50},{x:47,y:44},{x:67,y:53},{x:86,y:43}];
function TrailOverview({stage}){
 const from=points[stage.at+1],to=stage.to===null?from:points[stage.to+1];
 return <div className="ww-trail-overview" aria-label="Route map">
  <svg viewBox="0 0 600 400" className="ww-trail-chart" aria-hidden="true">
   <defs>
    <linearGradient id="ww-trail-water" x2="0" y2="1"><stop stopColor="#e1eee0"/><stop offset=".54" stopColor="#8cc7c2"/><stop offset="1" stopColor="#4b989c"/></linearGradient>
    <linearGradient id="ww-trail-green" x2=".25" y2="1"><stop stopColor="#e5eab8"/><stop offset="1" stopColor="#84b387"/></linearGradient>
    <linearGradient id="ww-trail-gold" x2=".25" y2="1"><stop stopColor="#f9e7b1"/><stop offset="1" stopColor="#c9ae74"/></linearGradient>
    <linearGradient id="ww-trail-purple" x2=".25" y2="1"><stop stopColor="#e6dfc6"/><stop offset="1" stopColor="#97a998"/></linearGradient>
    <pattern id="ww-trail-texture" width="18" height="17" patternUnits="userSpaceOnUse"><circle cx="2" cy="3" r=".65" fill="#fff" opacity=".26"/><circle cx="12" cy="11" r=".8" fill="#274e54" opacity=".13"/></pattern>
    <path id="ww-isle-weather" d="M59 164C56 138 83 125 106 117C129 108 147 81 175 91C199 99 207 121 220 144C236 171 215 189 224 216C238 244 219 267 191 275C163 291 143 286 127 302C110 316 88 300 79 284C64 275 50 257 51 235C41 219 40 194 56 183Z"/>
    <path id="ww-isle-food" d="M193 146C181 120 201 103 223 98C244 90 251 72 279 78C300 66 327 69 340 89C363 99 376 115 374 141C388 162 382 180 366 197C359 224 329 237 306 230C283 247 261 235 244 225C224 228 207 218 205 198C190 182 187 164 193 146Z"/>
    <path id="ww-isle-events" d="M321 249C309 227 320 211 337 197C341 169 365 155 390 160C414 149 437 156 456 175C472 177 491 191 490 214C511 235 496 257 482 270C486 291 465 312 443 313C429 336 394 336 374 320C349 323 333 305 334 285C320 279 312 263 321 249Z"/>
    <path id="ww-isle-journal" d="M434 145C423 116 444 101 466 92C477 68 510 59 532 76C555 68 580 83 584 107C604 122 612 145 600 165C614 186 600 208 584 220C576 245 549 250 527 239C507 250 480 243 471 224C449 222 434 204 437 183C424 171 424 153 434 145Z"/>
    <g id="ww-map-pine"><path d="M0 0v17" stroke="#765f47" strokeWidth="2.4"/><path d="M0-19-8-4h5l-9 12H12L3-4h5Z" fill="currentColor"/></g>
    <g id="ww-map-round-tree"><path d="M0 0v17m0-9 6-6" stroke="#806349" strokeWidth="2"/><path d="M-12 5c-7-7-1-19 6-19 4-8 17-6 18 3 9 5 5 16-3 18Z" fill="currentColor"/></g>
   </defs>
   <rect width="600" height="400" fill="url(#ww-trail-water)"/>
   <g fill="#f6f6e5" opacity=".76"><path d="M-20 54q45-24 96-4 48-14 86 3-36 13-89 9-42 11-93 1Z"/><path d="M341 38q32-18 63-5 38-11 63 7-59 14-126 3Z"/><path d="M500 48q37-25 81-8 23-9 42 1v15q-53 8-123-2Z"/></g>
   <g fill="#5e9e9c" opacity=".28"><path d="M3 127q29-34 64-12l20 15q-56-1-87 11Z"/><path d="M523 284q19-19 40-9 16-12 32 3l15 13q-37-10-87 0Z"/></g>
   <g fill="none" stroke="#e8f5e7" strokeWidth="2" strokeLinecap="round" opacity=".64"><path d="M7 103q29-11 68-2m147-39q41-15 105-5m59 69q18-9 39-5m33 235q45-20 119 0M75 344q37-16 97 1m57-47q30-13 66-5m-75 50q26-9 54-4M526 313q26-11 61-4M30 377q30-10 55-4m273 2q24-10 50-8"/><path d="M262 265l9-2m-25 8 8-2m262-51 9-2m2 8 8-2m-495-59 9-3m-18 10 6-2" opacity=".75"/></g>
   <g fill="none" strokeLinejoin="round" strokeLinecap="round">
    <use href="#ww-isle-weather" stroke="#d0e8cf" strokeWidth="16" opacity=".64"/><use href="#ww-isle-food" stroke="#d0e8cf" strokeWidth="16" opacity=".64"/><use href="#ww-isle-events" stroke="#d0e8cf" strokeWidth="16" opacity=".64"/><use href="#ww-isle-journal" stroke="#d0e8cf" strokeWidth="16" opacity=".64"/>
   </g>
   <g stroke="#f4e6b8" strokeWidth="4.5" strokeLinejoin="round">
    <use href="#ww-isle-weather" fill="url(#ww-trail-green)"/><use href="#ww-isle-food" fill="url(#ww-trail-green)"/><use href="#ww-isle-events" fill="url(#ww-trail-gold)"/><use href="#ww-isle-journal" fill="url(#ww-trail-purple)"/>
   </g>
   <g fill="url(#ww-trail-texture)"><use href="#ww-isle-weather"/><use href="#ww-isle-food"/><use href="#ww-isle-events"/><use href="#ww-isle-journal"/></g>
   <g fill="none" strokeLinecap="round">
    <path d="M54 272 156 200 282 176 402 212 516 172" stroke="#fff1c7" strokeWidth="8" strokeLinejoin="round"/>
    <path d="M54 272 156 200 282 176 402 212 516 172" stroke="#836f51" strokeWidth="2.5" strokeDasharray="1 7"/>
   </g>
   <g transform="translate(121 134)">
    <path d="M-43 36-20 10-6 32 11 5l24 31" fill="#709682" opacity=".64"/>
    <path d="M8 26V3h23v23m-27-23 16-12 15 12" fill="#f5ebd5" stroke="#375f61" strokeWidth="2"/>
    <path d="M20-10v-16m-8 4h16m-11-4 6 4-6 4" fill="none" stroke="#375f61" strokeWidth="2" strokeLinecap="round"/>
    <rect x="16" y="10" width="8" height="9" rx="1" fill="#82aaa3"/>
    <use href="#ww-map-pine" x="-33" y="31" color="#437768"/><use href="#ww-map-pine" x="42" y="30" color="#437768"/><use href="#ww-map-pine" x="64" y="37" color="#6d966c"/>
    <path d="M-38-10q4-5 9-1 4-5 9-3m20-17q4-6 8-3 4-6 10-5" fill="none" stroke="#426b70" strokeWidth="1.8" strokeLinecap="round"/>
   </g>
   <g transform="translate(281 119)">
    <use href="#ww-map-round-tree" x="-47" y="11" color="#668f62"/><use href="#ww-map-round-tree" x="-32" y="1" color="#7da365"/><use href="#ww-map-round-tree" x="45" y="-9" color="#739860"/>
    <path d="M-5 0h35v25H-5Z" fill="#f7e3ba" stroke="#826448" strokeWidth="1.5"/><path d="M-10 4-3-9h31L36 4Z" fill="#c87665"/><path d="M1-8 0 4m11-12 1 12m10-12 5 12" stroke="#f9e8bc" strokeWidth="4"/><path d="M-7 23h41" stroke="#936c52" strokeWidth="3"/>
    <g fill="#fff0be"><circle cx="-40" cy="34" r="2.5"/><circle cx="-30" cy="39" r="2"/><circle cx="49" cy="28" r="2.5"/><circle cx="44" cy="33" r="2"/></g>
    <path d="M23 74q7-6 16-2 4 6-5 9-9 3-15-2Z" fill="#edf0d3"/><path d="m24 75-2-7m4 6 1-8" stroke="#edf0d3" strokeWidth="2.8" strokeLinecap="round"/>
   </g>
   <g transform="translate(413 260)">
    <use href="#ww-map-round-tree" x="-63" y="9" color="#9b9562"/><use href="#ww-map-round-tree" x="54" y="-5" color="#929565"/>
    <path d="M-37 8h73v19h-73Z" fill="#ac775b"/><path d="M-43 8q43-44 85 0Z" fill="#a56060"/><path d="M-26 13h50v11h-50Z" fill="#f2d9a7"/><path d="M-43-13q43 19 86 0" fill="none" stroke="#724e46" strokeWidth="1.6"/>
    <g fill="#fbe19a" stroke="#be7958" strokeWidth="1.6"><circle cx="-27" cy="-7" r="5"/><circle cx="-9" cy="-3" r="5"/><circle cx="10" cy="-3" r="5"/><circle cx="28" cy="-7" r="5"/></g>
    <path d="M-15 38q15-6 31 0m-24 6q11-4 24 0" fill="none" stroke="#987959" strokeWidth="1.5" strokeLinecap="round"/>
   </g>
   <g transform="translate(528 116)">
    <use href="#ww-map-round-tree" x="-36" y="-3" color="#7b8a8f"/><use href="#ww-map-round-tree" x="45" y="5" color="#998bab"/><use href="#ww-map-pine" x="32" y="-13" color="#668a7f"/>
    <path d="M-19 4h36v27h-36Z" fill="#f4e5ca" stroke="#746475" strokeWidth="1.5"/><path d="M-25 6-1-13 23 6Z" fill="#86728a"/><path d="M-5 31V19h8v12" fill="#9b785e"/><path d="M-15 11h7v7h-7m28-7h-7v7h7" fill="#9ab6ad"/>
    <path d="M22 76q14-7 26 1-7 7-16 7-5-1-10-8Z" fill="#f2d8aa" stroke="#8e7360" strokeWidth="1.5"/><path d="M33 76V62l10 13Z" fill="#faf0d2"/>
   </g>
   <g transform="translate(48 282) rotate(-23)"><rect x="-17" y="-7" width="43" height="18" rx="2" fill="#c7a377" stroke="#816744" strokeWidth="2"/><path d="M-10-6v16m8-16v16m8-16v16m8-16v16" stroke="#8d734e" opacity=".7"/></g>
   {points.slice(1).map((p,i)=><g key={i}><circle cx={p.x*6} cy={p.y*4} r="12" fill={i===stage.at?'#28665c':'#fff7de'} stroke="#527e74" strokeWidth="1.5"/><text x={p.x*6} y={p.y*4+4} textAnchor="middle" fontSize="12" fontWeight="700" fill={i===stage.at?'white':'#28665c'}>{i+1}</text></g>)}
  </svg>
  <img key={stage.phase+':'+stage.to} className={'ww-map-hiker'+(stage.phase==='walking'?' ww-map-hiker-walk':'')} src="/guide/traveler.png" alt="" draggable={false} style={{'--from-x':from.x+'%','--from-y':from.y+'%','--to-x':to.x+'%','--to-y':to.y+'%'}}/>
 </div>;
}

export default function Help(){
 const [active,setActive]=useState(null),[practiceSaved,setPracticeSaved]=useState(false),[expanded,setExpanded]=useState(false);
 const [visited,setVisited]=useState([]);
 const [stage,setStage]=useState({at:-1,to:null,phase:'dock'});
 const stop=stage.at;
 const moving=stage.phase!=='landed'&&stage.phase!=='dock';
 const station=stations[stop],stationGuide=station&&guides.find(g=>g.id===station.tool);
 const showScene=stop>=0&&['revealing','landed','folding'].includes(stage.phase);
 const landed=stage.phase==='landed';
 const visibleGuides=guides.filter(g=>visited.some(i=>stations[i].tool===g.id)||(visited.includes(3)&&['sights','clock','pip'].includes(g.id)));
 const guide=visibleGuides.find(g=>g.id===active)||stationGuide;
 function goTo(index){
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
   <div>
    <div className="ww-trail-stage" style={{'--walk-ms':WALK_MS+'ms','--fold-ms':FOLD_MS+'ms','--reveal-ms':REVEAL_MS+'ms','--focus-x':points[stop+1].x+'%','--focus-y':points[stop+1].y+'%'}}>
     <TrailOverview stage={stage}/>
     {showScene&&<div className={'ww-scene-layer ww-scene-'+stage.phase}><JourneyScene stop={stop} label={stationGuide.label} name={station.short}/></div>}
    </div>
    <nav className="ww-journey-stops" aria-label="Journey stops">{stations.map((s,i)=><button key={s.tool} type="button" aria-current={landed&&stop===i?'step':undefined} disabled={moving||(landed&&stop===i)} onClick={()=>goTo(i)}><b>{i+1}</b> {visited.includes(i)?guides.find(g=>g.id===s.tool).label:'Island '+(i+1)}</button>)}</nav>
   </div>
   <div className="ww-journey-story" aria-live="polite">
    {stage.phase==='dock'&&<><h2>Start at the dock</h2><p>Pick an island or start with the first. The picture and guide open when you arrive.</p><button className="ww-secondary" type="button" onClick={()=>goTo(0)}>Start the trail</button></>}
    {moving&&<p className="ww-small" role="status">{stage.phase==='folding'?'Back to the map…':stage.phase==='walking'?'Walking to the next island…':'Arriving…'}</p>}
    {landed&&<>
     <p className="ww-kicker">ISLAND TRAIL · STOP {stop+1} OF {stations.length} · {stationGuide.label}</p>
     <h2>{station.name}</h2><p>{station.story}</p>
     <ol className="ww-landing-steps">{stationGuide.steps.map(step=><li key={step}>{step}</li>)}</ol>
     <div className="ww-journey-links"><Link to={stationGuide.to}>{stationGuide.action}</Link><a href="#guide-tools" onClick={()=>{setActive(station.tool);setExpanded(true);}}>Show me how</a></div>
     <div className="ww-journey-pager"><button type="button" disabled={stop===0} onClick={()=>goTo(stop-1)}>Previous stop</button><button type="button" disabled={stop===stations.length-1} onClick={()=>goTo(stop+1)}>Next stop</button></div>
    </>}
   </div>
  </section>
  {landed&&<details className="ww-guide-details" id="guide-tools" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}>
   <summary>How to use each tool</summary>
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
  <p className="ww-small ww-start-bottom">No account needed. The pictures are examples, not live listings.</p>
 </div></main>;
}
