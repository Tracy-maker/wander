import {officialTransport,type TransportLocation} from '../../utils/officialTransport';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {FiNavigation} from 'react-icons/fi';
import {backupLimitText,fetchWalkingRoute,walkingReferenceTime} from '../../utils/walkingNetworkEvidence';
import {fetchRoute} from '../../utils/routeRequest';
import {decodeRoutePolyline} from '../../utils/routePolyline';
import type {LatLngTuple} from 'leaflet';
import {nextTransitDeparture} from '../../utils/transitDayTiming';
import {mapsDirections,tripDirectionsFallback,type RouteMode} from '../../utils/routeDirections';
import ExternalTripDirections from './ExternalTripDirections';
import GeoapifyAttribution from './GeoapifyAttribution';
import {ActionButton} from '../design/ActionButton';

export type RoutePath={mode:string;points:LatLngTuple[]};
export type RouteLayer={leg:string;paths:RoutePath[]};
import {compareStopOrder,orderCandidate,routeLegKey,type OrderStop} from '../../utils/routeOrder';
type Stop=OrderStop;
type Mode=RouteMode;
type Coverage={version:1;regions:{bounds:[number,number,number,number]|null;modes:Mode[];attributionUrl?:string|null;coldStart?:boolean;maxConcurrentLegs?:1}[];geoapifyFallback?:{maxWaypoints:number;transit?:boolean};roadFallbackUnavailable?:boolean};

type Leg={distance?:number;seconds?:number;durationSeconds?:number;mode:string;from:{name:string};to:{name:string};route:{shortName?:string;longName?:string}|null;legGeometry?:{points?:string};start:{scheduledTime:string};end:{scheduledTime:string};geometrySource?:string;transitInstructions?:string[]};
type Estimate={source?:string;totalSeconds:number;arriveAt?:string;legs:Leg[]};
function routeDistance(legs:Leg[]){
 return legs.length&&legs.every(({distance})=>typeof distance==='number'&&Number.isFinite(distance)&&distance>=0)
  ?legs.reduce((sum,{distance})=>sum+(distance??0),0):null;
}
type Warning='unverified'|'partial';
type Pair={from:Stop;to:Stop};
const samePin=({from,to}:Pair)=>from.point[0]===to.point[0]&&from.point[1]===to.point[1];
type RouteFailure='configuration_error'|'route_rate_limited'|'network_error'|'same_location'|'geoapify_daily_limit'|'not_covered'|'no_verified_route'|'unavailable'|'timed_out'|'connection_unverified'|'cancelled';
type RouteRecord={ok:true;route:Estimate;paths:RoutePath[];incomplete:boolean;requestedTime:string}|{ok:false;reason:RouteFailure};
const failureText:Record<RouteFailure,string>={
 configuration_error:'Routing configuration needs attention. Please try again later.',
 route_rate_limited:'Too many route checks just now. Please wait a minute and try again.',
 network_error:'We couldn’t connect to the route service. Check your internet connection and try again.',
 same_location:'These two stops share the same map pin. No street route was requested for this connection.',
 geoapify_daily_limit:'Backup routing limit reached.',
 not_covered:'This leg is outside the connected routing coverage.',
 no_verified_route:'The routing service could not confirm a path. Check the map pins or try another mode.',
 unavailable:'The routing service did not return a usable answer for this leg.',
 timed_out:'The check ran out of time before this leg was verified.',
 cancelled:'This leg was not checked after you left the map.',
 connection_unverified:'The previous leg did not confirm a usable same-day connection. This leg was not checked.',
};
function routeFailureText(reason:RouteFailure,mode:Mode){
 if(reason==='no_verified_route'&&mode==='car')return 'We couldn’t find a driving route between these places. Try a confirmed road entrance or switch to Walk.';
 if(reason==='no_verified_route'&&mode==='transit')return 'No public transport route could be verified for these stops at this time. Try another departure time.';
 return failureText[reason];
}
type DaySummary={signature:string;checked:number;expected:number;travelSeconds:number;distanceMetres:number|null;drawn:number};
const maxDayLegs=10;
function failureFor(data:any):RouteFailure{
 const notice=data?.notice;
 if(notice==='route_service_configuration')return 'configuration_error';
 if(notice==='route_network_error')return 'network_error';
 if(notice==='geoapify_daily_limit'||notice==='route_rate_limited'||notice==='configuration_error')return notice;
 if(data?.status==='not_covered'||data?.status==='no_verified_route'||data?.status==='timed_out')return data.status;
 return 'unavailable';
}
type Snapshot={expires:number;summary:DaySummary|null;records:RouteRecord[];result:{leg:string;estimate:Estimate}|null;missingShape:boolean;layers:RouteLayer[]};
function sourceHost(url?:string|null){
 try{const u=new URL(url??'');return u.protocol==='https:'&&!u.username&&!u.password?u.hostname:null;}catch{return null;}
}
function RouteSource({source}:{source:string}){
 return <p className="ww-small">Timetable data: {source}.</p>;
}
function minutes(iso:string){const m=iso.match(/T([01]\d|2[0-3]):([0-5]\d)/);return m?Number(m[1])*60+Number(m[2]):null;}
function nextStart(raw?:string){const m=raw?.match(/^([01]?\d|2[0-3]):([0-5]\d)(?:$|\s*[-–—])/);return m?Number(m[1])*60+Number(m[2]):null;}

async function loadCoverage(signal:AbortSignal):Promise<Coverage|null>{
 const res=await fetch('/api/route-estimate',{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(9000)])});
 const data:Coverage|null=res.ok?await res.json():null;
 return data?.version===1&&Array.isArray(data.regions)&&data.regions.every(r=>Array.isArray(r?.modes)&&
  (r?.bounds===null||(Array.isArray(r?.bounds)&&r.bounds.length===4&&r.bounds.every(Number.isFinite))))?data:null;
}

export default function TripRouteCheck({stops,date,city,transportLocation,totalStops,onPaths,onApplyOrder,active:visible=true,dock=false,surface,resultsHost,deferDetails=false}:{deferDetails?:boolean;resultsHost?:HTMLElement|null;surface?:string;dock?:boolean;active?:boolean;stops:Stop[];date:string;city:string;transportLocation:TransportLocation;totalStops:number;onApplyOrder?: (ids:string[])=>void;onPaths:(layers:RouteLayer[])=>void}){
 const [expanded,setExpanded]=useState(false);
 const [pick,setPick]=useState(0),[mode,setMode]=useState<Mode>('walk'),[time,setTime]=useState(walkingReferenceTime);
 const [coverage,setCoverage]=useState<Coverage|null>(null);
 const [loadingCoverage,setLoadingCoverage]=useState(false),[coverageAttempt,setCoverageAttempt]=useState(0);
 const [coverageFailure,setCoverageFailure]=useState<RouteFailure|null>(null);
 const match=(from:Stop,to:Stop,manifest=coverage)=>manifest?.regions.find(r=>r.modes.includes(mode)&&[from.point,to.point].every(([lat,lon])=>!r.bounds||(lat>=r.bounds[0]&&lat<=r.bounds[1]&&lon>=r.bounds[2]&&lon<=r.bounds[3])));
 const fallbackCapacity=(manifest:Coverage|null)=>{
  const limit=manifest?.geoapifyFallback?.maxWaypoints;
  return mode!=='transit'&&typeof limit==='number'&&Number.isInteger(limit)&&limit>=2&&limit<=10?limit:0;
 };
 const transitFallback=(manifest:Coverage|null)=>mode==='transit'&&manifest?.geoapifyFallback?.transit===true;
 const eligible=(from:Stop,to:Stop,manifest=coverage)=>Boolean(match(from,to,manifest)||fallbackCapacity(manifest)||transitFallback(manifest));
 const supports=(manifest:Coverage|null)=>stops.some((to,i)=>i>0&&stops[i-1].index+1===to.index&&eligible(stops[i-1],to,manifest));
 const canEstimate=supports(coverage);
 useEffect(()=>{
  if(dock||!expanded||coverage)return;
  const control=new AbortController();
  setLoadingCoverage(true);setCoverageFailure(null);
  loadCoverage(control.signal).then(data=>{if(!control.signal.aborted&&data)setCoverage(data);})
   .catch(error=>{if(!control.signal.aborted)setCoverageFailure(error instanceof TypeError?'network_error':error?.name==='TimeoutError'?'timed_out':'unavailable');}).finally(()=>{if(!control.signal.aborted)setLoadingCoverage(false);});
  return ()=>control.abort();
 },[dock,expanded,coverage,coverageAttempt]);
 const [loading,setLoading]=useState(false),[checked,setChecked]=useState(false);
 const [result,setResult]=useState<{leg:string;estimate:Estimate}|null>(null),[warning,setWarning]=useState<Warning|null>(null),[missingShape,setMissingShape]=useState(false);
 const [failure,setFailure]=useState<RouteFailure|null>(null);
 const [dayResults,setDayResults]=useState<RouteRecord[]>([]);
 const [recoveryKey,setRecoveryKey]=useState<string|null>(null);
 const recoveryAttempts=useRef(new Map<string,number>());
 const [day,setDay]=useState<DaySummary|null>(null),[dayBusy,setDayBusy]=useState(false),[dayNote,setDayNote]=useState('');
 const [order,setOrder]=useState<{ids:string[];names:string[];minutes:number}|null>(null);
 const [orderGeoapify,setOrderGeoapify]=useState(false);
 const [orderNote,setOrderNote]=useState(''),[orderBusy,setOrderBusy]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null), pending=useRef<AbortController|null>(null);
 const trigger=useRef<HTMLButtonElement>(null),details=useRef<HTMLButtonElement>(null);
 const candidates=stops.slice(1).flatMap((to,i)=>to.index===stops[i].index+1?[{from:stops[i],to}]:[]);
 const selectedIndex=Math.min(pick,Math.max(0,candidates.length-1));
 const pair=candidates[selectedIndex];
 const currentLeg=pair?routeLegKey(pair.from,pair.to):null;
 const estimate=result?.leg===currentLeg?result?.estimate??null:null;
 const hasPinGaps=totalStops!==stops.length||candidates.length!==totalStops-1;
 const canCheckKnownConnections=hasPinGaps&&mode!=='transit'&&candidates.length>0&&totalStops<=maxDayLegs+1;
 const requested=useRef<{fromId:string;leg:string}|null>(null);
 const topology=JSON.stringify([totalStops,stops.map(({id,point,index})=>({id,point,index}))]);
 // A timetable and an order proposal depend on the visit schedule, not only pins.
 const stopsKey=JSON.stringify([topology,stops.map(({title,time,locked})=>[title,time??'',locked===true])]);
 const dayEstimate=day?.signature===stopsKey?day:null;
 const dayQuotaReached=dayResults.some(row=>!row.ok&&row.reason==='geoapify_daily_limit');
 const nativeTransit=mode==='transit'&&dayResults.some(row=>row.ok&&row.route.source==='geoapify');
 const noDayRoute=dayEstimate?.checked===0;
 const previousStops=useRef(stopsKey),previousTopology=useRef(topology);
 const snapshots=useRef(new Map<string,Snapshot>());
 const snapshotKey=(m:Mode)=>JSON.stringify([stopsKey,date,m,time]);
 const mayRecover=mode!=='transit'&&recoveryKey===snapshotKey(mode)&&dayEstimate!==null&&dayResults.length===candidates.length&&dayResults.some(row=>!row.ok&&row.reason==='no_verified_route');
 const saveSnapshot=(value:Omit<Snapshot,'expires'>,expires=Date.now()+300_000)=>{
  if(snapshots.current.size>=12)snapshots.current.delete(snapshots.current.keys().next().value!);
  snapshots.current.set(snapshotKey(mode),{...value,expires});
 };
 const restoreSnapshot=(m:Mode)=>{
  const key=snapshotKey(m),entry=snapshots.current.get(key);
  if(!entry||entry.expires<=Date.now()){snapshots.current.delete(key);return false;}
  setDay(entry.summary);setDayResults(entry.records);setResult(entry.result);setMissingShape(entry.missingShape);
  setChecked(true);setExpanded(true);onPaths(entry.layers);return true;
 };
 const [refreshing,setRefreshing]=useState(false);
 const proposed=canEstimate&&!hasPinGaps&&onApplyOrder&&mode!=='transit'?orderCandidate(stops):null;
 useEffect(()=>()=>pending.current?.abort(),[]);
 // Hiding the retained map stops unfinished work without clearing verified
 // paths or resetting the selected travel mode.
 const previousSurface=useRef(surface);
 useLayoutEffect(()=>{
  const changed=previousSurface.current!==surface;
  previousSurface.current=surface;
  if((visible&&!changed)||!pending.current)return;
  requested.current=null;
  pending.current.abort('view_hidden');
 },[visible,surface]);

 useEffect(()=>{
  if(visible&&warning&&!dialog.current?.open)dialog.current?.showModal();
 },[visible,warning]);

 const reset=()=>{
  pending.current?.abort();pending.current=null;requested.current=null;
  if(dialog.current?.open)dialog.current.close();
  setLoadingCoverage(false);setWarning(null);setFailure(null);setRefreshing(false);setLoading(false);setChecked(false);setOrder(null);
  setOrderNote('');setOrderGeoapify(false);setOrderBusy(false);setResult(null);setMissingShape(false);setDay(null);setDayResults([]);setRecoveryKey(null);setDayBusy(false);setDayNote('');onPaths([]);
 };
 useEffect(()=>{
  if(!visible||previousStops.current===stopsKey)return;
  previousStops.current=stopsKey;
  const schedulingOnly=previousTopology.current===topology;
  previousTopology.current=topology;
  // A route already requested may update for changed stop locations.
  // Exact unchanged legs reuse the shared cache; schedule-only edits and
  // coverage gaps still require explicit confirmation, never a background loop.
  if(schedulingOnly){const hadRoute=Boolean(requested.current||pending.current||checked||day);reset();if(hadRoute)setDayNote('Schedule changed. Check the route again.');return;}
  const active=requested.current;
  if(hasPinGaps&&(active||pending.current)){reset();setDayNote('Stop locations changed. Check the known connections again.');return;}
  setOrder(null);setOrderNote('');setOrderGeoapify(false);
  if(orderBusy)reset();
  if(!expanded||!canEstimate){
   if(!orderBusy&&(active||pending.current||checked||day))reset();
   if(selectedIndex!==pick)setPick(selectedIndex);
   return;
  }
  if(!active){if(checked||day)reset();if(selectedIndex!==pick)setPick(selectedIndex);return;}
  const anchored=candidates.findIndex(p=>p.from.id===active.fromId);
  const next=anchored>=0?anchored:selectedIndex;
  setPick(next);
  void checkDay(next);
 },[stopsKey,visible]);
 const ResultTray=surface==='map'?'details':'div';
 const resultTray=useRef<HTMLDetailsElement|null>(null);
 useEffect(()=>{
  if(surface==='map'&&!deferDetails&&(dayBusy||loading||orderBusy||dayEstimate||checked||dayNote)&&resultTray.current)resultTray.current.open=true;
 },[surface,resultsHost,deferDetails,dayBusy,loading,orderBusy,dayEstimate,checked,dayNote]);
 if(!pair)return null;
 const source=sourceHost(match(pair.from,pair.to)?.attributionUrl);
 const confirm=mode==='transit'?officialTransport(transportLocation):null;
 const officialLink=confirm&&<a href={confirm.href} target="_blank" rel="noopener noreferrer"
  title={confirm.authority}>Official transport information <span aria-hidden="true">↗</span></a>;
 const outside=mapsDirections(pair.from.point,pair.to.point,mode);
 const firstMissing=candidates.find((_,i)=>{const row=dayResults[i];return row&&(!row.ok||row.incomplete);})??pair;
 const wholeExternal=tripDirectionsFallback(stops,totalStops,mode);
 // For transit a start-to-finish link silently skips visits (and may have
 // identical endpoints at the hotel). Link to the first unresolved leg instead.
 const fallbackHref=mode!=='transit'&&wholeExternal?.includesAll?wholeExternal.href:mapsDirections(firstMissing.from.point,firstMissing.to.point,mode);
 const fallbackLink=<a href={fallbackHref} target="_blank" rel="noopener noreferrer">{mode!=='transit'&&wholeExternal?.includesAll&&totalStops>2?'Open whole route in Google Maps':'Check in Google Maps'}</a>;
 // External planners do not inherit WanderWhiz's requested date or time.
 const transitFallbackNote=mode==='transit'&&<p className="ww-route-caption">{confirm?'Open '+confirm.authority+' or Google Maps':'Open Google Maps'} to check the connection for your travel date and time. Set the date and departure time there. Your trip stays unchanged.</p>;
 const fallbackReason=(reason?:RouteFailure|null)=>reason==='geoapify_daily_limit'? backupLimitText:reason==='configuration_error'?failureText.configuration_error:reason==='route_rate_limited'?failureText.route_rate_limited:reason==='network_error'?failureText.network_error:reason==='not_covered'?'Route unavailable: local routing coverage is limited.':reason==='same_location'?'These stops share the same map pin; no street route was requested.':reason==='no_verified_route'?(mode==='transit'?'We couldn’t confirm public transport for your selected date and time. Services may still be running. Check the official planner.':'Route unavailable: no reliable route found. Check the map pins or try another mode.'):reason==='timed_out'?'Route unavailable: the check timed out.':reason==='cancelled'?'Route check stopped when you left the map.':'Route temporarily unavailable.';

 const wholeDayFirst=totalStops>2;
 const hiddenStops=totalStops>stops.length;
 const exceedsDayLimit=totalStops-1>maxDayLegs;
 // When an ordered route cannot be verified, always provide specific known
 // adjacent pairs. Never link across an unconfirmed pin as a full itinerary.
 const externalPairs=<details className="ww-route-options">
  <summary>Other connections</summary>
  <ol className="ww-route-day-details">{candidates.map(({from,to})=><li key={routeLegKey(from,to)}>
   <a href={mapsDirections(from.point,to.point,mode)} target="_blank" rel="noopener noreferrer">{from.title} → {to.title} in Google Maps</a></li>)}</ol>
  <ExternalTripDirections stops={stops} totalStops={totalStops} mode={mode}/>
 </details>;
 const modeName={car:'Driving',walk:'Walking',transit:'Public transport'}[mode];
 const arrivalIso=estimate?.source!=='geoapify'&&typeof estimate?.arriveAt==='string'?estimate.arriveAt:'';
 const start=nextStart(pair.to.time),arrival=minutes(arrivalIso);
 const conflict=start!==null&&arrival!==null&&(arrivalIso.slice(0,10)>date||arrival>start);
 const utcDate=new Date(date+'T00:00:00Z');
 const dateLabel=Number.isFinite(+utcDate)?new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(utcDate):'Trip day';
 const arrivalLabel=arrivalIso.match(/T(\d{2}:\d{2})/)?.[1];
 const singleDistance=estimate?routeDistance(estimate.legs):null;
 const unverified=candidates.flatMap(({from,to},i)=>{
  const row=dayResults[i];
  if(!row||row.ok&&!row.incomplete)return [];
  const label=row.ok?'Path not verified':({
   configuration_error:'Configuration needs attention',
   route_rate_limited:'Please wait and retry',
   network_error:'Connection unavailable',
   same_location:'Same map pin',
   geoapify_daily_limit:'Backup routing limit reached',
   not_covered:'Not covered',
   no_verified_route:mode==='car'?(mayRecover&&noDayRoute?'Not checked individually yet':'No driving route found'):'No route verified',
   unavailable:'Service unavailable',
   timed_out:'Check timed out',
   cancelled:'Check stopped',
   connection_unverified:'Connection not verified',
  } satisfies Record<RouteFailure,string>)[row.reason];
  return [{from,to,label}];
 });


 async function requestLeg({from,to}:Pair,signal:AbortSignal,requestedTime=time):Promise<RouteRecord>{
   // Duplicate pins are not verifiable street geometry. Do not send an
   // impossible supplier request or invent a zero-distance road route.
   if(mode!=='transit'&&samePin({from,to}))return {ok:false,reason:'same_location'};
   const query={origin:from.point,destination:to.point,date,time:requestedTime};
   const data=mode==='walk'?await fetchWalkingRoute(query,signal):await fetchRoute({...query,mode},signal);
   signal.throwIfAborted();
   if(data?.status!=='ok')return {ok:false,reason:failureFor(data)};
   const route:Estimate|undefined=data.routes?.[0];
   if(data.status!=='ok'||!route||!Array.isArray(route.legs)||!route.legs.length||!Number.isFinite(route.totalSeconds)||route.totalSeconds<=0)return {ok:false,reason:'unavailable'};
   const paths=route.legs.flatMap(leg=>{
    if(!(['street_network','operator_shape'].includes(leg.geometrySource??'')||mode==='transit'&&data.region==='geoapify'&&leg.geometrySource==='transit_provider')||!leg.legGeometry?.points)return [];
    try{
     const points=decodeRoutePolyline(leg.legGeometry.points);
     return points.length>=2?[{mode:leg.mode,points}]:[];
    }catch{return [];}
   });
   return {ok:true,route:{...route,source:data.region},paths,incomplete:paths.length!==route.legs.length,requestedTime};
 }

 async function checkDay(nextIndex=selectedIndex,manifest=coverage,recovery?:RouteRecord[]){
  reset();
  const next=candidates[nextIndex]??candidates[0];
  if(!next)return;
  requested.current={fromId:next.from.id,leg:routeLegKey(next.from,next.to)};
  if(hasPinGaps&&!canCheckKnownConnections){
   setDayNote('Confirm each stop’s map location before checking the whole day.');return;
  }
  if(totalStops-1>maxDayLegs){
   setDayNote('Whole-day checks currently support up to 11 stops.');return;
  }
  setDayBusy(true);
  const c=new AbortController();pending.current=c;
  const timer=window.setTimeout(()=>c.abort('timeout'),65000);
  const inputs=[...candidates];
  const records:RouteRecord[]=inputs.map(({from,to},i)=>recovery?.[i]??({ok:false,reason:eligible(from,to,manifest)?'timed_out':mode!=='transit'&&manifest?.roadFallbackUnavailable?'configuration_error':'not_covered'}));
  const key=snapshotKey(mode);
  if(recovery){
   // Additional provider work is explicit, one bounded pass over unresolved
   // adjacent connections only. Never resend the rejected whole-day request.
   const now=Date.now();
   for(const [k,expires] of recoveryAttempts.current)if(expires<=now)recoveryAttempts.current.delete(k);
   if(recoveryAttempts.current.size>=12)recoveryAttempts.current.delete(recoveryAttempts.current.keys().next().value!);
   recoveryAttempts.current.set(key,now+300_000);
   onPaths(records.flatMap((row,i)=>row.ok&&!row.incomplete&&row.paths.length?[{leg:routeLegKey(inputs[i].from,inputs[i].to),paths:row.paths}]:[]));
  }
  let cursor=0;
  const worker=async()=>{
   while(!c.signal.aborted&&cursor<inputs.length){
    const i=cursor++,{from,to}=inputs[i];
    if(!eligible(from,to,manifest))continue;
    const previous=records[i];
    if(recovery&&(previous.ok||previous.reason!=='no_verified_route'))continue;
    // The shared server checks cached and regional routes before quota admission.
    // A denied leg must not prevent a cheaper or already cached later leg.
    try{records[i]=await requestLeg(inputs[i],c.signal);}catch{records[i]={ok:false,reason:c.signal.aborted?'timed_out':'unavailable'};}
    if(recovery){
     const row=records[i];
     if(row.ok&&(row.incomplete||!row.paths.length||!row.route.legs.every(leg=>leg.mode===(mode==='walk'?'WALK':'CAR')&&leg.geometrySource==='street_network'&&typeof leg.distance==='number'&&Number.isFinite(leg.distance)&&leg.distance>0)))records[i]={ok:false,reason:'no_verified_route'};
     const checked=records[i];
     // A path-specific data gap may leave later roads usable. Rate, quota,
     // configuration, network and timeout failures stop recovery immediately.
     if(!checked.ok&&checked.reason!=='no_verified_route'&&checked.reason!=='same_location')break;
    }
   }
  };
  try{
   // Use one ordered request for wholly uncovered days. Where local legs
   // are available, keep per-pair selection and preserve partial evidence.
   if(recovery){await worker();}
   else if(!hasPinGaps&&inputs.length>1&&inputs.length+1<=fallbackCapacity(manifest)&&inputs.every(({from,to})=>!samePin({from,to})&&!match(from,to,manifest))){
    const request={origin:inputs[0].from.point,destination:inputs[inputs.length-1].to.point,
     waypoints:inputs.slice(0,-1).map(({to})=>to.point),date,time,mode};
    try{
     const data=await fetchRoute(request,c.signal);
     const route:Estimate|undefined=data?.routes?.[0];
     const rows=data?.status==='ok'&&data.coverage==='network'&&data.routes?.length===1&&Array.isArray(route?.legs)&&route.legs.length===inputs.length
      ?route.legs.map((leg):RouteRecord=>{
       const seconds=leg.seconds??leg.durationSeconds;
       const arriveAt=leg.end?.scheduledTime;
       if(typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<=0||typeof leg.distance!=='number'||
        !Number.isFinite(leg.distance)||leg.distance<=0||leg.mode!==(mode==='walk'?'WALK':'CAR')||
        leg.geometrySource!=='street_network'||!leg.legGeometry?.points)return {ok:false,reason:'unavailable'};
       try{
        const points=decodeRoutePolyline(leg.legGeometry.points);
        if(points.length<2)return {ok:false,reason:'unavailable'};
        return {ok:true,route:{totalSeconds:seconds,arriveAt,legs:[leg],source:data.region},
         paths:[{mode:leg.mode,points}],incomplete:false,requestedTime:time};
       }catch{return {ok:false,reason:'unavailable'};}
      }):null;
     const segments:unknown=data?.status==='partial'||data?.status==='ok'?data.segments:null;
     const partial=Array.isArray(segments)&&segments.length===inputs.length&&segments.every((row,i)=>row?.index===i)&&
       (data.status==='partial'?segments.some(row=>row.status!=='ok'):segments.every(row=>row.status==='ok'))
      ?segments.map((row):RouteRecord=>{
       if(row.status!=='ok')return {ok:false,reason:failureFor({...row,notice:row.notice??data.notice})};
       const segment:Estimate|undefined=row.route;
       if(!segment||typeof row.region!=='string'||!Number.isFinite(segment.totalSeconds)||segment.totalSeconds<=0||
        !Array.isArray(segment.legs)||!segment.legs.length)return {ok:false,reason:'unavailable'};
       const paths=segment.legs.flatMap((leg):RoutePath[]=>{
        if(leg?.mode!==(mode==='walk'?'WALK':'CAR')||leg.geometrySource!=='street_network'||!leg.legGeometry?.points)return [];
        try{
         const points=decodeRoutePolyline(leg.legGeometry.points);
         return points.length>1&&points.some(([lat,lon])=>lat!==points[0][0]||lon!==points[0][1])?[{mode:leg.mode,points}]:[];
        }catch{return [];}
       });
       return paths.length===segment.legs.length
        ?{ok:true,route:{...segment,source:row.region},paths,incomplete:false,requestedTime:time}
        :{ok:false,reason:'no_verified_route'};
      }):null;
     records.forEach((_,i)=>{records[i]=partial?.[i]??rows?.[i]??{ok:false,reason:failureFor(data)};});
     // A documented no-path/geometry gap can reject the entire native batch.
     // The next explicit action checks only individual unknown connections;
     // do not fan out on rate, quota, authorization, timeout or network errors.
     if((data?.status==='no_verified_route'||data?.status==='partial'&&partial)&&records.some(row=>!row.ok&&row.reason==='no_verified_route')&&
      (recoveryAttempts.current.get(key)??0)<=Date.now()&&!c.signal.aborted&&pending.current===c)setRecoveryKey(key);
    }catch{records.forEach((_,i)=>{records[i]={ok:false,reason:c.signal.aborted?'timed_out':'unavailable'};});}
   }else if(mode==='transit'){
    let departure:string|null=time;
    for(let i=0;i<inputs.length&&!c.signal.aborted;i++){
     const {from,to}=inputs[i];
     if(!eligible(from,to,manifest)){departure=null;continue;}
     // When the previous timetable is unknown, only independently anchored
     // planned times may be used for regional calendar-based routing. Native
     // estimates are independent, never a claimed same-day connection.
     const requestTime:string|null=departure??(!match(from,to,manifest)&&transitFallback(manifest)?time:null);
     if(requestTime===null){records[i]={ok:false,reason:'connection_unverified'};continue;}
     try{records[i]=await requestLeg(inputs[i],c.signal,requestTime);}
     catch{records[i]={ok:false,reason:c.signal.aborted?'timed_out':'unavailable'};}
     const checked=records[i];
     departure=checked.ok&&checked.route.source!=='geoapify'?nextTransitDeparture(date,requestTime,checked.route.arriveAt,to.time):null;
    }
   }else if(fallbackCapacity(manifest)||manifest?.regions.some(region=>region.bounds===null&&region.modes.includes(mode))
       ||inputs.some(({from,to})=>match(from,to,manifest)?.maxConcurrentLegs===1)){
    // A bounded footprint can share a one-worker engine with other areas.
    // Honour its capacity without inferring behavior from its city or mode.
    await worker();
   }else await Promise.all([worker(),worker()]);
   if(pending.current!==c)return;
   if(c.signal.reason==='view_hidden'){
    records.forEach((row,i)=>{if(!row.ok&&row.reason==='timed_out')records[i]={ok:false,reason:'cancelled'};});
   }
   // Preserve previously verified matching segments while retrying gaps.
   const prior=snapshots.current.get(snapshotKey(mode));
   let preservedPrior=false;
   if(prior&&prior.expires>Date.now()&&prior.records.length===records.length){
    records.forEach((row,i)=>{const previous=prior.records[i];
     if((!row.ok||row.incomplete)&&previous?.ok&&!previous.incomplete){records[i]=previous;preservedPrior=true;}
    });
   }
   const checked=records.filter(row=>row.ok).length;
   setDayResults(records);
   const expected=totalStops-1;
   const distanceMetres=checked===expected?routeDistance(records.flatMap(row=>row.ok?row.route.legs:[])):null;
   const summary={signature:stopsKey,checked,expected,distanceMetres,drawn:records.filter(row=>row.ok&&!row.incomplete&&row.paths.length).length,travelSeconds:records.reduce((sum,row)=>sum+(row.ok?row.route.totalSeconds:0),0)};
   const layers=records.flatMap((row,i)=>row.ok&&row.paths.length?[{leg:routeLegKey(inputs[i].from,inputs[i].to),paths:row.paths}]:[]);
   setDay(summary);onPaths(layers);
   const current=records[nextIndex];
   const selected=current?.ok?{leg:routeLegKey(next.from,next.to),estimate:current.route}:null;
   if(selected&&current?.ok){setResult(selected);setMissingShape(current.incomplete);}
   if(checked>0)saveSnapshot({summary,records,result:selected,missingShape:current?.ok?current.incomplete:false,layers},preservedPrior?prior?.expires:undefined);
   setChecked(true);
  }finally{window.clearTimeout(timer);if(pending.current===c){setDayBusy(false);pending.current=null;}}
 }

 async function check(from:Stop,to:Stop,updated=false,manifest=coverage){
  reset();
  const leg=routeLegKey(from,to);requested.current={fromId:from.id,leg};
  setRefreshing(updated);
  const c=new AbortController();pending.current=c;setLoading(true);
  const timeout=match(from,to,manifest)?.coldStart===true?43000:34000;
  const timer=window.setTimeout(()=>c.abort('timeout'),timeout);
  try{
   const entry=await requestLeg({from,to},c.signal);
   if(pending.current!==c||c.signal.reason==='view_hidden')return;
   if(!entry.ok){setFailure(entry.reason);return;}
   setMissingShape(entry.incomplete);setResult({leg,estimate:entry.route});
   const layers=entry.paths.length?[{leg,paths:entry.paths}]:[];
   onPaths(layers);
   saveSnapshot({summary:null,records:[],result:{leg,estimate:entry.route},missingShape:entry.incomplete,layers});
  }catch{
   if(pending.current===c&&(!c.signal.aborted||c.signal.reason==='timeout'))setFailure(c.signal.aborted?'timed_out':'unavailable');
  }finally{
   window.clearTimeout(timer);
   if(pending.current===c){if(c.signal.reason!=='view_hidden')setChecked(true);setLoading(false);setRefreshing(false);pending.current=null;}
  }
 }

 async function checkOrder(candidate:Stop[]){
  setOrder(null);setOrderNote('');setOrderGeoapify(false);
  const c=new AbortController();pending.current=c;setOrderBusy(true);
  const timer=window.setTimeout(()=>c.abort('timeout'),50000);
  try{
   let usedGeoapify=false;
   const checkedOrder=await compareStopOrder(stops,candidate,async(from,to)=>{
    const payload=await fetchRoute({origin:from.point,destination:to.point,date,time,mode},c.signal);
    const item:Estimate|undefined=payload?.routes?.[0];
    if(payload?.status!=='ok'||!item?.legs?.length||!item.legs.every(l=>l.geometrySource==='street_network'&&l.legGeometry?.points))return null;
    if(payload.region==='geoapify')usedGeoapify=true;
    return item.totalSeconds;
   });
   if(pending.current!==c||c.signal.reason==='view_hidden')return;
   setOrderGeoapify(usedGeoapify);
   if(checkedOrder.status==='improvement')setOrder({ids:candidate.map(s=>s.id),names:candidate.map(s=>s.title),
    minutes:Math.floor((checkedOrder.original-checkedOrder.suggested)/60)});
   else setOrderNote(checkedOrder.status==='no_improvement'?'This alternative did not save travel time. Your order stays as it is.':'Could not verify every leg. Your order stays as it is.');
  }catch{if(pending.current===c&&c.signal.reason!=='view_hidden')setOrderNote('Could not verify every leg. Your order stays as it is.');}
  finally{window.clearTimeout(timer);if(pending.current===c){setOrderBusy(false);pending.current=null;}}
 }

 async function showRoute(){
  // Synchronous guard also catches multiple clicks before React commits
  // disabled button state.
  if(pending.current)return;
  const retry=mayRecover?dayResults:undefined;
  if(retry){void checkDay(selectedIndex,coverage,retry);return;}
  // Keep recent recovered evidence when the user presses the same action
  // again; a changed route or departure time uses a different key.
  if((recoveryAttempts.current.get(snapshotKey(mode))??0)>Date.now()&&restoreSnapshot(mode))return;
  if(!dock){
   if(canEstimate){if(wholeDayFirst)void checkDay();else if(pair)void check(pair.from,pair.to);}
   return;
  }
  reset();setExpanded(true);
  if((hasPinGaps&&!canCheckKnownConnections)||!pair)return;
  if(totalStops-1>maxDayLegs){setDayNote('Whole-day checks currently support up to 11 stops.');return;}
  let manifest=coverage;
  // A long-lived page can retain a failed deployment's manifest. An explicit
  // road retry must re-check public configuration once, not silently repeat the
  // old verdict. Healthy cached manifests still avoid repeated GETs. This is a
  // non-metered GET only, and does not dispatch a route until coverage is valid.
  if(!manifest||(mode!=='transit'&&(manifest.roadFallbackUnavailable||!supports(manifest)))){
   const control=new AbortController();pending.current=control;setLoadingCoverage(true);setCoverageFailure(null);
   let issue:RouteFailure|null=null;
   manifest=await loadCoverage(control.signal).catch(error=>{issue=error instanceof TypeError?'network_error':error?.name==='TimeoutError'?'timed_out':'unavailable';return null;});
   if(pending.current!==control)return;
   pending.current=null;setLoadingCoverage(false);
   if(control.signal.aborted)return;
   if(manifest)setCoverage(manifest);
   else {setCoverage(null);setCoverageFailure(issue??'unavailable');}
  }
  if(!manifest)return;
  if(wholeDayFirst||!supports(manifest))void checkDay(selectedIndex,manifest);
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
  {([['walk','Walk'],['car','Drive']] as const).map(([value,label])=>
   <ActionButton key={value} variant="filter" type="button" aria-pressed={mode===value}
    onClick={()=>{if(value!==mode){reset();setMode(value);if(!restoreSnapshot(value)&&dock)setExpanded(false);}}}>{label}</ActionButton>)}
 </div>;
 const busy=loadingCoverage||loading||orderBusy||dayBusy;
 const hasDrivingGap=mode==='car'&&dayResults.some(row=>!row.ok&&row.reason==='no_verified_route');
 const drivingServiceIssue=dayQuotaReached||dayResults.some(row=>!row.ok&&['route_rate_limited','configuration_error','network_error','timed_out','unavailable','cancelled'].includes(row.reason));
 const partialDrive=mode==='car'&&Boolean(dayEstimate&&dayEstimate.checked>0&&dayEstimate.checked<dayEstimate.expected);
 const summaryReady=dayEstimate||checked||dayNote||dayBusy||loading||orderBusy;
 const summaryText=dayBusy||loading||orderBusy?'Checking route…':dayEstimate?
  dayEstimate.checked===dayEstimate.expected?
   `${Math.max(1,Math.round(dayEstimate.travelSeconds/60))} min${dayEstimate.distanceMetres===null?'':` · ${(dayEstimate.distanceMetres/1000).toFixed(2)} km`} · travel only · ${dayEstimate.checked}/${dayEstimate.expected} verified`:
   `${dayEstimate.checked} of ${dayEstimate.expected} connections verified${dayQuotaReached?' · daily allowance reached':!dayEstimate.checked&&dayResults.every(row=>!row.ok&&row.reason==='not_covered')?' · coverage unavailable':!dayEstimate.checked?' · review route issue':''}`:
  estimate&&checked?`${Math.max(1,Math.round(estimate.totalSeconds/60))} min${singleDistance===null?'':` · ${(singleDistance/1000).toFixed(2)} km`}`:dayNote||'No verified route — review details';
 const recoveryLabel=mode==='car'?(dayEstimate?.checked?'Check remaining driving routes':'Show available driving routes'):(dayEstimate?.checked?'Check remaining connections':'Check individual connections');
 return <section className="ww-trip-route-check" data-route-visible={visible} data-route-engaged={expanded} aria-label="Travel estimate">
  {dock?<>{heading}{modePicker}</>:toggle}
  {!dock&&!expanded&&<p className="ww-route-open-hint">See the route in your stop order.</p>}
  {(expanded||dock)&&<>
   {!dock&&heading}
   <form className="ww-route-fields" onSubmit={e=>{e.preventDefault();void showRoute();}}>
    {!dock&&modePicker}
    {!dock&&<p className="ww-route-stop-order" aria-label="Stop order">{wholeDayFirst?Array.from({length:totalStops},(_,i)=>i+1).join(' → '):[pair.from.index+1,pair.to.index+1].join(' → ')}</p>}
    {(dock||canEstimate&&(!hasPinGaps||canCheckKnownConnections))&&<ActionButton type="submit" variant="primary" ref={details} disabled={busy||hasPinGaps&&!canCheckKnownConnections}>{mayRecover?recoveryLabel:canCheckKnownConnections?'Check known connections':dock?'Show route':wholeDayFirst?'Check whole day':'Check route'}</ActionButton>}
    {(dock||canEstimate)&&!hiddenStops&&<details className="ww-route-options" onInvalidCapture={event=>{event.currentTarget.open=true;}}>
     <summary>{mode==='transit'?'Departure time · '+time:<><span className="ww-route-prefix">Route </span>options</>}</summary>
     <label>Leave at <input type="time" required value={time} onChange={e=>{reset();setTime(e.target.value);}}/></label>
    </details>}
    {loadingCoverage&&!canEstimate&&<p role="status">Checking route coverage…</p>}
    {expanded&&!canEstimate&&!loadingCoverage&&!dayBusy&&!dayEstimate&&!hiddenStops&&candidates.length<=maxDayLegs&&<div className="ww-route-external">{coverage
     ?<p>{mode==='transit'?'Public transport routing isn’t available for these stops.':dock?modeName+' isn’t covered for these stops.':coverage.regions.length===0?'Real route services aren’t connected to this build.':modeName+' coverage doesn’t include these stops.'}{confirm?' Check '+confirm.authority+' for routes and timetables.':' No verified route is drawn.'}</p>
     :<><p>{coverageFailure==='network_error'?failureText.network_error:coverageFailure==='timed_out'?'Route coverage check timed out. Try again or use external directions.':'Route service temporarily unavailable. Try again or use external directions.'}</p>
      {!dock&&<ActionButton onClick={()=>setCoverageAttempt(a=>a+1)}>Retry coverage</ActionButton>}</>}
     {fallbackLink}
     {confirm&&officialLink}
     {transitFallbackNote}
    </div>}
    {!dayEstimate&&!dayBusy&&!loadingCoverage&&(hiddenStops||exceedsDayLimit||expanded&&!canEstimate)&&externalPairs}
    {!dock&&(!loadingCoverage&&hiddenStops||checked&&!dayEstimate&&!estimate)&&
     <ExternalTripDirections stops={stops} totalStops={totalStops} mode={mode}/>}
    {hasPinGaps&&surface!=='map'&&<p className="ww-route-caption">Confirm each stop's map location to check the whole day.{canCheckKnownConnections?' You can still check the connections with two confirmed locations.':''}</p>}
   </form>
   {surface==='map'&&resultsHost&&summaryReady&&<div className="ww-mobile-route-summary"><span role="status">{summaryText}</span><button type="button" className="ww-control" data-variant="text" aria-controls="ww-route-results" onClick={()=>{const tray=resultTray.current;if(tray){tray.open=true;tray.scrollIntoView({block:'start',behavior:'auto'});tray.querySelector('summary')?.focus({preventScroll:true});}}}>Details ↓</button></div>}
   {((tray)=>(surface==='map'&&resultsHost?createPortal(tray,resultsHost):tray))(<ResultTray hidden={surface==='map'&&!expanded&&!checked&&!dayEstimate&&!dayBusy&&!loading&&!proposed&&!orderBusy&&!dayNote} className={surface==='map'?'ww-route-results-tray ww-panel':undefined} ref={(node:HTMLElement|null)=>{resultTray.current=node instanceof HTMLDetailsElement?node:null;}}>
    {surface==='map'&&<summary onClick={e=>{if(deferDetails&&e.currentTarget.parentElement instanceof HTMLDetailsElement&&e.currentTarget.parentElement.open)requestAnimationFrame(()=>document.querySelector('.ww-mobile-route-summary')?.scrollIntoView({block:'center'}));}}>Route results {dayEstimate?dayEstimate.checked+' / '+dayEstimate.expected+' verified':''}</summary>}
    <div className={surface==='map'?'ww-route-results-content':undefined}>
   {dayBusy&&<p role="status">{hasPinGaps?'Checking connections with confirmed locations…':'Checking the whole day in your stop order…'}</p>}
   {dayNote&&(!resultsHost||surface!=='map'||dayEstimate||estimate)&&<p role="status">{dayNote}</p>}
   {expanded&&!coverage&&!loadingCoverage&&(hiddenStops||exceedsDayLimit)&&coverageFailure&&<p role="status">{failureText[coverageFailure]}</p>}
   {dayEstimate&&<div className="ww-route-estimate-card" role="status">
    <strong>{dayEstimate.checked===dayEstimate.expected?(nativeTransit?'Transit paths for all '+totalStops+' stops':'Route for all '+totalStops+' stops'):dayEstimate.checked>0?(partialDrive?'Some driving directions are ready':'Only part of the day could be verified'):dayQuotaReached?'Daily routing allowance reached':dayResults.some(row=>!row.ok&&row.reason==='route_rate_limited')?'Please wait before checking routes again':dayResults.some(row=>!row.ok&&row.reason==='configuration_error')?'Route configuration unavailable':dayResults.every(row=>!row.ok&&row.reason==='not_covered')?'Routing coverage unavailable for this day':hasDrivingGap&&!drivingServiceIssue?(mayRecover?'We couldn’t map the whole drive':'We couldn’t find driving directions for these stops'):'No route could be verified for the day'}</strong>
    {mayRecover&&(mode!=='car'||noDayRoute)&&<p>{mode==='car'?'Some places may be away from a public road or in a pedestrian-only area. Select Show available driving routes to map the parts we can confirm.':'The whole-day request could not verify every connection. Check individual connections to keep available routes and identify stops that may need a different mode or a confirmed access point.'}</p>}
    {noDayRoute&&<p>{hasDrivingGap&&!drivingServiceIssue?(mayRecover?'':'Try choosing a public road entrance for a park or other pedestrian place, or switch to Walk.') : fallbackReason(dayQuotaReached?'geoapify_daily_limit':dayResults.find(row=>!row.ok)?.reason)} {fallbackLink}</p>}
    {dayEstimate.checked===dayEstimate.expected&&!nativeTransit&&<p>About {Math.max(1,Math.round(dayEstimate.travelSeconds/60))} min total travel, not counting stops{dayEstimate.distanceMetres===null?null:` · ${(dayEstimate.distanceMetres/1000).toFixed(2)} km`}.</p>}
    {nativeTransit&&<p>Transit paths are planning estimates, not verified timetables. Check departures before travelling. {fallbackLink}</p>}
    {mode==='transit'&&!nativeTransit&&!noDayRoute&&<p>Each leg starts no earlier than your previous arrival or planned stop time. Add stop times to allow time for visits. Check current timetables before leaving.</p>}
    {mode==='transit'&&!nativeTransit&&!noDayRoute&&source&&<RouteSource source={source}/>}
    {dayResults.some(row=>row.ok&&row.route.source==='geoapify')&&<GeoapifyAttribution/>}
    {dayQuotaReached&&!noDayRoute&&<><p>{backupLimitText}</p>{fallbackLink}</>}
    {!noDayRoute&&dayEstimate.checked<dayEstimate.expected&&<p>{partialDrive?<>Driving directions are ready for {dayEstimate.checked} of {dayEstimate.expected} connections. The total travel time is still unknown.</>:<>{dayEstimate.checked} of {dayEstimate.expected} legs verified. A full-day travel time isn’t available.</>}</p>}
    {!noDayRoute&&dayEstimate.drawn<dayEstimate.expected&&<p>{partialDrive?<>{dayEstimate.drawn?'We’ve drawn the available roads on your map.':'We couldn’t draw a reliable road yet.'} The missing connections are left blank.{hasDrivingGap&&!drivingServiceIssue?' Try a confirmed road entrance or switch to Walk for the stops below.':''}</>:<>{dayEstimate.drawn?'Only confirmed paths are drawn.':'No complete route line was verified.'} Gaps are not filled with straight lines.</>}</p>}
    {(!noDayRoute||mode==='car'&&hasDrivingGap&&!mayRecover&&!drivingServiceIssue)&&unverified.length>0&&<ul className="ww-route-missing ww-reading-note" aria-label="Unverified connections">
     {unverified.map(({from,to,label})=><li key={routeLegKey(from,to)}>
      <span>{from.title} → {to.title}</span><span>{label}</span>
     </li>)}
    </ul>}
    {dayEstimate.checked<dayEstimate.expected&&confirm&&officialLink}
    {dayEstimate.checked<dayEstimate.expected&&mode==='transit'&&transitFallbackNote}
   </div>}
   {dayEstimate&&<details className="ww-route-options">
    <summary>{mode==='transit'?'Directions and transfers':'Route details'}</summary>
    {noDayRoute&&!(mode==='car'&&hasDrivingGap&&!mayRecover&&!drivingServiceIssue)&&unverified.length>0&&<ul className="ww-route-missing ww-reading-note" aria-label="Unverified connections">{unverified.map(({from,to,label})=><li key={routeLegKey(from,to)}><span>{from.title} → {to.title}</span><span>{label}</span></li>)}</ul>}
    <ol className="ww-route-day-details">
     {candidates.map(({from,to},i)=>{
      const row=dayResults[i];
      return <li key={routeLegKey(from,to)}>
       <strong>{from.index+1}. {from.title} → {to.index+1}. {to.title}</strong>
       {row?.ok?<><p>{mode==='transit'?(row.route.source==='geoapify'?'Estimated · ':<>Search from {row.requestedTime} · </>):null}About {Math.max(1,Math.round(row.route.totalSeconds/60))} min</p>
        <ul>{row.route.legs.map((leg,j)=><li key={j}>{[leg.mode==='WALK'?'Walk':leg.mode==='CAR'?'Drive':leg.mode,leg.route?.shortName||leg.route?.longName].filter(Boolean).join(' ')}{leg.route?': '+leg.from.name+' → '+leg.to.name:''}{leg.transitInstructions?.length?<ul>{leg.transitInstructions.map((step,i)=><li key={i}>{step}</li>)}</ul>:null}</li>)}</ul>
        {row.incomplete&&<p>Some of this leg’s path could not be drawn.</p>}
       </>:<p>{mode==='car'&&mayRecover&&noDayRoute&&row?.reason==='no_verified_route'?'This connection hasn’t been checked on its own yet.':routeFailureText(row?.reason??'unavailable',mode)} <a href={mapsDirections(from.point,to.point,mode)} target="_blank" rel="noopener noreferrer">Check in Google Maps</a></p>}
      </li>;
     })}
    </ol>
    {dayEstimate.drawn<dayEstimate.expected&&(!noDayRoute||mode==='transit'||!wholeExternal?.includesAll)&&<ExternalTripDirections stops={stops} totalStops={totalStops} mode={mode}/>}
   </details>}
   {proposed&&<ActionButton disabled={busy} onClick={()=>void checkOrder(proposed)}>Suggest stop order</ActionButton>}
   {orderBusy&&<p role="status">Comparing travel time…</p>}
   {orderNote&&<p role="status">{orderNote}</p>}
   {(orderNote||order)&&orderGeoapify&&<GeoapifyAttribution/>}
   {order&&<div className="ww-route-estimate-card">
    <strong>Suggested order · about {order.minutes} min less travel</strong>
    <ol>{order.names.map((name,i)=><li key={order.ids[i]}>{name}</li>)}</ol>
    <p>Travel time only. Check opening hours and time at each stop before applying.</p>
    <ActionButton onClick={()=>{requested.current={fromId:pair.from.id,leg:routeLegKey(pair.from,pair.to)};onApplyOrder?.(order.ids);setOrder(null);}}>Apply suggested order</ActionButton>
   </div>}
   {!dock&&canEstimate&&!checked&&!loading&&<p className="ww-route-caption">Planning estimates only. Routes and conditions can change.</p>}
   <div aria-live="polite">
    {loading&&<p className="ww-route-caption">{refreshing?'Stops changed. Rechecking this leg…':'Checking route… This can take a moment.'}</p>}
    {checked&&estimate&&!dayEstimate&&<div className="ww-route-estimate-card" role="status">
     <div className="ww-route-result-top">
      <strong>About {Math.max(1,Math.round(estimate.totalSeconds/60))} min</strong>
      {singleDistance!==null&&<span>{(singleDistance/1000).toFixed(2)} km</span>}
      {arrivalLabel&&(!dayEstimate||mode!=='transit')&&<span>Arrive around {arrivalLabel}</span>}
     </div>
     <p className="ww-route-caption">{mode==='transit'?(estimate.source==='geoapify'?'Transit planning estimate · no verified timetable':'Timetable estimate · not live'):mode==='car'?'Road estimate · no live traffic or taxi pickup':'Walking estimate · not live navigation'}</p>
     {conflict&&<p className="ww-route-conflict"><strong>This estimate arrives after the next planned stop.</strong></p>}
     {missingShape&&<p>Some sections aren’t drawn because their exact path couldn’t be verified.</p>}
     {estimate.source==='geoapify'&&<GeoapifyAttribution/>}
     {mode==='transit'&&estimate.source==='geoapify'&&fallbackLink}
     {mode==='transit'&&officialLink}
     {mode==='transit'&&estimate.source!=='geoapify'&&source&&<RouteSource source={source}/>}
     <details><summary>Steps and transfers</summary><ul>{estimate.legs.map((l,i)=><li key={i}>{[l.mode==='WALK'?'Walk':l.mode==='CAR'?'Drive':l.mode,l.route?.shortName||l.route?.longName].filter(Boolean).join(' ')}{l.route?': '+l.from.name+' → '+l.to.name:''}{l.transitInstructions?.length?<ul>{l.transitInstructions.map((step,i)=><li key={i}>{step}</li>)}</ul>:null}</li>)}</ul></details>
    </div>}
    {checked&&!estimate&&!dayEstimate&&<><p className="ww-route-no-result ww-reading-note" role="status">{fallbackReason(failure)} {fallbackLink} {officialLink}</p>{transitFallbackNote}</>}
    {checked&&!dayEstimate&&<ActionButton onClick={()=>setWarning(estimate?'partial':'unverified')}>Where to verify</ActionButton>}
   </div>
    </div>
   </ResultTray>)}
  </>}
  <dialog ref={dialog} className="ww-route-dialog" aria-labelledby="ww-route-dialog-heading" onClose={()=>{setWarning(null);(details.current??trigger.current)?.focus();}}>
   <span className="ww-route-dialog-tag">Travel estimate</span>
   <h3 id="ww-route-dialog-heading">{warning==='unverified'?'Route could not be confirmed':'Check before you leave'}</h3>
   <p className="ww-route-dialog-leg">{pair.from.title} → {pair.to.title}</p>
   <p>{warning==='unverified'?'WanderWhiz couldn’t verify a route or travel time for this leg. That doesn’t mean there is no service.':'Times are rough planning estimates, not live directions. Some operators, connections or route shapes may be missing.'}</p>
   <p>{mode==='transit'?'Check the operator’s official timetable for your travel date before leaving.':'Check up-to-date directions and local road restrictions before leaving.'}</p>
   <div className="ww-route-links">
    {officialLink}
    <a href={outside} target="_blank" rel="noopener noreferrer">Check directions in Google Maps</a>
   </div>
   <form method="dialog"><ActionButton type="submit" autoFocus>Close</ActionButton></form>
  </dialog>
 </section>;
}
