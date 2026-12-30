import {type TransportLocation} from '../../utils/officialTransport';
import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import L from 'leaflet';
import {FiMaximize2,FiMinimize2,FiMapPin} from 'react-icons/fi';
import type {LatLngTuple} from 'leaflet';
import {MapContainer,Marker,Polyline,Popup,TileLayer,Tooltip,useMap} from 'react-leaflet';
import type {RoutePath,RouteLayer} from './TripRouteCheck';
import {routeLegKey} from '../../utils/routeOrder';
import ExternalTripDirections from './ExternalTripDirections';

const TripRouteCheck=lazy(()=>import('./TripRouteCheck'));

export type Stop = {id: string; index: number; point: [number,number]; title: string; time?:string;locked?:boolean};
export type View = 'list' | 'map';

type PinsCamera={key:string;center:LatLngTuple;zoom:number};
type CameraView={center:LatLngTuple;zoom:number};
export type ComparisonMapCamera={center:LatLngTuple;points:LatLngTuple[];view:CameraView|null;listeners:Set<(view:CameraView)=>void>};
/** A read-only camera shared between both real maps. Also survives mobile
 * switching and the canvas's existing full-screen dialog. */
export function comparisonMapCamera(center:LatLngTuple,points:LatLngTuple[]):ComparisonMapCamera{
 return {center,points,view:null,listeners:new Set()};
}
function ComparisonViewport({camera}:{camera:ComparisonMapCamera}){
 const map=useMap();
 useEffect(()=>{
  let syncing=false;
  const view=():CameraView=>{const c=map.getCenter();return {center:[c.lat,c.lng],zoom:map.getZoom()};};
  const apply=(next:CameraView)=>{
   if(!map.getContainer().clientWidth||!map.getContainer().clientHeight)return;
   const c=map.getCenter();
   if(Math.abs(c.lat-next.center[0])<1e-8&&Math.abs(c.lng-next.center[1])<1e-8&&map.getZoom()===next.zoom)return;
   syncing=true;
   try{map.setView(next.center,next.zoom,{animate:false});}finally{syncing=false;}
  };
  const broadcast=()=>{if(syncing||!map.getContainer().clientWidth||!map.getContainer().clientHeight)return;camera.view=view();for(const listener of camera.listeners)if(listener!==apply)listener(camera.view);};
  const resize=()=>{
   if(!map.getContainer().clientWidth||!map.getContainer().clientHeight)return;
   syncing=true;
   try{
    map.invalidateSize({pan:false,debounceMoveend:false});
    if(camera.view)apply(camera.view);
    else{
     if(camera.points.length>1)map.fitBounds(camera.points,{padding:[36,36],maxZoom:16,animate:false});
     else map.setView(camera.points[0]??camera.center,camera.points.length?15:12,{animate:false});
     camera.view=view();for(const listener of camera.listeners)if(listener!==apply)listener(camera.view);
    }
   }finally{syncing=false;}
  };
  resize();camera.listeners.add(apply);
  map.on('moveend zoomend',broadcast);
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;
  observer?.observe(map.getContainer());
  return()=>{camera.listeners.delete(apply);map.off('moveend zoomend',broadcast);observer?.disconnect();};
 },[map,camera]);
 return null;
}

function DayViewport({ stops, selectedPoint, view, center, routePoints, pinsCamera, pinsReset,fitReset }: {stops: Stop[]; selectedPoint?: LatLngTuple; view: View; center: LatLngTuple; routePoints:LatLngTuple[];pinsCamera?:React.MutableRefObject<PinsCamera|null>;pinsReset?:number;fitReset?:number}) {
  const map = useMap();
  const fitted=useRef<string|null>(null);
  const pinKey=pinsCamera?JSON.stringify([pinsReset,stops.length?null:center,stops.map(stop=>[stop.id,stop.point] as const).sort((a,b)=>a[0].localeCompare(b[0]))]):null;
  useEffect(()=>{
   if(!pinsCamera||pinKey===null)return;
   const remember=()=>{if(fitted.current===pinKey){const c=map.getCenter();pinsCamera.current={key:pinKey,center:[c.lat,c.lng],zoom:map.getZoom()};}};
   map.on('moveend zoomend',remember);return()=>{map.off('moveend zoomend',remember);};
  },[map,pinsCamera,pinKey]);
  useEffect(() => {
    const container = map.getContainer();
    const resize = () => map.invalidateSize({ pan: false });
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    return () => observer?.disconnect();
  }, [map]);
  useEffect(() => {
    // A favorite index must not refit because unrelated data refreshed or
    // the list scrolled. Only a real pin-set change or explicit Fit action
    // changes its camera; preserve zoom/center when switching full screen.
    if(pinsCamera&&pinKey!==null){
     if(fitted.current===pinKey)return;
     const previous=pinsCamera.current;
     fitted.current=pinKey;
     map.invalidateSize({pan:false});
     if(previous?.key===pinKey){map.setView(previous.center,previous.zoom,{animate:false});return;}
    }else map.invalidateSize({ pan: false });
    if (!stops.length) map.setView(center, 12, { animate: false });
    else if (stops.length === 1 && !routePoints.length) map.setView(stops[0].point, 15, { animate: false });
    else {
      const inline=map.getContainer().closest('.ww-route-map-docked');
      const dock=inline?.querySelector<HTMLElement>('.ww-route-dock');
      const day=inline?.closest('.ww-fieldnotes-day');
      const list=day?.querySelector<HTMLElement>('.ww-itinerary-list-pane:not([hidden])');
      const overlay=Boolean(dock&&getComputedStyle(dock).position==='absolute');
      const left=overlay&&day?Math.min(dock!.offsetWidth+60,map.getSize().x*.35):0;
      const right=overlay?Math.min((day?list?.offsetWidth??0:dock!.offsetWidth)+18,map.getSize().x*.35):0;
      map.fitBounds([...stops.map(stop => stop.point),...routePoints], { paddingTopLeft:[38+left,38],paddingBottomRight:[38+right,38],maxZoom:16,animate:false });
    }
    if(pinsCamera&&pinKey!==null){const c=map.getCenter();pinsCamera.current={key:pinKey,center:[c.lat,c.lng],zoom:map.getZoom()};}
  }, [map, stops, view, center, routePoints,pinsCamera,pinKey,fitReset]);
  useEffect(() => {
    if (!pinsCamera && selectedPoint && map.getSize().x) {
      map.panTo(selectedPoint, { animate: false });
    }
  }, [map, selectedPoint,pinsCamera]);
  return null;
}

class ItineraryPin extends L.DivIcon {
 constructor(options:L.DivIconOptions,private readonly label:string){super(options);}
 createIcon(previous?:HTMLElement){
  const icon=super.createIcon(previous);
  icon.setAttribute('aria-label',this.label);
  return icon;
 }
}

function StopMarkers({stops,selected,onSelect}: {stops:Stop[];selected:string|null;onSelect:(id:string)=>void}){
 const map=useMap(),[zoom,setZoom]=useState(()=>map.getZoom());
 useEffect(()=>{
  const refresh=()=>setZoom(map.getZoom());
  map.on('zoomend',refresh);refresh();
  return ()=>{map.off('zoomend',refresh);};
 },[map]);
 const offsets=useMemo(()=>{
  const used:L.Point[]=[];
  return stops.map(stop=>{
   const point=map.project(stop.point,zoom);
   let offset=L.point(0,0);
   const fits=(candidate:L.Point)=>used.every(other=>candidate.distanceTo(other)>=35);
   if(!fits(point)){
    outer:for(let r=1;r<=stops.length;r++){
     for(let angle=0;angle<8;angle++){
      const theta=(-Math.PI/2)+(angle*Math.PI/4);
      const next=L.point(Math.round(Math.cos(theta)*r*36),Math.round(Math.sin(theta)*r*36));
      if(fits(point.add(next))){offset=next;break outer;}
     }
    }
   }
   used.push(point.add(offset));
   return offset;
  });
 },[map,stops,zoom]);
 return <>{stops.map(({id,index,point,title},i)=>{
  const active=id===selected,offset=offsets[i];
  return <Marker key={id+':'+index} position={point} title={(index+1)+' · '+title} alt={'Stop '+(index+1)+': '+title}
   zIndexOffset={active?1000:0}
   icon={new ItineraryPin({className:'ww-itinerary-pin'+(active?' ww-itinerary-pin-active':''),html:String(index+1),iconSize:[32,32],iconAnchor:[16-offset.x,16-offset.y]},'Stop '+(index+1)+': '+title)}
   eventHandlers={{click:()=>onSelect(id)}}>
   <Tooltip direction="top" offset={[offset.x,offset.y-14]}>{title}</Tooltip>
  </Marker>;
 })}</>;
}

// Dense favorites are a geographic index, not a route. A cluster uses a real
// representative pin and lists each place; never shift individual icons into
// the ocean merely to avoid overlap at world/regional zoom.
function PlacePins({stops,selected,onSelect}:{stops:Stop[];selected:string|null;onSelect:(id:string)=>void}){
 const map=useMap(),[zoom,setZoom]=useState(()=>map.getZoom());
 useEffect(()=>{const read=()=>setZoom(map.getZoom());map.on('zoomend',read);read();return()=>{map.off('zoomend',read);};},[map]);
 const groups=useMemo(()=>{
  const result:{point:L.Point;stops:Stop[]}[]=[];
  for(const stop of stops){const p=map.project(stop.point,zoom);const group=result.find(g=>g.point.distanceTo(p)<35);
   if(group)group.stops.push(stop);else result.push({point:p,stops:[stop]});}
  return result.map(group=>group.stops);
 },[map,stops,zoom]);
 return <>{groups.map(group=>{
  const first=group[0],isGroup=group.length>1,active=group.some(stop=>stop.id===selected);
  const label=isGroup?`${group.length} nearby saved places`:first.title;
  return <Marker key={first.id} position={first.point} title={label} alt={label} zIndexOffset={active?1000:0}
   icon={new ItineraryPin({className:'ww-itinerary-pin'+(active?' ww-itinerary-pin-active':''),html:isGroup?String(group.length):'•',iconSize:[32,32],iconAnchor:[16,16]},label)}
   eventHandlers={isGroup?undefined:{click:()=>onSelect(first.id)}}>
   <Tooltip direction="top">{label}</Tooltip>
   {isGroup&&<Popup maxHeight={230} maxWidth={230} autoPanPadding={[16,16]}><strong>{label}</strong><ul>{group.map(stop=><li key={stop.id}><button type="button" className="ww-secondary" onClick={()=>{onSelect(stop.id);map.closePopup();}}>{stop.title}</button></li>)}</ul><button type="button" className="ww-secondary" onClick={()=>{map.closePopup();map.fitBounds(group.map(stop=>stop.point),{padding:[38,38],maxZoom:17,animate:false});}}>Zoom to these places</button></Popup>}
  </Marker>;
 })}</>;
}

const routeStyles={
 walk:{label:'Walk',color:'#9a3200'},
 transit:{label:'Public transport',color:'#6d28a8'},
 drive:{label:'Drive',color:'#064fa1'},
};
const routeKind=(mode:string):keyof typeof routeStyles=>mode==='WALK'?'walk':mode==='CAR'?'drive':'transit';
const routeStroke=(mode:string)=>routeStyles[routeKind(mode)].color;

export default function ItineraryMapCanvas({ stops, selected, onSelect, onClearSelection,view, center, routeDate, cityName, transportLocation, totalStops, onApplyOrder, comparisonPaths, active=true, routeDock=false,routeBlocked=false,pinsOnly=false,pinsReset,routeSurface,routeMobile=false,comparisonCamera,toolbarHost }: {toolbarHost?:HTMLElement|null;comparisonCamera?:ComparisonMapCamera;routeSurface?:string;routeMobile?:boolean;pinsOnly?:boolean;pinsReset?:number;routeBlocked?:boolean;routeDock?:boolean;active?:boolean;comparisonPaths?:RoutePath[];totalStops:number;onApplyOrder?: (ids:string[])=>void;routeDate?:string;cityName:string;transportLocation?:TransportLocation;stops: Stop[]; selected: string | null; onSelect: (id: string) => void; onClearSelection?:()=>void; view: View; center: LatLngTuple}) {
  const [tileError, setTileError] = useState(false);
  const [expandedMap,setExpandedMap]=useState(false);
  const [resultsHost,setResultsHost]=useState<HTMLDivElement|null>(null);
  const [fitReset,setFitReset]=useState(0);
  const pinsCamera=useRef<PinsCamera|null>(null);
  const fullDialog=useRef<HTMLDialogElement>(null);
  const expandButton=useRef<HTMLButtonElement>(null);
  const [route,setRoute]=useState<{key:string;layers:RouteLayer[]}|null>(null);
  const key=JSON.stringify([routeDate,cityName]);
  const topology=JSON.stringify([key,totalStops,stops.map(({id,index,point,time,locked})=>[id,index,point,time??'',locked===true])]);
  const onPaths=useCallback((layers:RouteLayer[])=>setRoute(layers.length?{key:topology,layers}:null),[topology]);
  const paths=useMemo(()=>{
   if(comparisonPaths)return comparisonPaths;
   if(routeBlocked)return [];
   const validLegs=new Set(stops.flatMap((to,i)=>i>0&&stops[i-1].index+1===to.index?[routeLegKey(stops[i-1],to)]:[]));
   return route?.key===topology?route.layers.flatMap(layer=>validLegs.has(layer.leg)?layer.paths:[]):[];
  },[comparisonPaths,route,stops,topology,routeBlocked]);
  const routePoints=useMemo(()=>paths.flatMap(path=>path.points),[paths]);
  const visibleKinds=[...new Set(paths.map(leg=>routeKind(leg.mode)))];
  const canCheck=Boolean(routeDate)&&stops.some((stop,i)=>i>0&&stops[i-1].index+1===stop.index);
  const mapSurface=()=>(
    <MapContainer className="ww-itinerary-map" center={center} zoom={stops.length?14:12} scrollWheelZoom={false} fadeAnimation={!comparisonCamera}>
      {comparisonCamera?<ComparisonViewport camera={comparisonCamera}/>:<DayViewport center={center} stops={stops} selectedPoint={stops.find(stop => stop.id === selected)?.point} view={view} routePoints={routePoints} pinsCamera={pinsOnly?pinsCamera:undefined} pinsReset={pinsReset} fitReset={fitReset}/>}
      <TileLayer url={process.env.REACT_APP_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'}
        attribution={process.env.REACT_APP_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}
        eventHandlers={{ tileerror: () => setTileError(true), tileload: () => setTileError(false) }} maxZoom={19} />
      {paths.map((leg,i)=><Polyline key={'route-outline-'+i} positions={leg.points} className="ww-route-line-outline" pathOptions={{color:'#fff',opacity:1,weight:11,interactive:false}}/>)}
      {paths.map((leg,i)=><Polyline key={'route-'+i} positions={leg.points} className={'ww-route-line-'+routeKind(leg.mode)} pathOptions={{color:routeStroke(leg.mode),opacity:1,weight:6,interactive:false}}/>)}
      {pinsOnly?<PlacePins stops={stops} selected={selected} onSelect={onSelect}/>:<StopMarkers stops={stops} selected={selected} onSelect={onSelect}/>}
    </MapContainer>
  );
  const routeControls=routeBlocked?<div className="ww-route-dock-empty" role="status"><h4>Day route</h4><p>Choose which accommodation to use, or turn off the hotel endpoints, before checking this route.</p></div>:!comparisonPaths&&canCheck&&routeDate
   ? <Suspense fallback={routeDock?<p className="ww-route-dock-empty" role="status">Opening route planner…</p>:null}>
      <TripRouteCheck key={key} active={active} dock={routeDock} surface={routeSurface} resultsHost={routeSurface==='map'?resultsHost:null} deferDetails={routeMobile} stops={stops} city={cityName} transportLocation={transportLocation??{name:cityName,point:[center[0],center[1]]}} date={routeDate} totalStops={totalStops} onPaths={onPaths} onApplyOrder={onApplyOrder}/>
     </Suspense>
   : routeDock?<div className="ww-route-dock-empty"><h4>Day route</h4><p>Confirm map locations for two consecutive stops in My Itinerary to plan a route.</p><ExternalTripDirections stops={stops} totalStops={totalStops} mode="walk"/></div>:null;
  return <div className={'ww-route-map-layout'+(routeDock?' ww-route-map-docked':'')}>
    {routeDock&&(toolbarHost?createPortal(<div className="ww-route-dock">{routeControls}</div>,toolbarHost):<div className="ww-route-dock">{routeControls}</div>)}
    <div className="ww-route-map-canvas">
     <div className="ww-myplan-map-surface">
      {!expandedMap&&mapSurface()}
      {routeDock&&onClearSelection&&<button type="button" className="ww-secondary ww-map-expand ww-map-fit" onClick={()=>{onClearSelection();setFitReset(n=>n+1);}}><FiMapPin aria-hidden="true"/> All stops</button>}
      <button type="button" className="ww-secondary ww-map-expand" ref={expandButton} aria-haspopup="dialog" onClick={()=>{
       fullDialog.current?.showModal();setExpandedMap(true);
      }}><FiMaximize2 aria-hidden="true"/> Full screen</button>
     </div>
     {tileError&&<p className="ww-small" role="status">The basemap could not load. Your stops are still listed.</p>}
     <dialog ref={fullDialog} className="ww-myplan-full-map" aria-label="Full-screen itinerary map" onClose={()=>{
      setExpandedMap(false);window.requestAnimationFrame(()=>expandButton.current?.focus());
     }}>
      <div className="ww-full-map-bar"><h3>Map</h3><button type="button" className="ww-secondary" autoFocus onClick={()=>fullDialog.current?.close()}><FiMinimize2 aria-hidden="true"/> Close full screen</button></div>
      {expandedMap&&mapSurface()}
     </dialog>
    {visibleKinds.length>0&&<div className="ww-map-route-legend" role="group" aria-label="Route legend">
     {visibleKinds.map(kind=><span key={kind}><i aria-hidden="true" style={{background:routeStyles[kind].color}}/>{routeStyles[kind].label}</span>)}
     <p>Only sections with a known route shape are drawn.</p>
    </div>}
    {!pinsOnly&&!paths.length && stops.length>1 && <p className="ww-map-route-note">Numbered pins show your stop order. Verified paths appear here after a route check.</p>}
    </div>
    {routeSurface==='map'&&<div id="ww-route-results" className="ww-route-results-host" ref={setResultsHost}/>}
    {!routeDock&&routeControls}
  </div>;
}
