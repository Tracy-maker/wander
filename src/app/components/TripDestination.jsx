import React,{useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {searchEventCities} from '../../utils/eventCities.mjs';
import {locationInputError} from '../../utils/locationValidation.mjs';
import {DESTINATION_TOOLS,readTripDestination,writeTripDestination} from '../../utils/tripDestination.mjs';

export default function TripDestination(){
 const [city,setCity]=useState(()=>readTripDestination(window.sessionStorage));
 const [query,setQuery]=useState(''),[results,setResults]=useState([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const request=useRef(null);
 useEffect(()=>()=>{request.current?.abort();},[]);
 function select(next){
  setCity(next);writeTripDestination(window.sessionStorage,next);
  setResults([]);setQuery('');setMessage('');
 }
 async function search(event){
  event.preventDefault();request.current?.abort();request.current=null;setResults([]);setBusy(false);
  const invalid=locationInputError(query);if(invalid){setMessage(invalid);return;}
  const controller=new AbortController();request.current=controller;setBusy(true);setMessage('');
  const timer=setTimeout(()=>controller.abort('timeout'),12000);
  try{
   const matches=await searchEventCities(query,controller.signal);
   if(request.current!==controller||controller.signal.aborted)return;
   setResults(matches);if(!matches.length)setMessage('No matching city. Try a different name.');
  }catch{
   if(request.current===controller&&(!controller.signal.aborted||controller.signal.reason==='timeout'))setMessage('City search is unavailable. Please try again.');
  }finally{clearTimeout(timer);if(request.current===controller&&!controller.signal.aborted)setBusy(false);else if(request.current===controller&&controller.signal.reason==='timeout'){setMessage('City search took too long. Please try again.');setBusy(false);}}
 }
 return <section className="ww-panel ww-trip-panel ww-search" aria-labelledby="trip-destination-heading">
  <h2 id="trip-destination-heading">Explore a trip city</h2>
  <p className="ww-small">Optional. Choose a city, then open just the tool you want. Your other pages keep their own city.</p>
  <form onSubmit={search} noValidate>
   <input aria-label="Trip destination city" value={query} onChange={e=>{setQuery(e.target.value);setMessage('');}} placeholder="Search for a city" maxLength={100}/>
   <button type="submit" disabled={busy}>{busy?'Searching…':'Find destination'}</button>
  </form>
  {message&&<p role="status">{message}</p>}
  {results.length>0&&<div className="ww-results">{results.map(result=><button type="button" key={result.name+'|'+result.zone+'|'+result.lat+'|'+result.lng} onClick={()=>select(result)}>{result.name}</button>)}</div>}
  {city&&<div>
   <p><strong>{city.name}</strong> <button type="button" className="ww-secondary" onClick={()=>select(null)}>Clear destination</button></p>
   <nav className="ww-chips" aria-label="Use this city in one tool">{DESTINATION_TOOLS.map(tool=><Link className="ww-secondary ww-primary-link" key={tool.to} to={tool.to} state={{source:'my-trip',tripDestination:city}}>{tool.label} in {city.name}</Link>)}</nav>
  </div>}
 </section>;
}
