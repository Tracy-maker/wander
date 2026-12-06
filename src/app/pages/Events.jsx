import React,{useEffect,useState} from 'react';
import {EVENT_STORAGE,initialEventCity,normalizeEventCity,localDate,addDays,fetchEvents,eventSearchUrl,recommendEvents,fetchEventLocation} from '../../utils/eventCities.mjs';
import {distanceKm} from '../../utils/discovery.mjs';
import {SavePlace} from '../components/TripContext';
import EventArtwork from '../components/EventArtwork';
import {eventItem} from '../../utils/tripPlan.mjs';
import {safeLink} from '../../utils/mapData.mjs';
import '../../wander.css';
const timezone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
function loadFavorite(){try{const p=JSON.parse(localStorage.getItem(EVENT_STORAGE));const name=p?.favorite?.name;return typeof name==='string'&&name.trim()&&name.length<=180?{name,queryOnly:true}:null;}catch{return null;}}
function CityEvents({city,label,from,to,remove,primary}){
 const [state,setState]=useState({loading:true,events:[],error:'',sources:[]}),[retry,setRetry]=useState(0),[price,setPrice]=useState('all'),[draw,setDraw]=useState(0);
 const events=React.useMemo(()=>{void draw;return recommendEvents(state.events,price);},[state.events,price,draw]);
 useEffect(()=>{if(!city)return;const c=new AbortController();const timer=setTimeout(()=>c.abort('timeout'),29000);setState({loading:true,events:[],error:'',sources:[]});fetchEvents(city,from,to,c.signal).then(d=>{if(!c.signal.aborted)setState({...d,loading:false,error:''});}).catch(e=>{if(!c.signal.aborted||c.signal.reason==='timeout')setState({loading:false,events:[],sources:[],error:c.signal.reason==='timeout'?'This search is taking a little longer. Try again.':e.message||'We couldn’t load events right now. Please try again.'});}).finally(()=>clearTimeout(timer));return()=>{clearTimeout(timer);c.abort();};},[city,from,to,retry]);
 if(!city)return <section className="ww-panel ww-event-column"><span className="ww-kicker">{label}</span><h2>Choose a city</h2><p>Add a destination using the city search above.</p></section>;
 return <section className="ww-panel ww-event-column" aria-label={label+' events'}><div className="ww-event-city-head"><div><span className="ww-kicker">{label}</span><h2>{city.name}</h2>{label==='NEARBY CITY'&&primary&&Number.isFinite(city.lat)&&<small>Approx. {Math.round(distanceKm(primary,city))} km from {primary.name} (straight line)</small>}</div>{remove&&<button type="button" className="ww-map-btn" onClick={remove} aria-label="Remove favorite event city">×</button>}</div><label className="ww-event-filter">Admission<select aria-label={label+' admission'} value={price} onChange={e=>setPrice(e.target.value)}><option value="all">All events</option><option value="free">Free only</option><option value="paid">Paid only</option><option value="unknown">Check admission</option></select></label><button type="button" className="ww-map-btn" disabled={state.loading||!!state.error||!state.events.length} onClick={()=>setDraw(v=>v+1)} aria-label={'Shuffle '+label.toLowerCase()+' events'}>↻ Shuffle events</button>
 {state.loading?<p role="status">Looking for things to do…</p>:state.error?<div role="alert"><p>{state.error}</p><button className="ww-map-btn" onClick={()=>setRetry(v=>v+1)}>Retry</button></div>:<><p className="ww-small">{events.length} recommended events · {from} to {to}</p>{state.partial&&<p className="ww-small">We could only find some listings today. Explore the local calendar for more.</p>}{!events.length&&<p>No matching events in our connected sources for these dates. Try a different date range or explore more online.</p>}{events.map(e=><article className="ww-event-card" key={e.id}><a className="ww-event-art-link" href={safeLink(e.url)||eventSearchUrl(city,from,to)} target="_blank" rel="noreferrer" aria-label={'Open event: '+e.title}><EventArtwork event={e}/></a><div className="ww-event-date"><b>{e.start}</b>{e.end&&e.end!==e.start&&<span> – {e.end}</span>}</div><h3>{e.title}</h3><p>{[e.venue,e.location].filter(Boolean).join(' · ')||city.name}</p><div className="ww-event-tags"><span>{e.category||'Event'}</span>{e.cost==='paid'?<span className="ww-paid" aria-label="Paid admission">🎟 Paid{e.price?' · '+e.price:''}</span>:e.cost==='free'?<span>Free</span>:<span>Check admission</span>}</div>{e.description&&<p className="ww-event-description">{e.description}</p>}<a href={safeLink(e.url)||eventSearchUrl(city,from,to)} target="_blank" rel="noreferrer">{safeLink(e.url)?'View event details ↗':'Search for event ↗'}</a>{e.source&&<small>{e.source}</small>}<SavePlace item={eventItem(e,{name:e.location||city.name})}/></article>)}</>}
 {state.sources?.includes('Headliner')&&<a className="ww-event-credit" href="https://headliner.guide/melbourne" target="_blank" rel="noreferrer"><img src="https://headliner.guide/brand/headliner-gold@2x.png" alt="Headliner" loading="lazy"/> Events provided by Headliner.guide ↗</a>}<a className="ww-event-more" href={eventSearchUrl(city,from,to)} target="_blank" rel="noreferrer">Explore more local events on Google ↗</a>{city.zone==='Asia/Tokyo'&&<a className="ww-event-more" href="https://joino.me/en/" target="_blank" rel="noreferrer">Japan events · joino ↗</a>}{city.name==='Tokyo'&&<a className="ww-event-more" href="https://www.gotokyo.org/en/calendar/index.html" target="_blank" rel="noreferrer">Official Tokyo calendar ↗</a>}{city.name==='Melbourne'&&<a className="ww-event-more" href="https://whatson.melbourne.vic.gov.au/" target="_blank" rel="noreferrer">Official Melbourne What's On ↗</a>}</section>;
}
export default function Events(){
 const [current,setCurrent]=useState(()=>normalizeEventCity(initialEventCity(timezone()))),[near,setNear]=useState(null),[favorite,setFavorite]=useState(loadFavorite),[query,setQuery]=useState(''),[status,setStatus]=useState('Finding your current city…'),[locating,setLocating]=useState(false),[locateCount,setLocateCount]=useState(0),[from,setFrom]=useState(()=>localDate(timezone())),[to,setTo]=useState(()=>addDays(localDate(timezone()),9));
 useEffect(()=>{try{localStorage.setItem(EVENT_STORAGE,JSON.stringify({favorite}));}catch{}},[favorite]);
 useEffect(()=>{
  void locateCount;
  if(!navigator.geolocation){setStatus('Location unavailable. Search any destination below.');return;}
  let active=true,last=null,controller=null;
  const watch=navigator.geolocation.watchPosition(async pos=>{
   if(!active)return;
   const point={lat:pos.coords.latitude,lng:pos.coords.longitude};
   if(last&&distanceKm(last,point)<5)return;
   last=point;controller?.abort();controller=new AbortController();const signal=controller.signal;
   setLocating(true);setStatus('Finding your city and nearby towns…');
   try{
    const d=await fetchEventLocation(point,timezone(),signal);
    if(!active||signal.aborted)return;
    const city=normalizeEventCity(d.city);
    if(!city)throw Error('City not found');
    setCurrent(city);
    setNear(normalizeEventCity(d.nearby?.[0]));
    setStatus('Current city detected: '+city.name+(d.nearby?.length?'':' · No nearby town could be confirmed.'));
   }catch{if(active&&!signal.aborted){last=null;setNear(null);setStatus('Could not identify your exact city. The suggested city may differ from your location.');}}
   finally{if(active&&!signal.aborted)setLocating(false);}
  },()=>{if(active){setLocating(false);setStatus('Location permission unavailable. The current city is only a time-zone suggestion; search any destination below.');}},{enableHighAccuracy:false,maximumAge:60000,timeout:12000});
  return()=>{active=false;controller?.abort();navigator.geolocation.clearWatch(watch);};
 },[locateCount]);
 function search(e){e.preventDefault();if(query.trim()){setFavorite({name:query.trim(),queryOnly:true});setQuery('');}}
 const validDates=from&&to&&from<=to&&to<=addDays(from,90);
 return <main className="ww-page ww-events"><div className="ww-shell"><header className="ww-heading"><div><span className="ww-kicker">YOUR TRAVEL CALENDAR</span><h1>What’s happening nearby?</h1><p>Discover your current city, a nearby town and any destination worldwide.</p></div></header><section className="ww-panel ww-search"><form onSubmit={search}><input aria-label="Search global events" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Any country, city or event type…" required maxLength={180}/><button type="submit">Search events</button><button type="button" className="ww-secondary" disabled={locating} onClick={()=>setLocateCount(v=>v+1)}>◎ Current location</button></form><p role="status">{status}</p><div className="ww-event-dates"><label>From<input aria-label="Events from" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input aria-label="Events to" type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label><button className="ww-secondary" type="button" onClick={()=>{const now=localDate(timezone());setFrom(now);setTo(addDays(now,9));}}>Next 10 days</button></div><p>Up to ten random recommendations per destination. Save events to My Trips to keep them on this device.</p></section>{validDates?<div className="ww-events-grid"><CityEvents city={current} label="CURRENT CITY" from={from} to={to}/><CityEvents city={near} label="NEARBY CITY" from={from} to={to} primary={current}/><CityEvents city={favorite} label="YOUR FAVORITE DESTINATION" from={from} to={to} remove={()=>setFavorite(null)}/></div>:<p role="alert">Choose a valid date range of up to 90 days.</p>}<p className="ww-small mt-4">Event dates and prices can change. Check the organizer’s website before heading out.</p></div></main>;
}
