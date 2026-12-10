import React,{useState} from 'react';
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
 {tool:'weather',short:'Check the sky',name:'Before you go',story:'You’re in Melbourne for the day. Check the forecast first so you know what to wear and whether to pack a jacket.',x:62,y:155},
 {tool:'food',short:'Grab a bite',name:'Find lunch nearby',story:'Open Food, pick a cuisine, then save a place you’d like to try. You can find it again later without searching twice.',x:155,y:85},
 {tool:'events',short:'See what’s on',name:'Pick an afternoon event',story:'Tap a date in Events to see what’s on that day. Open Details to check the ticket price and timing.',x:263,y:145},
 {tool:'budget',short:'Back to My Trip',name:'Keep the day in My Trip',story:'Open My Trip to see your saves. Add lunch to today’s spending and see how much of your budget is left.',x:359,y:74}
];

function JourneyMap({stop}){
 const place=stations[stop];
 return <svg className="ww-journey-map" viewBox="0 0 420 212" aria-hidden="true" focusable="false">
  <rect width="420" height="212" rx="18" fill="#edf3df"/>
  <path d="M-20 197Q96 152 190 191T444 181" fill="none" stroke="#b8d9df" strokeWidth="39"/>
  <path d="M-20 203Q96 158 190 197T444 187" fill="none" stroke="#d2e8e9" strokeWidth="3" opacity=".75"/>
  <circle cx="383" cy="35" r="16" fill="#efc37e"/>
  <g fill="#a9c59f"><circle cx="23" cy="94" r="13"/><circle cx="39" cy="103" r="10"/><circle cx="217" cy="49" r="12"/><circle cx="231" cy="55" r="10"/><circle cx="390" cy="128" r="16"/><circle cx="410" cy="143" r="12"/></g>
  <g stroke="#7a8e81" strokeWidth="2" fill="#fff4df"><path d="M112 80V52l17-15 16 15v28Z"/><path d="M264 119V79l29-12 26 12v40Z"/><path d="M329 56V29l20-12 20 12v27Z"/></g>
  <g fill="#d8a77d"><rect x="123" y="62" width="9" height="18"/><rect x="273" y="85" width="11" height="11"/><rect x="296" y="85" width="11" height="11"/><rect x="344" y="37" width="11" height="19"/></g>
  <path d="M62 155C103 151 99 92 155 85S219 150 263 145 309 77 359 74" fill="none" stroke="#628d78" strokeWidth="3" strokeDasharray="7 7"/>
  {stations.map((s,i)=><g key={s.tool}><circle cx={s.x} cy={s.y} r="11" stroke="#28665c" strokeWidth="2" fill={i===stop?'#28665c':'#fffdf2'}/><text x={s.x} y={s.y+4} textAnchor="middle" fontSize="11" fontWeight="700" fill={i===stop?'#fff':'#28665c'}>{i+1}</text></g>)}
  <g className="ww-journey-walker" style={{transform:'translate('+place.x+'px,'+(place.y-16)+'px)'}}>
   <ellipse cy="2" rx="13" ry="3" fill="#70917b" opacity=".52"/>
   <g stroke="#2d554c" strokeWidth="3" strokeLinecap="round"><path d="M-2-11-7-1m10-10L8-1" fill="none"/><path d="M-4-23-10-14m14-9 7 8" fill="none"/></g>
   <rect x="-11" y="-26" width="7" height="11" rx="3" fill="#ce8d61"/>
   <path d="M-6-25q6-4 12 0l3 16H-9Z" fill="#547f6e"/>
   <circle cy="-32" r="7" fill="#f2bf96"/><path d="M-8-34q8-9 16 0m-19 0H11" fill="#b27a4f" stroke="#b27a4f" strokeWidth="2.5" strokeLinecap="round"/>
  </g>
 </svg>;
}

export default function Help(){
 const [active,setActive]=useState('food'),[practiceSaved,setPracticeSaved]=useState(false),[stop,setStop]=useState(0),[expanded,setExpanded]=useState(false);
 const station=stations[stop],stationGuide=guides.find(g=>g.id===station.tool);
 const guide=guides.find(g=>g.id===active);
 return <main className="ww-page ww-quick-start"><div className="ww-shell">
  <header className="ww-heading"><div><span className="ww-kicker">QUICK START</span><h1>Plan your first trip.</h1>
   <p>WanderWhiz puts places to eat, things to do, events and trip planning in one place. I built it so you can find something to do, save it and keep track of what you spend without switching between apps.</p>
  </div></header>
  <section className="ww-panel ww-journey" aria-label="A day in Melbourne">
   <div>
    <JourneyMap stop={stop}/>
    <nav className="ww-journey-stops" aria-label="Journey stops">{stations.map((s,i)=><button key={s.tool} type="button" aria-current={stop===i?'step':undefined} onClick={()=>setStop(i)}><b>{i+1}</b> {s.short}</button>)}</nav>
   </div>
   <div className="ww-journey-story">
    <p className="ww-kicker">A DAY IN MELBOURNE · STOP {stop+1} OF {stations.length}</p>
    <div aria-live="polite"><h2>{station.name}</h2><p>{station.story}</p></div>
    <div className="ww-journey-links"><Link to={stationGuide.to}>{stationGuide.action}</Link><a href="#guide-tools" onClick={()=>{setActive(station.tool);setExpanded(true);}}>Show me how</a></div>
    <div className="ww-journey-pager"><button type="button" disabled={stop===0} onClick={()=>setStop(stop-1)}>Previous stop</button><button type="button" disabled={stop===stations.length-1} onClick={()=>setStop(stop+1)}>Next stop</button></div>
   </div>
  </section>
  <details className="ww-guide-details" id="guide-tools" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}>
   <summary>How to use each tool</summary>
   <h2 id="explore-guide">What do you want to do?</h2>
   <nav className="ww-guide-nav" aria-label="Guide topics">{guides.map(g=><button type="button" key={g.id} aria-pressed={active===g.id} aria-controls="guide-panel" onClick={()=>setActive(g.id)}>{g.label}</button>)}</nav>
   <section className="ww-panel ww-guide-section" id="guide-panel" aria-labelledby="guide-current">
    <figure><GuideIllustration id={guide.id} saved={practiceSaved}/><figcaption>{guide.example}</figcaption>
    {active==='food'&&<div className="ww-guide-practice">
     <button className="ww-secondary" type="button" aria-pressed={practiceSaved} onClick={()=>setPracticeSaved(old=>!old)}>{practiceSaved?'Undo example save':'Try saving this example'}</button>
     <p className="ww-small" role="status">{practiceSaved?'Saved in this example. On the real site, you’ll find saved places in My Trip.':'Practice only. This won’t change your trip.'}</p>
    </div>}</figure>
    <div><h2 id="guide-current">{guide.title}</h2><ol>{guide.steps.map(s=><li key={s}>{s}</li>)}</ol>
    {guide.tip&&<p className="ww-small">{guide.tip}</p>}<Link to={guide.to}>{guide.action}</Link></div>
   </section>
  </details>
  <p className="ww-small ww-start-bottom">No account needed. The pictures are examples, not live listings.</p>
 </div></main>;
}
