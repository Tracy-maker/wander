import React, { useEffect, useId, useRef, useState } from 'react';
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
}
function MapEvents({ target, onMove, interactive }: {target: Point; onMove: (point: Point) => void; interactive: boolean}) {
  const map = useMap();
  useEffect(() => { map.setView([Math.max(-85,Math.min(85,target.lat)),target.lng],14); }, [map,target]);
  useEffect(()=>{if(interactive){map.dragging.enable();map.touchZoom.enable();}else{map.dragging.disable();map.touchZoom.disable();}map.scrollWheelZoom.disable();},[map,interactive]);
  useMapEvents({ moveend() { const p=map.getCenter(); onMove({lat:p.lat,lng:((p.lng+180)%360+360)%360-180}); } });
  useEffect(() => {
    const element=map.getContainer();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer=new ResizeObserver(()=>map.invalidateSize({pan:true,animate:false}));
    observer.observe(element); return ()=>observer.disconnect();
  },[map]);
  return null;
}
export default function Map({target, onMove, userLocation, places, selectedId, onSelect, onSearchArea, searchingArea}: MapProps) {
  const [tileError,setTileError]=useState(false),[interactive,setInteractive]=useState(false);
  const dialogId=useId(),modal=useRef<HTMLDialogElement>(null),expand=useRef<HTMLButtonElement>(null),close=useRef<HTMLButtonElement>(null);
  const [full,setFull]=useState(false);
  useEffect(()=>{modal.current?.show();},[]);
  useEffect(()=>{if(full)close.current?.focus();},[full]);
  const showFull=()=>{
    const dialog=modal.current;if(!dialog||dialog.matches(':modal'))return;
    // Keep the same Leaflet instance and preserve its view, filters and selected marker.
    dialog.removeAttribute('open');
    dialog.showModal();
    setFull(true);
  };
  const leaveFull=()=>{
    const dialog=modal.current;if(!dialog||!dialog.matches(':modal'))return;
    dialog.close();dialog.show();setFull(false);
    requestAnimationFrame(()=>expand.current?.focus());
  };
  return <div className="ww-map-frame"><dialog className="ww-discovery-map-dialog" id={dialogId} ref={modal} aria-label="Interactive places map" onCancel={event=>{event.preventDefault();leaveFull();}}><div className="ww-map-controls">{onSearchArea?<button type="button" className="ww-map-btn ww-map-search-area" disabled={searchingArea} onClick={onSearchArea}><FiSearch aria-hidden="true"/> Search this area</button>:<span>{interactive?"Move the map to explore":"Scroll freely, or explore the map"}</span>}<button type="button" className="ww-map-btn ww-map-mode" aria-pressed={interactive} onClick={()=>setInteractive(v=>!v)}>{interactive?"Done exploring":"Move map"}</button>{full?<button type="button" className="ww-map-btn" ref={close} onClick={leaveFull}><FiMinimize2 aria-hidden="true"/> Close full screen</button>:<button type="button" className="ww-map-btn" aria-haspopup="dialog" aria-controls={dialogId} ref={expand} onClick={showFull}><FiMaximize2 aria-hidden="true"/> Full screen map</button>}</div><div className={"ww-map-canvas "+(interactive?"ww-map-unlocked":"ww-map-locked")}>
    <MapContainer center={[target.lat,target.lng]} zoom={14} maxBounds={[[-85,-180],[85,180]]} scrollWheelZoom={false} dragging={false} touchZoom={false} className="h-full w-full" style={{height:'100%',width:'100%',zIndex:0}}>
      <TileLayer url={process.env.REACT_APP_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'} attribution={process.env.REACT_APP_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'} maxZoom={19} eventHandlers={{tileerror:()=>setTileError(true),load:()=>setTileError(false)}}/>
      <MapEvents target={target} onMove={onMove} interactive={interactive}/>
      {userLocation && <CircleMarker center={[userLocation.lat,userLocation.lng]} radius={9} pathOptions={{color:'#fff',fillColor:'#276a65',fillOpacity:1,weight:3}}><Tooltip>Your location</Tooltip></CircleMarker>}
      {places.map(p=><CircleMarker key={p.id} center={[p.latitude,p.longitude]} radius={p.id===selectedId?11:7} pathOptions={{color:p.id===selectedId?'#276a65':'#ffffff',fillColor:p.id===selectedId?'#276a65':'#e57d65',fillOpacity:0.95,weight:2}} eventHandlers={{click:()=>onSelect(p.id)}}><Tooltip>{p.name}</Tooltip><Popup><strong>{p.name}</strong><br/>{p.rating===null?'No reviews here yet':`${p.rating} / 5`}</Popup></CircleMarker>)}
    </MapContainer></div>{tileError&&<p role="status" className="ww-map-status">The map is taking a little longer to load. You can still explore the list.</p>}</dialog>
  </div>;
}
