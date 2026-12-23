import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapContainer, TileLayer, CircleMarker, Tooltip, Popup, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {FiMaximize2,FiMinimize2,FiSearch} from 'react-icons/fi';

type Point = {lat: number; lng: number};
type MarkerPlace = {id: string; name: string; latitude: number; longitude: number; rating: number | null};
interface MapProps {
  target: Point;
  onMove: (point: Point) => void;
  userLocation?: Point | null;
  places: MarkerPlace[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  onSearchArea?: () => void;
  searchingArea?: boolean;
  focusPoint?: Point|null;
  atlas?: boolean;
}
function MapEvents({ target, onMove, interactive,focusPoint }: {target: Point; onMove: (point: Point) => void; interactive: boolean;focusPoint?:Point|null}) {
  const map = useMap();
  useEffect(() => { map.setView([Math.max(-85,Math.min(85,target.lat)),target.lng],14); }, [map,target]);
  useEffect(()=>{if(interactive){map.dragging.enable();map.touchZoom.enable();}else{map.dragging.disable();map.touchZoom.disable();}map.scrollWheelZoom.disable();},[map,interactive]);
  useEffect(()=>{if(focusPoint)map.panTo([focusPoint.lat,focusPoint.lng],{animate:!window.matchMedia('(prefers-reduced-motion: reduce)').matches});},[map,focusPoint]);
  useMapEvents({ moveend() { const p=map.getCenter(); onMove({lat:p.lat,lng:((p.lng+180)%360+360)%360-180}); } });
  useEffect(() => {
    const element=map.getContainer();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer=new ResizeObserver(()=>map.invalidateSize({pan:true,animate:false}));
    observer.observe(element); return ()=>observer.disconnect();
  },[map]);
  return null;
}
export default function Map({target, onMove, userLocation, places, selectedId, onSelect, onSearchArea, searchingArea,focusPoint,atlas=false}: MapProps) {
  const [tileError,setTileError]=useState(false),[interactive,setInteractive]=useState(false);
  const dialogId=useId(),modal=useRef<HTMLDialogElement>(null),expand=useRef<HTMLButtonElement>(null),close=useRef<HTMLButtonElement>(null);
  const [full,setFull]=useState(false);
  const inline=useRef<HTMLDivElement>(null),modalHost=useRef<HTMLDivElement>(null);
  const [surface]=useState(()=>document.createElement('div'));
  useLayoutEffect(()=>{
    surface.className='ww-discovery-map-surface';
    if(full){
      modalHost.current?.appendChild(surface);
      modal.current?.showModal();
      close.current?.focus();
    }else{
      inline.current?.appendChild(surface);
      if(modal.current?.open){modal.current.close();expand.current?.focus();}
    }
  },[full,surface]);
  return <div className="ww-map-frame">
    <div ref={inline} role={full?undefined:'region'} aria-label={full?undefined:'Interactive places map'} hidden={full}/>
    <dialog className="ww-discovery-map-dialog" id={dialogId} ref={modal} aria-label="Interactive places map" onCancel={event=>{event.preventDefault();setFull(false);}}>
      <div className="ww-discovery-map-host" ref={modalHost}/>
    </dialog>
    {createPortal(<><div className="ww-map-controls">{onSearchArea?<button type="button" className="ww-map-btn ww-map-search-area" disabled={searchingArea} onClick={onSearchArea}><FiSearch aria-hidden="true"/> Search this area</button>:<span>{interactive?"Move the map to explore":"Scroll freely, or explore the map"}</span>}<button type="button" className="ww-map-btn ww-map-mode" aria-pressed={interactive} onClick={()=>setInteractive(v=>!v)}>{interactive?"Done exploring":"Move map"}</button>{full?<button type="button" className="ww-map-btn" ref={close} onClick={()=>setFull(false)}><FiMinimize2 aria-hidden="true"/> Close full screen</button>:<button type="button" className="ww-map-btn" aria-haspopup="dialog" aria-controls={dialogId} ref={expand} onClick={()=>setFull(true)}><FiMaximize2 aria-hidden="true"/> Full screen map</button>}{atlas&&tileError&&<p role="status" className="ww-map-status">The map is taking a little longer to load. You can still explore the list.</p>}</div><div className={"ww-map-canvas "+(interactive?"ww-map-unlocked":"ww-map-locked")}>
    <MapContainer center={[target.lat,target.lng]} zoom={14} maxBounds={[[-85,-180],[85,180]]} scrollWheelZoom={false} dragging={false} touchZoom={false} className="h-full w-full" style={{height:'100%',width:'100%',zIndex:0}}>
      <TileLayer url={process.env.REACT_APP_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'} attribution={process.env.REACT_APP_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'} maxZoom={19} eventHandlers={{tileerror:()=>setTileError(true),load:()=>setTileError(false)}}/>
      <MapEvents target={target} onMove={onMove} interactive={interactive} focusPoint={focusPoint}/>
      {userLocation && <CircleMarker center={[userLocation.lat,userLocation.lng]} radius={9} pathOptions={{color:'#fff',fillColor:'#276a65',fillOpacity:1,weight:3}}><Tooltip>Your location</Tooltip></CircleMarker>}
      {places.map((p,index)=><CircleMarker key={p.id} center={[p.latitude,p.longitude]} radius={p.id===selectedId?(atlas?13:11):7} pathOptions={{color:atlas?'#ffffff':p.id===selectedId?'#276a65':'#ffffff',fillColor:p.id===selectedId?'#276a65':'#e57d65',fillOpacity:0.95,weight:atlas&&p.id===selectedId?3:2}} eventHandlers={{click:()=>onSelect(p.id)}}><Tooltip key={atlas&&p.id===selectedId?"focus":"hover"} permanent={atlas&&p.id===selectedId} direction={atlas&&p.id===selectedId?"auto":"top"}>{atlas?String(index+1)+". ":""}{p.name}</Tooltip><Popup><strong>{p.name}</strong><br/>{p.rating===null?'No reviews here yet':`${p.rating} / 5`}</Popup></CircleMarker>)}
    </MapContainer></div>{!atlas&&tileError&&<p role="status" className="ww-map-status">The map is taking a little longer to load. You can still explore the list.</p>}</>,surface)}
  </div>;
}
