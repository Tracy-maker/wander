import type {TransportLocation} from '../../utils/officialTransport';
import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import L from 'leaflet';
import {FiMaximize2,FiMinimize2} from 'react-icons/fi';
import type {LatLngTuple} from 'leaflet';
import {MapContainer,Marker,Polyline,TileLayer,Tooltip,useMap} from 'react-leaflet';
import type {RoutePath,RouteLayer} from './TripRouteCheck';
import {routeLegKey} from '../../utils/routeOrder';
import ExternalTripDirections from './ExternalTripDirections';

const TripRouteCheck=lazy(()=>import('./TripRouteCheck'));

export type Stop = {id: string; index: number; point: [number,number]; title: string; time?:string;locked?:boolean};
export type View = 'list' | 'map';

function DayViewport({ stops, selectedPoint, view, center, routePoints }: {stops: Stop[]; selectedPoint?: LatLngTuple; view: View; center: LatLngTuple; routePoints:LatLngTuple[]}) {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const resize = () => map.invalidateSize({ pan: false });
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    return () => observer?.disconnect();
  }, [map]);
  useEffect(() => {
    map.invalidateSize({ pan: false });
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
  }, [map, stops, view, center, routePoints]);
  useEffect(() => {
    if (selectedPoint && map.getSize().x && !map.getBounds().pad(-.12).contains(selectedPoint)) {
      map.panTo(selectedPoint, { animate: false });
    }
  }, [map, selectedPoint]);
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

const routeStyles={
 walk:{label:'Walk',color:'#9a3200'},
 transit:{label:'Public transport',color:'#6d28a8'},
 drive:{label:'Drive',color:'#064fa1'},
};
const routeKind=(mode:string):keyof typeof routeStyles=>mode==='WALK'?'walk':mode==='CAR'?'drive':'transit';
const routeStroke=(mode:string)=>routeStyles[routeKind(mode)].color;

export default function ItineraryMapCanvas({ stops, selected, onSelect, view, center, routeDate, cityName, transportLocation, totalStops, onApplyOrder, comparisonPaths, active=true, routeDock=false,routeBlocked=false,pinsOnly=false,routeSurface }: {routeSurface?:string;pinsOnly?:boolean;routeBlocked?:boolean;routeDock?:boolean;active?:boolean;comparisonPaths?:RoutePath[];totalStops:number;onApplyOrder?: (ids:string[])=>void;routeDate?:string;cityName:string;transportLocation?:TransportLocation;stops: Stop[]; selected: string | null; onSelect: (id: string) => void; view: View; center: LatLngTuple}) {
  const [tileError, setTileError] = useState(false);
  const [expandedMap,setExpandedMap]=useState(false);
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
    <MapContainer className="ww-itinerary-map" center={center} zoom={stops.length?14:12} scrollWheelZoom={false}>
      <DayViewport center={center} stops={stops} selectedPoint={stops.find(stop => stop.id === selected)?.point} view={view} routePoints={routePoints}/>
      <TileLayer url={process.env.REACT_APP_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'}
        attribution={process.env.REACT_APP_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}
        eventHandlers={{ tileerror: () => setTileError(true), tileload: () => setTileError(false) }} maxZoom={19} />
      {paths.map((leg,i)=><Polyline key={'route-outline-'+i} positions={leg.points} className="ww-route-line-outline" pathOptions={{color:'#fff',opacity:1,weight:11,interactive:false}}/>)}
      {paths.map((leg,i)=><Polyline key={'route-'+i} positions={leg.points} className={'ww-route-line-'+routeKind(leg.mode)} pathOptions={{color:routeStroke(leg.mode),opacity:1,weight:6,interactive:false}}/>)}
      <StopMarkers stops={stops} selected={selected} onSelect={onSelect}/>
    </MapContainer>
  );
  const routeControls=routeBlocked?<div className="ww-route-dock-empty" role="status"><h4>Day route</h4><p>Choose which accommodation to use, or turn off the hotel endpoints, before checking this route.</p></div>:!comparisonPaths&&canCheck&&routeDate
   ? <Suspense fallback={routeDock?<p className="ww-route-dock-empty" role="status">Opening route planner…</p>:null}>
      <TripRouteCheck key={key} active={active} dock={routeDock} surface={routeSurface} stops={stops} city={cityName} transportLocation={transportLocation??{name:cityName,point:[center[0],center[1]]}} date={routeDate} totalStops={totalStops} onPaths={onPaths} onApplyOrder={onApplyOrder}/>
     </Suspense>
   : routeDock?<div className="ww-route-dock-empty"><h4>Day route</h4><p>Confirm map locations for two consecutive stops in Day to plan a route.</p><ExternalTripDirections stops={stops} totalStops={totalStops} mode="transit"/></div>:null;
  return <div className={'ww-route-map-layout'+(routeDock?' ww-route-map-docked':'')}>
    {routeDock&&<div className="ww-route-dock">{routeControls}</div>}
    <div className="ww-route-map-canvas">
     <div className="ww-myplan-map-surface">
      {!expandedMap&&mapSurface()}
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
    {!routeDock&&routeControls}
  </div>;
}
