import {isPinOutsideTripCity} from '../../utils/itineraryDestination';
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import type {LatLngTuple} from 'leaflet';
import type {DragEvent,ReactNode} from 'react';
import type {EditableActivity} from '../../utils/pipItinerary.mjs';
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import {FiArrowDown,FiArrowUp,FiMapPin} from 'react-icons/fi';
import { coordinate } from '../../utils/mapData.mjs';
import 'leaflet/dist/leaflet.css';
import './itineraryDayMap.css';
import type {RouteLayer} from './TripRouteCheck';
import {routeLegKey} from '../../utils/routeOrder';
const TripRouteCheck=lazy(()=>import('./TripRouteCheck'));

type Stop = {id: string; index: number; point: [number,number]; title: string; time?:string;locked?:boolean};
type View = 'list' | 'map';
type Side = 'before'|'after';
const dropSide=(event: DragEvent<HTMLElement>): Side=>{const box=event.currentTarget.getBoundingClientRect();return event.clientY<box.y+box.height/2?'before':'after';};

function DayViewport({ stops, selectedPoint, view, center }: {stops: Stop[]; selectedPoint?: LatLngTuple; view: View; center: LatLngTuple}) {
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
    else if (stops.length === 1) map.setView(stops[0].point, 15, { animate: false });
    else map.fitBounds(stops.map(stop => stop.point), { padding: [58, 58], maxZoom: 16, animate: false });
  }, [map, stops, view, center]);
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

function MapPanel({ stops, selected, onSelect, view, center, routeDate, cityName, totalStops, onApplyOrder }: {totalStops:number;onApplyOrder?: (ids:string[])=>void;routeDate?:string;cityName:string;stops: Stop[]; selected: string | null; onSelect: (id: string) => void; view: View; center: LatLngTuple}) {
  const [tileError, setTileError] = useState(false);
  const [route,setRoute]=useState<{key:string;layers:RouteLayer[]}|null>(null);
  const key=JSON.stringify([routeDate,cityName]);
  const topology=JSON.stringify([key,totalStops,stops.map(({id,index,point})=>[id,index,point])]);
  const onPaths=useCallback((layers:RouteLayer[])=>setRoute(layers.length?{key:topology,layers}:null),[topology]);
  const validLegs=new Set(stops.flatMap((to,i)=>i>0&&stops[i-1].index+1===to.index?[routeLegKey(stops[i-1],to)]:[]));
  const paths=route?.key===topology?route.layers.flatMap(layer=>validLegs.has(layer.leg)?layer.paths:[]):[];
  const visibleKinds=[...new Set(paths.map(leg=>routeKind(leg.mode)))];
  const routePilot=/(\bTokyo\b|東京|\bMelbourne\b)/i.test(cityName);
  const canCheck=Boolean(routeDate)&&stops.some((stop,i)=>i>0&&stops[i-1].index+1===stop.index);
  return <div className={'ww-route-map-layout'+(canCheck?' ww-route-map-layout-controls':'')}>
    {canCheck&&routeDate&&<Suspense fallback={null}><TripRouteCheck key={key} stops={stops} city={cityName} date={routeDate} totalStops={totalStops} canEstimate={routePilot} onPaths={onPaths} onApplyOrder={onApplyOrder}/></Suspense>}
    <div className="ww-route-map-canvas">
    {tileError && <p className="ww-small" role="status">The basemap could not load. Your stops are still listed.</p>}
    <MapContainer className="ww-itinerary-map" center={center} zoom={stops.length?14:12} scrollWheelZoom={false}>
      <DayViewport center={center} stops={stops} selectedPoint={stops.find(stop => stop.id === selected)?.point} view={view} />
      <TileLayer url={process.env.REACT_APP_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'}
        attribution={process.env.REACT_APP_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}
        eventHandlers={{ tileerror: () => setTileError(true), tileload: () => setTileError(false) }} maxZoom={19} />
      {paths.map((leg,i)=><Polyline key={'route-outline-'+i} positions={leg.points} className="ww-route-line-outline" pathOptions={{color:'#fff',opacity:1,weight:11,interactive:false}}/>)}
      {paths.map((leg,i)=><Polyline key={'route-'+i} positions={leg.points} className={'ww-route-line-'+routeKind(leg.mode)} pathOptions={{color:routeStroke(leg.mode),opacity:1,weight:6,interactive:false}}/>)}
      <StopMarkers stops={stops} selected={selected} onSelect={onSelect}/>
    </MapContainer>
    {visibleKinds.length>0&&<div className="ww-map-route-legend" role="group" aria-label="Route legend">
     {visibleKinds.map(kind=><span key={kind}><i aria-hidden="true" style={{background:routeStyles[kind].color}}/>{routeStyles[kind].label}</span>)}
     <p>Only sections with a known route shape are drawn.</p>
    </div>}
    {!paths.length && stops.length>1 && <p className="ww-map-route-note"><strong>No route drawn.</strong> Numbered pins show your stop order.</p>}
    </div>
  </div>;
}

export default function ItineraryDayMap({items,children,city,destinationName,onReorder,onApplyOrder,lockedStopIds,routeDate,initialView='list'}: {
 items: EditableActivity[];
 city?: {name:string;lat:number;lng:number}|null;
 destinationName?: string;
 children: (item: EditableActivity, showOnMap: () => void) => ReactNode;
 initialView?:View;
 routeDate?:string;
 onApplyOrder?: (ids:string[])=>void;
 lockedStopIds?: ReadonlySet<string>;
 onReorder?: (stopId: string,anchorId: string,side: Side)=>void;
}){
 const [selected,setSelected]=useState<string|null>(null);
 const [view,setView]=useState<View>(initialView);
 const [showOrder,setShowOrder]=useState(false);
 const dragging=useRef<string|null>(null);
 const [drop,setDrop]=useState<{id:string;side:Side}|null>(null);
 const canReorder=Boolean(onReorder&&items.length>1);
 function step(index:number,delta:-1|1,button:HTMLButtonElement){
  const item=items[index],anchor=items[index+delta];
  if(!item||!anchor)return;
  onReorder?.(item.id,anchor.id,delta<0?'before':'after');
  // Sorting may move the actual focused DOM node. Keep it available for the next step.
  window.requestAnimationFrame(()=>{if(button.isConnected){button.focus({preventScroll:true});button.scrollIntoView({block:'nearest'});}});
 }
 function clearDrag(){dragging.current=null;setDrop(null);}
 function dragOver(event:DragEvent<HTMLLIElement>,id:string){
  if(!dragging.current)return;
  if(dragging.current===id){setDrop(null);return;}
  event.preventDefault();
  event.dataTransfer.dropEffect='move';
  const side=dropSide(event);
  setDrop(current=>current?.id===id&&current.side===side?current:{id,side});
 }
 function dropOn(event:DragEvent<HTMLLIElement>,id:string){
  const from=dragging.current;
  if(!from)return;
  event.preventDefault();
  const side=dropSide(event);
  clearDrag();
  if(from!==id)onReorder?.(from,id,side);
 }

 const [mobile,setMobile]=useState(()=>window.matchMedia('(max-width: 700px)').matches);
 useEffect(()=>{
  const query=window.matchMedia('(max-width: 700px)');
  const change=()=>setMobile(query.matches);
  change();query.addEventListener('change',change);
  return ()=>query.removeEventListener('change',change);
 },[]);
 const stops=useMemo(()=>items.flatMap<Stop>((item,index)=>{
  if(isPinOutsideTripCity(city,item.place))return [];
  const point=coordinate(item.place?.latitude,item.place?.longitude);
  return point?[{id:item.id,index,point:[point.lat,point.lng],title:item.place?.name??item.title,time:item.time,locked:Boolean(item.eventListing||lockedStopIds?.has(item.id))}]:[];
 }),[items,city,lockedStopIds]);
 const lat=city?.lat,lng=city?.lng;
 const fallbackCenter=useMemo<LatLngTuple|null>(()=>{
  const point=coordinate(lat,lng);return point?[point.lat,point.lng]:null;
 },[lat,lng]);
 const center=stops[0]?.point??fallbackCenter;
 const selectedStop=stops.find(stop=>stop.id===selected);
 function selectStop(id: string){
  setSelected(id);
  // A marker is paired to the list row even when the desktop list is scrolled.
  if(!mobile){
   const list=document.getElementById('ww-trip-stop-list');
   const row=document.getElementById('ww-trip-stop-'+id);
   if(list&&row){
    const y=row.getBoundingClientRect().top-list.getBoundingClientRect().top+list.scrollTop;
    if(y<list.scrollTop||y+row.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTo({top:y,behavior:'auto'});
   }
  }
 }
 return <>
  <div className="ww-itinerary-view-toggle" aria-label="Day view">
   <button type="button" aria-pressed={view==='list'} onClick={()=>setView('list')}>List</button>
   <button type="button" aria-pressed={view==='map'} onClick={()=>setView('map')}>Map</button>
  </div>
  <div className={'ww-itinerary-workspace ww-itinerary-show-'+view}>
   <section className="ww-itinerary-list-pane" aria-label="Schedule">
    <div className="ww-itinerary-pane-title"><h3>Schedule</h3><span>{items.length} {items.length===1?'stop':'stops'}</span>
     {canReorder&&<button type="button" className="ww-secondary ww-order-toggle" aria-pressed={showOrder} aria-controls="ww-trip-stop-list" onClick={()=>setShowOrder(current=>!current)}>{showOrder?'Done reordering':'Reorder stops'}</button>}
    </div>
    {!items.length&&<p className="ww-itinerary-empty">No stops planned. Leave this day open or use <strong>Add stop</strong> to make a plan.</p>}
    <ol id="ww-trip-stop-list" className="ww-itinerary-stops" aria-label="Stops for this day" tabIndex={items.length?0:undefined}>
     {items.map((item,index)=><li id={'ww-trip-stop-'+item.id} key={item.id}
      className={[selected===item.id?'ww-active-itinerary-stop':'',drop?.id===item.id?'ww-itinerary-drop-'+drop.side:''].filter(Boolean).join(' ')}
      onDragOver={event=>dragOver(event,item.id)} onDrop={event=>dropOn(event,item.id)}>
      <div className="ww-itinerary-index-area">
       <span className="ww-itinerary-index" aria-hidden="true">{index+1}</span>
       {canReorder&&<button type="button" className="ww-secondary ww-itinerary-grip" draggable aria-label={'Drag '+item.title+' to reorder'}
        title="Drag to reorder, or press the Up or Down arrow key"
        onDragStart={event=>{dragging.current=item.id;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain','itinerary-stop');}}
        onDragEnd={clearDrag}
        onKeyDown={event=>{if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();step(index,event.key==='ArrowUp'?-1:1,event.currentTarget);}}}>
        <span aria-hidden="true">⠿</span>
       </button>}
      </div>
      {children(item,()=>{selectStop(item.id);setView('map');})}
      {showOrder&&canReorder&&<div className="ww-itinerary-order-controls" role="group" aria-label={'Reorder '+item.title}>
       <button type="button" className="ww-secondary" aria-label={'Move '+item.title+' up'} aria-disabled={index===0} onClick={event=>step(index,-1,event.currentTarget)}><FiArrowUp aria-hidden="true"/> Move up</button>
       <button type="button" className="ww-secondary" aria-label={'Move '+item.title+' down'} aria-disabled={index===items.length-1} onClick={event=>step(index,1,event.currentTarget)}><FiArrowDown aria-hidden="true"/> Move down</button>
      </div>}
     </li>)}
    </ol>
   </section>
   <section className="ww-itinerary-map-pane ww-route-map-pane" aria-label="Map of this day's confirmed stops">
    <div className="ww-itinerary-pane-title"><h3>Map</h3><span>{stops.length} pinned</span></div>
    {(!mobile||view==='map')&&(center?<><MapPanel totalStops={items.length} onApplyOrder={stops.length===items.length?onApplyOrder:undefined} routeDate={routeDate} cityName={destinationName?.trim()||city?.name||''} center={center} stops={stops} selected={selected} onSelect={selectStop} view={view}/>
     {!stops.length&&<div className="ww-itinerary-unpinned-note"><h4>No stops pinned yet</h4><p>Showing the {city?.name} city map. Your unpinned stops stay in the schedule.</p></div>}
    </>:<div className="ww-itinerary-map-empty"><FiMapPin aria-hidden="true"/><h3>No stops pinned yet</h3>
     <p>Choose a destination city to see its map. Unpinned stops stay in your schedule.</p></div>)}
    {selectedStop&&<p className="ww-small ww-itinerary-selected-stop" role="status">Stop {selectedStop.index+1}: {selectedStop.title}</p>}
   </section>
  </div>
 </>;
}
