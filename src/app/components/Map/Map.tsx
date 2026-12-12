import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip, Popup, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {FiSearch} from 'react-icons/fi';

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
    const observer=new ResizeObserver(()=>map.invalidateSize({pan:false}));
    observer.observe(element); return ()=>observer.disconnect();
  },[map]);
  return null;
}
export default function Map({target, onMove, userLocation, places, selectedId, onSelect, onSearchArea, searchingArea}: MapProps) {
  const [tileError,setTileError]=useState(false),[interactive,setInteractive]=useState(false);
  return <div className="ww-map-frame" aria-label="Interactive places map"><div className="ww-map-controls">{onSearchArea?<button type="button" className="ww-map-btn ww-map-search-area" disabled={searchingArea} onClick={onSearchArea}><FiSearch aria-hidden="true"/> Search this area</button>:<span>{interactive?"Move the map to explore":"Scroll freely, or explore the map"}</span>}<button type="button" className="ww-map-btn ww-map-mode" aria-pressed={interactive} onClick={()=>setInteractive(v=>!v)}>{interactive?"Done exploring":"Move map"}</button></div><div className={"ww-map-canvas "+(interactive?"ww-map-unlocked":"ww-map-locked")}>
    <MapContainer center={[target.lat,target.lng]} zoom={14} maxBounds={[[-85,-180],[85,180]]} scrollWheelZoom={false} dragging={false} touchZoom={false} className="h-full w-full" style={{height:'100%',width:'100%',zIndex:0}}>
      <TileLayer url={process.env.REACT_APP_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'} attribution={process.env.REACT_APP_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'} maxZoom={19} eventHandlers={{tileerror:()=>setTileError(true),load:()=>setTileError(false)}}/>
      <MapEvents target={target} onMove={onMove} interactive={interactive}/>
      {userLocation && <CircleMarker center={[userLocation.lat,userLocation.lng]} radius={9} pathOptions={{color:'#fff',fillColor:'#276a65',fillOpacity:1,weight:3}}><Tooltip>Your location</Tooltip></CircleMarker>}
      {places.map(p=><CircleMarker key={p.id} center={[p.latitude,p.longitude]} radius={p.id===selectedId?11:7} pathOptions={{color:p.id===selectedId?'#276a65':'#ffffff',fillColor:p.id===selectedId?'#276a65':'#e57d65',fillOpacity:0.95,weight:2}} eventHandlers={{click:()=>onSelect(p.id)}}><Tooltip>{p.name}</Tooltip><Popup><strong>{p.name}</strong><br/>{p.rating===null?'No reviews here yet':`${p.rating} / 5`}</Popup></CircleMarker>)}
    </MapContainer></div>{tileError&&<p role="status" className="ww-map-status">The map is taking a little longer to load. You can still explore the list.</p>}
  </div>;
}
