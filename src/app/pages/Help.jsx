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
 {tool:'weather',short:'Cloudlook Isle',name:'Before you go',story:'You’re in Melbourne for the day. Check the forecast first so you know what to wear and whether to pack a jacket.',x:79,y:132},
 {tool:'food',short:'Picnic Grove',name:'Find lunch nearby',story:'Open Food, pick a cuisine, then save a place you’d like to try. You can find it again later without searching twice.',x:188,y:93},
 {tool:'events',short:'Lantern Bay',name:'Pick an afternoon event',story:'Tap a date in Events to see what’s on that day. Open Details to check the ticket price and timing.',x:298,y:158},
 {tool:'budget',short:'Journal Cove',name:'Keep the day in My Trip',story:'Open My Trip to see your saves. Add lunch to today’s spending and see how much of your budget is left.',x:414,y:108}
];

function MapTree({x,y,kind='gum'}){
 return <g transform={'translate('+x+' '+y+')'}>
  <path d="M0 2v-27m0 13 8-9m-8 14-6-8" fill="none" stroke="#806951" strokeWidth="3" strokeLinecap="round"/>
  {kind==='willow'?<><path d="M-21-10q-3-16 8-23 14-9 27 1 9 6 8 23-4-4-6-12l-4 17-5-15-5 15-6-16-5 15-4-15Z" fill="#b9ce8f"/><path d="M-11-29q-6 6-6 16M-1-31q-4 9-4 17m12-16q4 8 4 17" stroke="#8dab75" strokeWidth="1.2" fill="none"/></>:kind==='pine'?<path d="M0-46l-13 18h5l-9 14h34L9-28h4Z" fill="#64917b"/>:<><ellipse cx="-9" cy="-26" rx="11" ry="7" fill="#9ab18b"/><ellipse cx="1" cy="-34" rx="11" ry="8" fill="#aac09a"/><ellipse cx="11" cy="-25" rx="11" ry="8" fill="#90aa89"/></>}
 </g>;
}
function MapFlowers({x,y}){
 return <g transform={'translate('+x+' '+y+')'}>{[0,11,21].map((n,i)=><g key={n} transform={'translate('+n+' '+(i%2?3:0)+')'}><path d="M0 6V0m0 5 3-2" stroke="#7c9b69" strokeWidth="1.2"/><circle r="2.7" fill={i===1?'#e6ac6e':'#d68f8c'}/><circle r=".75" fill="#fff3b6"/></g>)}</g>;
}
function JourneyMap({stop}){
 const place=stations[stop];
 const islands=[
  {x:74,y:133,d:"M19 123C8 103 22 83 43 85c10-16 35-23 53-17 33-6 54 10 48 28 20 13 13 34-7 47-16 14-43 24-70 18-21 4-47-13-48-38Z",fill:"url(#ww-cloud-land)"},
  {x:188,y:95,d:"M137 82c-6-21 10-34 29-31 9-18 38-23 58-10 26-6 46 10 45 31 11 18-5 42-30 45-16 17-40 18-61 8-21 4-41-11-41-43Z",fill:"url(#ww-picnic-land)"},
  {x:299,y:159,d:"M241 148c-9-25 12-36 30-39 16-17 42-18 55-3 24-2 47 12 44 33 15 21-14 43-40 42-12 14-47 22-66 10-17-7-28-20-23-43Z",fill:"url(#ww-lantern-land)"},
  {x:416,y:109,d:"M356 101c-10-21 12-37 27-38 16-16 41-20 58-8 25-5 54 12 49 38 11 16-5 41-30 42-24 16-51 18-69 6-22-2-38-18-35-40Z",fill:"url(#ww-cove-land)"}
 ];
 return <svg className="ww-journey-map" viewBox="0 0 508 226" aria-hidden="true" focusable="false">
  <defs>
   <linearGradient id="ww-sea" x2="1" y2="1"><stop stopColor="#d6ebed"/><stop offset="1" stopColor="#bad9dc"/></linearGradient>
   <linearGradient id="ww-cloud-land" x2="0" y2="1"><stop stopColor="#d8e8ad"/><stop offset="1" stopColor="#b7d19c"/></linearGradient>
   <linearGradient id="ww-picnic-land" x2="0" y2="1"><stop stopColor="#e5eab3"/><stop offset="1" stopColor="#b9d49c"/></linearGradient>
   <linearGradient id="ww-lantern-land" x2="0" y2="1"><stop stopColor="#f8dfb3"/><stop offset="1" stopColor="#ddbb8e"/></linearGradient>
   <linearGradient id="ww-cove-land" x2="0" y2="1"><stop stopColor="#dfedc4"/><stop offset="1" stopColor="#b0d0a9"/></linearGradient>
   <pattern id="ww-map-grain" width="15" height="13" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r=".6" fill="#497b72" opacity=".17"/><circle cx="11" cy="9" r=".5" fill="#fff" opacity=".5"/></pattern>
  </defs>
  <rect width="508" height="226" rx="18" fill="url(#ww-sea)"/>
  <path d="M1 42q23-11 52 0m393 128q27-12 58 0M21 194q19-7 40 0m111-45q20-7 41 0m94-107q17-6 33 0m19 158q22-8 44 0" fill="none" stroke="#f4fbef" strokeWidth="2" strokeLinecap="round"/>
  <circle cx="417" cy="31" r="14" fill="#f7d899"/><path d="M54 39c6-9 18-9 25 0m-9-13c6-9 18-9 25 0m370 15c5-7 13-7 18 0" fill="none" stroke="#618c89" strokeWidth="1.5" strokeLinecap="round"/>
  {islands.map((isle,i)=><g key={i} data-island={i+1}>
   <path d={isle.d} transform="translate(0 7)" fill="#6ca89e" opacity=".47"/>
   <path d={isle.d} fill={isle.fill} stroke={stop===i?'#fcfff0':'#dcecd0'} strokeWidth={stop===i?4:2}/>
   <path d={isle.d} fill="url(#ww-map-grain)"/>
  </g>)}
  <path d="M77 132 115 118 147 103 188 93 220 105 259 138 298 158 339 148 376 126 414 108" fill="none" stroke="#f7ebc3" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/>
  <path d="M77 132 115 118 147 103 188 93 220 105 259 138 298 158 339 148 376 126 414 108" fill="none" stroke="#a38567" strokeWidth="1.6" strokeDasharray="2 5" strokeLinecap="round"/>
  <g fill="#b09c74" opacity=".85"><ellipse cx="45" cy="140" rx="6" ry="3"/><ellipse cx="53" cy="144" rx="4" ry="2"/><ellipse cx="210" cy="117" rx="6" ry="3"/><ellipse cx="349" cy="157" rx="4" ry="2"/><ellipse cx="450" cy="129" rx="7" ry="3"/></g>
  <MapTree x={40} y={121}/><MapTree x={110} y={104} kind="pine"/><MapTree x={160} y={87} kind="willow"/><MapTree x={236} y={80}/><MapTree x={270} y={151}/><MapTree x={337} y={151} kind="pine"/><MapTree x={387} y={109} kind="willow"/><MapTree x={471} y={104}/>
  <MapFlowers x={55} y={151}/><MapFlowers x={176} y={111}/><MapFlowers x={282} y={180}/><MapFlowers x={423} y={133}/>
  <path d="M35 89q0-7 9-8 3-8 12-5 8-2 14 5 8 0 8 7Z" fill="#fffdf2"/>
  <g transform="translate(214 76)"><path d="m-19 6 9-12L5 1-4 13Z" fill="#f8ead4" stroke="#d49b80"/><path d="m-16 3 16 7m-12-12 15 6m-19 3 9-12m-1 16 9-13" stroke="#d18c7b" strokeWidth=".7"/><ellipse cx="14" cy="2" rx="7" ry="4.5" fill="#bba28b"/><circle cx="20" cy="-2" r="4" fill="#bba28b"/><ellipse cx="18" cy="-7" rx="1.7" ry="5" fill="#bba28b"/><ellipse cx="22" cy="-7" rx="1.7" ry="5" fill="#bba28b"/><circle cx="22" cy="-2" r=".7" fill="#554c42"/><circle cx="7" cy="3" r="2.5" fill="#fff4e4"/></g>
  <g transform="translate(312 129)"><path d="M-18 4h35v16h-35Z" fill="#ffffeb" stroke="#98755f"/><path d="m-22 5 8-12h25l9 12Z" fill="#ce8070"/><path d="m-14-7-3 12m12-12-1 12M4-7l2 12m4-12 6 12" stroke="#f7dac0" strokeWidth="2.8"/><path d="M-26-15q23 12 49-1" fill="none" stroke="#a47d59"/><path d="m-20-13 3 8 5-6m8 1 5 7 4-7m7-1 6 5 2-8" fill="#d09a54"/></g>
  <g transform="translate(447 102)"><path d="m-12-7 12 3 12-3v17L0 13l-12-3Z" fill="#fff8df" stroke="#8d9d72" strokeWidth="1.2"/><path d="M0-3v15m-8-12 5 1m6 0 5-1" stroke="#a39072" strokeWidth="1.1"/><path d="M-30 8q12 4 17-7-1 11-14 14Z" fill="#d7a37d"/><ellipse cx="-20" cy="5" rx="7" ry="6" fill="#c68e67"/><circle cx="-15" cy="-1" r="4" fill="#c68e67"/><path d="m-17-4 1-6 3 6m-1 0 3-5 1 6" fill="#c68e67"/><circle cx="-13.5" cy="-.8" r=".7" fill="#554c42"/></g>
  {stations.map((s,i)=><g key={s.tool}><circle cx={s.x} cy={s.y} r="10" stroke="#28665c" strokeWidth="1.6" fill={i===stop?'#28665c':'#fff9da'}/><text x={s.x} y={s.y+3.6} textAnchor="middle" fontSize="10" fontWeight="700" fill={i===stop?'#fff':'#28665c'}>{i+1}</text></g>)}
  <g className="ww-journey-walker" style={{transform:'translate('+place.x+'px,'+(place.y-11)+'px)'}}>
   <ellipse cy="1" rx="12" ry="3" fill="#476f62" opacity=".35"/>
   <g key={stop} className="ww-walk-steps" stroke="#39564a" strokeWidth="3" strokeLinecap="round"><path d="M-2-12-6-1m9-11L8-1" fill="none"/></g>
   <path d="M-7-23-12-15m17-9 9 7" stroke="#cb997a" strokeWidth="3" strokeLinecap="round" fill="none"/>
   <rect x="-13" y="-28" width="8" height="14" rx="3" fill="#cc846e"/>
   <path d="M-6-27q6-4 12 0l3 15H-9Z" fill="#647c58"/>
   <circle cy="-34" r="7" fill="#edbc91"/><path d="M-8-36q8-9 16 0m-19 0H11" fill="#bf8c48" stroke="#bf8c48" strokeWidth="2.5" strokeLinecap="round"/>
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
  <section className="ww-panel ww-journey" aria-label="The island trail">
   <div>
    <JourneyMap stop={stop}/>
    <nav className="ww-journey-stops" aria-label="Journey stops">{stations.map((s,i)=><button key={s.tool} type="button" aria-current={stop===i?'step':undefined} onClick={()=>setStop(i)}><b>{i+1}</b> {s.short}</button>)}</nav>
   </div>
   <div className="ww-journey-story">
    <p className="ww-kicker">ISLAND TRAIL · STOP {stop+1} OF {stations.length}</p>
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
