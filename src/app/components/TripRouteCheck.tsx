import {useEffect,useRef,useState} from 'react';
import {FiNavigation} from 'react-icons/fi';
import {fetchWalkingRoute,walkingReferenceTime} from '../../utils/walkingNetworkEvidence';
import {decodeRoutePolyline} from '../../utils/routePolyline';
import type {LatLngTuple} from 'leaflet';
import './trip-route-check.css';
import {nextTransitDeparture} from '../../utils/transitDayTiming';
import {mapsDirections,type RouteMode} from '../../utils/routeDirections';
import ExternalTripDirections from './ExternalTripDirections';
import {ActionButton} from '../design/ActionButton';

export type RoutePath={mode:string;points:LatLngTuple[]};
export type RouteLayer={leg:string;paths:RoutePath[]};
import {compareStopOrder,orderCandidate,routeLegKey,type OrderStop} from '../../utils/routeOrder';
type Stop=OrderStop;
type Mode=RouteMode;
type Coverage={version:1;regions:{bounds:[number,number,number,number]|null;modes:Mode[];officialUrl?:string|null;attributionUrl?:string|null;coldStart?:boolean}[]};

type Leg={distance?:number;mode:string;from:{name:string};to:{name:string};route:{shortName?:string;longName?:string}|null;legGeometry?:{points?:string};start:{scheduledTime:string};end:{scheduledTime:string};geometrySource?:string};
type Estimate={totalSeconds:number;arriveAt?:string;legs:Leg[]};
type Warning='unverified'|'partial';
type Pair={from:Stop;to:Stop};
type RouteFailure='not_covered'|'no_verified_route'|'unavailable'|'timed_out'|'connection_unverified';
type RouteRecord={ok:true;route:Estimate;paths:RoutePath[];incomplete:boolean;requestedTime:string}|{ok:false;reason:RouteFailure};
const failureText:Record<RouteFailure,string>={
 not_covered:'This leg is outside the connected routing coverage.',
 no_verified_route:'The routing service could not confirm a path. Check whether both map pins are at reachable entrances.',
 unavailable:'The routing service did not return a usable answer for this leg.',
 timed_out:'The check ran out of time before this leg was verified.',
 connection_unverified:'The previous leg did not confirm a usable same-day connection. This leg was not checked.',
};
function routeFailureText(reason:RouteFailure,mode:Mode){
 if(reason==='no_verified_route'&&mode==='transit')return 'No public transport route could be verified for these stops at this time. Try another departure time.';
 return failureText[reason];
}
type DaySummary={signature:string;checked:number;expected:number;travelSeconds:number;distanceMetres:number|null;drawn:number};
const maxDayLegs=10;
const officialJapan='https://www.kotsu.metro.tokyo.jp/eng/';
const officialVictoria='https://transport.vic.gov.au/journey';

function safeSource(url?:string|null){
 try{const u=new URL(url??'');return u.protocol==='https:'&&!u.username&&!u.password?u:null;}catch{return null;}
}
function RouteSource({source}:{source: URL}){
 return <p className="ww-small">Timetable and route data is available free of charge from <a href={source.href} target="_blank" rel="noopener noreferrer">{source.hostname}</a>.</p>;
}
function cityCheck(city:string){
 if(/\bHelsinki\b/i.test(city))return {label:'HSL journey planner',href:'https://www.hsl.fi/en/hsl/journey-planner'};
 if(/\bAuckland\b/i.test(city))return {label:'Auckland Transport journey planner',href:'https://at.govt.nz/journeyplanner'};
 if(/\bSingapore\b|新加坡/i.test(city))return {label:'Singapore LTA journey planner',href:'https://www.lta.gov.sg/content/ltagov/en/getting_around/public_transport/plan_your_journey.html'};
 if(/\btokyo\b|東京/i.test(city))return {label:'Find Tokyo bus routes and timetables',href:'https://live-ecs.tokyobus.or.jp/app/navi/navimap'};
 if(/\bmelbourne\b/i.test(city))return {label:'Check Transport Victoria journey planner',href:officialVictoria};
 return null;
}
function minutes(iso:string){const m=iso.match(/T([01]\d|2[0-3]):([0-5]\d)/);return m?Number(m[1])*60+Number(m[2]):null;}
function nextStart(raw?:string){const m=raw?.match(/^([01]?\d|2[0-3]):([0-5]\d)(?:$|\s*[-–—])/);return m?Number(m[1])*60+Number(m[2]):null;}

async function loadCoverage(signal:AbortSignal):Promise<Coverage|null>{
 const res=await fetch('/api/route-estimate',{signal:AbortSignal.any([signal,AbortSignal.timeout(9000)])});
 const data:Coverage|null=res.ok?await res.json():null;
 return data?.version===1&&Array.isArray(data.regions)&&data.regions.every(r=>Array.isArray(r?.modes)&&
  (r?.bounds===null||(Array.isArray(r?.bounds)&&r.bounds.length===4&&r.bounds.every(Number.isFinite))))?data:null;
}

export default function TripRouteCheck({stops,date,city,totalStops,onPaths,onApplyOrder,active:visible=true,dock=false}:{dock?:boolean;active?:boolean;stops:Stop[];date:string;city:string;totalStops:number;onApplyOrder?: (ids:string[])=>void;onPaths:(layers:RouteLayer[])=>void}){
 const [expanded,setExpanded]=useState(false);
 const [pick,setPick]=useState(0),[mode,setMode]=useState<Mode>('transit'),[time,setTime]=useState(walkingReferenceTime);
 const [coverage,setCoverage]=useState<Coverage|null>(null);
 const [loadingCoverage,setLoadingCoverage]=useState(false),[coverageAttempt,setCoverageAttempt]=useState(0);
 const match=(from:Stop,to:Stop,manifest=coverage)=>manifest?.regions.find(r=>r.modes.includes(mode)&&[from.point,to.point].every(([lat,lon])=>!r.bounds||(lat>=r.bounds[0]&&lat<=r.bounds[1]&&lon>=r.bounds[2]&&lon<=r.bounds[3])));
 const supports=(manifest:Coverage|null)=>stops.some((to,i)=>i>0&&stops[i-1].index+1===to.index&&match(stops[i-1],to,manifest));
 const canEstimate=supports(coverage);
 useEffect(()=>{
  if(dock||!expanded||coverage)return;
  const control=new AbortController();
  setLoadingCoverage(true);
  loadCoverage(control.signal).then(data=>{if(!control.signal.aborted&&data)setCoverage(data);})
   .catch(()=>{}).finally(()=>{if(!control.signal.aborted)setLoadingCoverage(false);});
  return ()=>control.abort();
 },[dock,expanded,coverage,coverageAttempt]);
 const [loading,setLoading]=useState(false),[checked,setChecked]=useState(false);
 const [result,setResult]=useState<{leg:string;estimate:Estimate}|null>(null),[warning,setWarning]=useState<Warning|null>(null),[missingShape,setMissingShape]=useState(false);
 const [failure,setFailure]=useState<RouteFailure|null>(null);
 const [dayResults,setDayResults]=useState<RouteRecord[]>([]);
 const [day,setDay]=useState<DaySummary|null>(null),[dayBusy,setDayBusy]=useState(false),[dayNote,setDayNote]=useState('');
 const [order,setOrder]=useState<{ids:string[];names:string[];minutes:number}|null>(null);
 const [orderNote,setOrderNote]=useState(''),[orderBusy,setOrderBusy]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null), pending=useRef<AbortController|null>(null);
 const trigger=useRef<HTMLButtonElement>(null),details=useRef<HTMLButtonElement>(null);
 const candidates=stops.slice(1).flatMap((to,i)=>to.index===stops[i].index+1?[{from:stops[i],to}]:[]);
 const selectedIndex=Math.min(pick,Math.max(0,candidates.length-1));
 const pair=candidates[selectedIndex];
 const currentLeg=pair?routeLegKey(pair.from,pair.to):null;
 const estimate=result?.leg===currentLeg?result?.estimate??null:null;
 const requested=useRef<{fromId:string;leg:string}|null>(null);
 const stopsKey=JSON.stringify([totalStops,stops.map(({id,point,index})=>({id,point,index}))]);
 const dayEstimate=day?.signature===stopsKey?day:null;
 const previousStops=useRef(stopsKey);
 const [refreshing,setRefreshing]=useState(false);
 const proposed=canEstimate&&onApplyOrder&&mode!=='transit'?orderCandidate(stops):null;
 useEffect(()=>()=>pending.current?.abort(),[]);
 useEffect(()=>{
  if(visible&&warning&&!dialog.current?.open)dialog.current?.showModal();
 },[visible,warning]);

 const reset=()=>{
  pending.current?.abort();pending.current=null;requested.current=null;
  if(dialog.current?.open)dialog.current.close();
  setLoadingCoverage(false);setWarning(null);setFailure(null);setRefreshing(false);setLoading(false);setChecked(false);setOrder(null);
  setOrderNote('');setOrderBusy(false);setResult(null);setMissingShape(false);setDay(null);setDayResults([]);setDayBusy(false);setDayNote('');onPaths([]);
 };
 useEffect(()=>{
  if(!visible||previousStops.current===stopsKey)return;
  previousStops.current=stopsKey;
  const active=requested.current;
  setOrder(null);setOrderNote('');
  if(orderBusy)reset();
  if(!expanded||!canEstimate){
   if(!orderBusy&&(active||pending.current))reset();
   if(selectedIndex!==pick)setPick(selectedIndex);
   return;
  }
  if(!active){if(selectedIndex!==pick)setPick(selectedIndex);return;}
  const anchored=candidates.findIndex(p=>p.from.id===active.fromId);
  const next=anchored>=0?anchored:selectedIndex;
  setPick(next);
  void checkDay(next);
 },[stopsKey,visible]);
 if(!pair)return null;
 const selectLeg=(next:number)=>{
  if(next<0||next>=candidates.length||next===selectedIndex)return;
  setPick(next);reset();
 };
 const region=match(pair.from,pair.to);
 const official=safeSource(region?.officialUrl);
 const source=safeSource(region?.attributionUrl);
 const confirm=cityCheck(city)??(official?{label:'Check the official journey planner',href:official.href}:null);
 const outside=mapsDirections(pair.from.point,pair.to.point,mode);
 const wholeDayFirst=totalStops>2;
 const hiddenStops=totalStops>stops.length;
 const modeName={car:'Driving',walk:'Walking',transit:'Public transport'}[mode];
 const arrivalIso=typeof estimate?.arriveAt==='string'?estimate.arriveAt:'';
 const start=nextStart(pair.to.time),arrival=minutes(arrivalIso);
 const conflict=start!==null&&arrival!==null&&(arrivalIso.slice(0,10)>date||arrival>start);
 const utcDate=new Date(date+'T00:00:00Z');
 const dateLabel=Number.isFinite(+utcDate)?new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(utcDate):'Trip day';
 const arrivalLabel=arrivalIso.match(/T(\d{2}:\d{2})/)?.[1];

 async function requestLeg({from,to}:Pair,signal:AbortSignal,requestedTime=time):Promise<RouteRecord>{
   const query={origin:from.point,destination:to.point,date,time:requestedTime};
   const data=mode==='walk'?await fetchWalkingRoute(query,signal):await fetch('/api/route-estimate',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...query,mode}),signal
   }).then(response=>response.ok?response.json():null);
   if(!data)return {ok:false,reason:'unavailable'};
   if(data.status==='no_verified_route'||data.status==='not_covered')return {ok:false,reason:data.status};
   const route:Estimate|undefined=data.routes?.[0];
   if(data.status!=='ok'||!route||!Array.isArray(route.legs)||!route.legs.length||!Number.isFinite(route.totalSeconds)||route.totalSeconds<=0)return {ok:false,reason:'unavailable'};
   const paths=route.legs.flatMap(leg=>{
    if(!['street_network','operator_shape'].includes(leg.geometrySource??'')||!leg.legGeometry?.points)return [];
    try{
     const points=decodeRoutePolyline(leg.legGeometry.points);
     return points.length>=2?[{mode:leg.mode,points}]:[];
    }catch{return [];}
   });
   return {ok:true,route,paths,incomplete:paths.length!==route.legs.length,requestedTime};
 }

 async function checkDay(nextIndex=selectedIndex,manifest=coverage){
  reset();
  const next=candidates[nextIndex]??candidates[0];
  if(!next)return;
  requested.current={fromId:next.from.id,leg:routeLegKey(next.from,next.to)};
  if(totalStops!==stops.length||candidates.length!==totalStops-1){
   setDayNote('Confirm each stop’s map location before checking the whole day.');return;
  }
  if(candidates.length>maxDayLegs){
   setDayNote('Whole-day checks currently support up to 11 stops.');return;
  }
  setDayBusy(true);
  const c=new AbortController();pending.current=c;
  const timer=window.setTimeout(()=>c.abort('timeout'),65000);
  const inputs=[...candidates];
  const records:RouteRecord[]=inputs.map(({from,to})=>({ok:false,reason:match(from,to,manifest)?'timed_out':'not_covered'}));
  let cursor=0;
  const worker=async()=>{
   while(!c.signal.aborted&&cursor<inputs.length){
    const i=cursor++;
    if(!match(inputs[i].from,inputs[i].to,manifest))continue;
    try{records[i]=await requestLeg(inputs[i],c.signal);}catch{records[i]={ok:false,reason:c.signal.aborted?'timed_out':'unavailable'};}
   }
  };
  try{
   if(mode==='transit'){
    let departure:string|null=time;
    for(let i=0;i<inputs.length&&!c.signal.aborted;i++){
     const {from,to}=inputs[i];
     if(departure===null){records[i]={ok:false,reason:'connection_unverified'};continue;}
     if(!match(from,to,manifest)){departure=null;continue;}
     try{records[i]=await requestLeg(inputs[i],c.signal,departure);}
     catch{records[i]={ok:false,reason:c.signal.aborted?'timed_out':'unavailable'};}
     const checked=records[i];
     departure=checked.ok?nextTransitDeparture(date,departure,checked.route.arriveAt,to.time):null;
    }
   }else if(manifest?.regions.some(region=>region.bounds===null&&region.modes.includes(mode))){
    // The global fallback shares a single native engine. Even a regional
    // leg can fall back to it, so don't race two distinct legs in this case.
    await worker();
   }else await Promise.all([worker(),worker()]);
   if(pending.current!==c)return;
   const checked=records.filter(row=>row.ok).length;
   setDayResults(records);
   const distances=records.flatMap(row=>row.ok?row.route.legs.map(leg=>leg.distance):[]);
   const distanceMetres=checked===inputs.length&&distances.length&&distances.every(d=>typeof d==='number'&&Number.isFinite(d)&&d>=0)
    ?distances.reduce<number>((sum,d)=>sum+(d??0),0):null;
   setDay({signature:stopsKey,checked,expected:inputs.length,distanceMetres,drawn:records.filter(row=>row.ok&&!row.incomplete&&row.paths.length).length,travelSeconds:records.reduce((sum,row)=>sum+(row.ok?row.route.totalSeconds:0),0)});
   onPaths(records.flatMap((row,i)=>row.ok&&row.paths.length?[{leg:routeLegKey(inputs[i].from,inputs[i].to),paths:row.paths}]:[]));
   const current=records[nextIndex];
   if(current?.ok){setResult({leg:routeLegKey(next.from,next.to),estimate:current.route});setMissingShape(current.incomplete);}
   setChecked(true);
  }finally{window.clearTimeout(timer);if(pending.current===c){setDayBusy(false);pending.current=null;}}
 }

 async function check(from:Stop,to:Stop,updated=false,manifest=coverage){
  reset();
  const leg=routeLegKey(from,to);requested.current={fromId:from.id,leg};
  setRefreshing(updated);
  const c=new AbortController();pending.current=c;setLoading(true);
  const timeout=match(from,to,manifest)?.coldStart===true?40000:28000;
  const timer=window.setTimeout(()=>c.abort('timeout'),timeout);
  try{
   const entry=await requestLeg({from,to},c.signal);
   if(pending.current!==c)return;
   if(!entry.ok){setFailure(entry.reason);return;}
   setMissingShape(entry.incomplete);setResult({leg,estimate:entry.route});
   if(entry.paths.length)onPaths([{leg,paths:entry.paths}]);
  }catch{
   if(pending.current===c&&(!c.signal.aborted||c.signal.reason==='timeout'))setFailure(c.signal.aborted?'timed_out':'unavailable');
  }finally{
   window.clearTimeout(timer);
   if(pending.current===c){setChecked(true);setLoading(false);pending.current=null;}
  }
 }

 async function checkOrder(candidate:Stop[]){
  setOrder(null);setOrderNote('');
  const c=new AbortController();pending.current=c;setOrderBusy(true);
  const timer=window.setTimeout(()=>c.abort('timeout'),50000);
  try{
   const checkedOrder=await compareStopOrder(stops,candidate,async(from,to)=>{
    const response=await fetch('/api/route-estimate',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({origin:from.point,destination:to.point,date,time,mode}),signal:c.signal});
    if(!response.ok)return null;
    const payload=await response.json(),item:Estimate|undefined=payload.routes?.[0];
    return payload.status==='ok'&&item?.legs?.length&&item.legs.every(l=>l.geometrySource==='street_network'&&l.legGeometry?.points)
     ?item.totalSeconds:null;
   });
   if(pending.current!==c)return;
   if(checkedOrder.status==='improvement')setOrder({ids:candidate.map(s=>s.id),names:candidate.map(s=>s.title),
    minutes:Math.floor((checkedOrder.original-checkedOrder.suggested)/60)});
   else setOrderNote(checkedOrder.status==='no_improvement'?'This alternative did not save travel time. Your order stays as it is.':'Could not verify every leg. Your order stays as it is.');
  }catch{if(pending.current===c)setOrderNote('Could not verify every leg. Your order stays as it is.');}
  finally{window.clearTimeout(timer);if(pending.current===c){setOrderBusy(false);pending.current=null;}}
 }

 async function showRoute(){
  if(!dock){
   if(canEstimate){if(wholeDayFirst)void checkDay();else if(pair)void check(pair.from,pair.to);}
   return;
  }
  reset();setExpanded(true);
  if(hiddenStops||!pair)return;
  if(candidates.length>maxDayLegs){setDayNote('Whole-day checks currently support up to 11 stops.');return;}
  let manifest=coverage;
  if(!manifest){
   const control=new AbortController();pending.current=control;setLoadingCoverage(true);
   manifest=await loadCoverage(control.signal).catch(()=>null);
   if(pending.current!==control)return;
   pending.current=null;setLoadingCoverage(false);
   if(manifest)setCoverage(manifest);
  }
  if(!supports(manifest))return;
  if(wholeDayFirst)void checkDay(selectedIndex,manifest);
  else void check(pair.from,pair.to,false,manifest);
 }

 const toggle=<button type="button" ref={trigger} className={expanded?'ww-secondary':'ww-route-open'} aria-expanded={expanded}
  onClick={()=>{if(expanded)reset();setExpanded(!expanded);}}>
  {!expanded&&<FiNavigation aria-hidden="true"/>}{expanded?'Close route planner':'Show a route'}</button>;
 const heading=<header className="ww-route-side-heading">
  <h4 className="ww-card-title">{dock||wholeDayFirst?'Day route':'Travel between stops'}</h4>
  <p className="ww-reading-note">{dateLabel} · {city} local time</p>
 </header>;
 const modePicker=<div className={dock?'ww-control-segments':'ww-route-modes'} role="group" aria-label="Travel mode">
  {([['walk','Walk'],['transit',dock?'Transit':'Public transport'],['car','Drive']] as const).map(([value,label])=>
   <ActionButton key={value} variant="filter" type="button" aria-pressed={mode===value}
    onClick={()=>{if(value!==mode){reset();setMode(value);if(dock)setExpanded(false);}}}>{label}</ActionButton>)}
 </div>;
 const busy=loadingCoverage||loading||orderBusy||dayBusy;
 return <section className="ww-trip-route-check" data-route-visible={visible} data-route-engaged={expanded} aria-label="Travel estimate">
  {dock?<>{heading}{modePicker}</>:toggle}
  {!dock&&!expanded&&<p className="ww-route-open-hint">See the route in your stop order.</p>}
  {(expanded||dock)&&<>
   {!dock&&heading}
   <form className="ww-route-fields" onSubmit={e=>{e.preventDefault();void showRoute();}}>
    {!dock&&modePicker}
    {!dock&&<p className="ww-route-stop-order" aria-label="Stop order">{wholeDayFirst?Array.from({length:totalStops},(_,i)=>i+1).join(' → '):[pair.from.index+1,pair.to.index+1].join(' → ')}</p>}
    {(dock||canEstimate&&!hiddenStops)&&<ActionButton type="submit" variant="primary" ref={details} disabled={busy||dock&&hiddenStops}>{dock?'Show route':wholeDayFirst?'Check whole day':'Check route'}</ActionButton>}
    {(dock||canEstimate)&&!hiddenStops&&<details className="ww-route-options" onInvalidCapture={event=>{event.currentTarget.open=true;}}>
     <summary>{mode==='transit'?'Departure time · '+time:'Route options'}</summary>
     <label>Leave at <input type="time" required value={time} onChange={e=>{reset();setTime(e.target.value);}}/></label>
    </details>}
    {loadingCoverage&&!canEstimate&&<p role="status">Checking route coverage…</p>}
    {expanded&&!canEstimate&&!loadingCoverage&&!hiddenStops&&candidates.length<=maxDayLegs&&<div className="ww-route-external">{coverage
     ?<p>{dock?modeName+' isn’t covered for these stops.':coverage.regions.length===0?'Real route services aren’t connected to this build.':modeName+' coverage doesn’t include these stops.'} No verified route is drawn.</p>
     :<><p>Route service temporarily unavailable. Try again or use external directions.</p>
      {!dock&&<ActionButton onClick={()=>setCoverageAttempt(a=>a+1)}>Retry coverage</ActionButton>}</>}
     {mode==='transit'&&confirm&&<a href={confirm.href} target="_blank" rel="noopener noreferrer">{confirm.label}</a>}
    </div>}
    {wholeDayFirst&&expanded&&!canEstimate&&!loadingCoverage&&<details className="ww-route-options">
     <summary>Directions for individual legs</summary>
     {wholeDayFirst&&mode==='transit'&&<p className="ww-small">Google Maps can’t open this public transport itinerary with all its stops in one link.</p>}
     <div className="ww-route-leg-details">
    {candidates.length>1&&<label className="ww-route-leg-field">Choose a leg
     <select aria-label="Route stops" value={selectedIndex} onChange={e=>selectLeg(Number(e.target.value))}>
      {candidates.map(({from,to},i)=><option key={from.index} value={i}>Stop {from.index+1} → {to.index+1}</option>)}
     </select>
    </label>}
    <p className="ww-route-leg-pair" aria-live="polite">
     <span><b>From:</b> {pair.from.title}</span>
     <span><b>To:</b> {pair.to.title}</span>
    </p>
    <a href={outside} target="_blank" rel="noopener noreferrer">Open directions in Google Maps</a>
     </div>
    </details>}
    {(!dock||expanded||hiddenStops)&&(!loadingCoverage&&(!canEstimate||hiddenStops)||!!dayEstimate&&dayEstimate.drawn<dayEstimate.expected||!wholeDayFirst&&checked&&!estimate)&&
     <ExternalTripDirections stops={stops} totalStops={totalStops} mode={mode}/>}
    {hiddenStops&&<p className="ww-route-caption">Confirm each stop's map location to check the whole day.</p>}
   </form>
   {dayBusy&&<p role="status">Checking the whole day in your stop order…</p>}
   {dayNote&&<p role="status">{dayNote}</p>}
   {dayEstimate&&<div className="ww-route-estimate-card" role="status">
    <strong>{dayEstimate.checked===dayEstimate.expected?'Route for all '+totalStops+' stops':dayEstimate.checked>0?'Only part of the day could be verified':'No route could be verified for the day'}</strong>
    {dayEstimate.checked===dayEstimate.expected&&<p>About {Math.max(1,Math.round(dayEstimate.travelSeconds/60))} min total travel, not counting stops{dayEstimate.distanceMetres===null?null:` · ${(dayEstimate.distanceMetres/1000).toFixed(2)} km`}.</p>}
    {mode==='transit'&&<p>Each leg starts no earlier than your previous arrival or planned stop time. Add stop times to allow time for visits. Check current timetables before leaving.</p>}
    {mode==='transit'&&source&&<RouteSource source={source}/>}
    {dayEstimate.checked<dayEstimate.expected&&<p>{dayEstimate.checked} of {dayEstimate.expected} legs verified. A full-day travel time isn’t available.</p>}
    {dock&&dayResults.some(row=>!row.ok&&row.reason==='not_covered')&&<p>Some stops are outside {modeName.toLowerCase()} coverage.</p>}
    {dock&&dayResults.some(row=>!row.ok&&(row.reason==='unavailable'||row.reason==='timed_out'))&&<p>The route service couldn’t finish this check. Try again or open external directions.</p>}
    {dayEstimate.drawn<dayEstimate.expected&&<p>{dayEstimate.drawn?'Only confirmed paths are drawn.':'No complete route line was verified.'} Gaps are not filled with straight lines.</p>}
    {!dock&&dayEstimate.checked<dayEstimate.expected&&dayResults.some(row=>!row.ok)&&<ul className="ww-route-day-details" aria-label="Unverified connections">{candidates.flatMap(({from,to},i)=>{
     const row=dayResults[i];return row&&!row.ok&&row.reason!=='connection_unverified'?[<li key={routeLegKey(from,to)}><strong>{from.title} → {to.title}:</strong> {routeFailureText(row.reason,mode)}</li>]:[];
    })}</ul>}
   </div>}
   {dayEstimate&&<details className="ww-route-options">
    <summary>Directions and transfers</summary>
    <ol className="ww-route-day-details">
     {candidates.map(({from,to},i)=>{
      const row=dayResults[i];
      return <li key={routeLegKey(from,to)}>
       <strong>{from.index+1}. {from.title} → {to.index+1}. {to.title}</strong>
       {row?.ok?<><p>{mode==='transit'?<>Search from {row.requestedTime} · </>:null}About {Math.max(1,Math.round(row.route.totalSeconds/60))} min</p>
        <ul>{row.route.legs.map((leg,j)=><li key={j}>{[leg.mode==='WALK'?'Walk':leg.mode==='CAR'?'Drive':leg.mode,leg.route?.shortName||leg.route?.longName].filter(Boolean).join(' ')}{leg.route?': '+leg.from.name+' → '+leg.to.name:''}</li>)}</ul>
        {row.incomplete&&<p>Some of this leg’s path could not be drawn.</p>}
       </>:<p>{routeFailureText(row?.reason??'unavailable',mode)} <a href={mapsDirections(from.point,to.point,mode)} target="_blank" rel="noopener noreferrer">Check in Google Maps</a></p>}
      </li>;
     })}
    </ol>
    {mode==='transit'&&confirm&&<a href={confirm.href} target="_blank" rel="noopener noreferrer">{confirm.label}</a>}
   </details>}
   {proposed&&<ActionButton disabled={busy} onClick={()=>void checkOrder(proposed)}>Suggest stop order</ActionButton>}
   {orderBusy&&<p role="status">Comparing travel time…</p>}
   {orderNote&&<p role="status">{orderNote}</p>}
   {order&&<div className="ww-route-estimate-card">
    <strong>Suggested order · about {order.minutes} min less travel</strong>
    <ol>{order.names.map((name,i)=><li key={order.ids[i]}>{name}</li>)}</ol>
    <p>Travel time only. Check opening hours and time at each stop before applying.</p>
    <ActionButton onClick={()=>{requested.current={fromId:pair.from.id,leg:routeLegKey(pair.from,pair.to)};onApplyOrder?.(order.ids);setOrder(null);}}>Apply suggested order</ActionButton>
   </div>}
   {!dock&&canEstimate&&!checked&&!loading&&<p className="ww-route-caption">Planning estimates only. Routes and conditions can change.</p>}
   <div aria-live="polite">
    {loading&&<p className="ww-route-caption">{refreshing?'Stops changed. Rechecking this leg…':'Checking route… This can take a moment.'}</p>}
    {checked&&estimate&&!dayEstimate&&<details className="ww-route-options" open><summary>Route details</summary><div className="ww-route-estimate-card">
     <div className="ww-route-result-top">
      <strong>About {Math.max(1,Math.round(estimate.totalSeconds/60))} min</strong>
      {arrivalLabel&&(!dayEstimate||mode!=='transit')&&<span>Arrive around {arrivalLabel}</span>}
     </div>
     <p className="ww-route-caption">{mode==='transit'?'Timetable estimate · not live':mode==='car'?'Road estimate · no live traffic or taxi pickup':'Walking estimate · not live navigation'}</p>
     {conflict&&<p className="ww-route-conflict"><strong>This estimate arrives after the next planned stop.</strong></p>}
     {missingShape&&<p>Some sections aren’t drawn because their exact path couldn’t be verified.</p>}
     {mode==='transit'&&<p className="ww-small">Timetable: {/\bMelbourne\b/i.test(city)?<a href={officialVictoria} target="_blank" rel="noopener noreferrer">Transport Victoria</a>:/\bTokyo\b|東京/i.test(city)?<><a href={officialJapan} target="_blank" rel="noopener noreferrer">Bureau of Transportation, Tokyo Metropolitan Government</a> / <a href="https://www.odpt.org/en/" target="_blank" rel="noopener noreferrer">Association for Open Data of Public Transportation</a></>:confirm?<a href={confirm.href} target="_blank" rel="noopener noreferrer">{confirm.label}</a>:'Local timetable data'}. Other operators may be missing.</p>}
     {mode==='transit'&&source&&<RouteSource source={source}/>}
     <details><summary>Steps and transfers</summary><ul>{estimate.legs.map((l,i)=><li key={i}>{[l.mode==='WALK'?'Walk':l.mode==='CAR'?'Drive':l.mode,l.route?.shortName||l.route?.longName].filter(Boolean).join(' ')}{l.route?': '+l.from.name+' → '+l.to.name:''}</li>)}</ul></details>
    </div></details>}
    {checked&&!estimate&&!dayEstimate&&<p className="ww-route-no-result">{routeFailureText(failure??'unavailable',mode)}</p>}
    {checked&&!dayEstimate&&<ActionButton onClick={()=>setWarning(estimate?'partial':'unverified')}>Where to verify</ActionButton>}
   </div>
  </>}
  <dialog ref={dialog} className="ww-route-dialog" aria-labelledby="ww-route-dialog-heading" onClose={()=>{setWarning(null);(details.current??trigger.current)?.focus();}}>
   <span className="ww-route-dialog-tag">Travel estimate</span>
   <h3 id="ww-route-dialog-heading">{warning==='unverified'?'Route could not be confirmed':'Check before you leave'}</h3>
   <p className="ww-route-dialog-leg">{pair.from.title} → {pair.to.title}</p>
   <p>{warning==='unverified'?'WanderWhiz couldn’t verify a route or travel time for this leg. That doesn’t mean there is no service.':'Times are rough planning estimates, not live directions. Some operators, connections or route shapes may be missing.'}</p>
   <p>{mode==='transit'?'Check the operator’s official timetable for your travel date before leaving.':'Check up-to-date directions and local road restrictions before leaving.'}</p>
   <div className="ww-route-links">
    {mode==='transit'&&confirm&&<a href={confirm.href} target="_blank" rel="noopener noreferrer">{confirm.label}</a>}
    <a href={outside} target="_blank" rel="noopener noreferrer">Check directions in Google Maps</a>
   </div>
   <form method="dialog"><ActionButton type="submit" autoFocus>Close</ActionButton></form>
  </dialog>
 </section>;
}
