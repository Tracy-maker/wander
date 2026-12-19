import React,{useEffect,useRef,useState} from 'react';
import {searchNearbyAgendaEvents} from '../../utils/agendaNearbyEvents';
import type {NearbyEventSearch} from '../../utils/agendaNearbyEvents';
import type {EventCity} from '../../utils/eventCities.mjs';

export default function NearbyAgendaEvents({city,day}:{city:EventCity;day:string}){
 const [result,setResult]=useState<NearbyEventSearch|null>(null),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
 const request=useRef<AbortController|null>(null);
 useEffect(()=>()=>{request.current?.abort();request.current=null;},[city,day]);
 async function check(){
  if(request.current||result)return;
  const controller=new AbortController();
  request.current=controller;setBusy(true);setFailed(false);
  const timeout=AbortSignal.timeout(16_000);
  try{
   const next=await searchNearbyAgendaEvents(city,day,AbortSignal.any([controller.signal,timeout]));
   if(request.current===controller)setResult(next);
  }catch{
   if(request.current===controller)setFailed(true);
  }finally{
   if(request.current===controller){request.current=null;setBusy(false);}
  }
 }
 return <section className="ww-nearby-events" aria-label="Events in nearby areas">
  <h4>Events in nearby areas</h4>
  <p className="ww-small">Separate from the local calendar. Search up to two nearby towns for this date.</p>
  {!result&&<button type="button" className="ww-secondary" disabled={busy} onClick={check}>{busy?'Checking nearby listings…':'Check nearby events'}</button>}
  {busy&&<p role="status" className="ww-small">Looking for dated events with a venue and listing source.</p>}
  {failed&&<p role="status" className="ww-small">Couldn’t finish checking nearby listings. Try again.</p>}
  {result&&<>
   {result.rows.length>0?<ul>{result.rows.map(({event,city:hub,km,url})=><li key={url}>
    <a href={url} target="_blank" rel="noreferrer">{event.title} <span aria-hidden="true">↗</span></a>
    <span>{[event.venue,event.address].filter(Boolean).filter((part,index,all)=>all.indexOf(part)===index).join(' · ')}</span>
    <span className="ww-small">{day} · {Math.round(km)} km straight-line distance · {event.source} · Found in search near {hub.name.split(/[,，]/u)[0]}</span>
   </li>)}</ul>:
   <p role="status" className="ww-small">{result.noCandidates?'No nearby towns could be matched within the search area.':result.unavailable?'Nearby listing sources weren’t available to verify.':'No verified nearby listings were found in this check. Other events may exist.'}</p>}
   {result.checked.length>0&&<p className="ww-small">Checked areas: {result.checked.join(', ')}.{result.limited?' Some coverage is limited.':''} {result.rows.length>0?'Confirm details with the organiser.':''}</p>}
  </>}
 </section>;
}
