import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip, Popup, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

function MapEvents({ target, onMove }) {
  const map = useMap();
  useEffect(() => { map.setView([Math.max(-85,Math.min(85,target.lat)),target.lng],14); }, [map,target]);
  useMapEvents({ moveend(event) { const p=event.target.getCenter(); onMove({lat:p.lat,lng:((p.lng+180)%360+360)%360-180}); } });
  useEffect(() => {
    const element=map.getContainer();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer=new ResizeObserver(()=>map.invalidateSize({pan:false}));
    observer.observe(element); return ()=>observer.disconnect();
  },[map]);
  return null;
}
export default function Map({target, onMove, userLocation, places, selectedId, onSelect}) {
  const [tileError,setTileError]=useState(false);
  return <div className="relative w-full h-[480px] lg:h-[72vh] rounded-xl overflow-hidden border border-gray-200" aria-label="Interactive places map">
    <MapContainer center={[target.lat,target.lng]} zoom={14} maxBounds={[[-85,-180],[85,180]]} scrollWheelZoom className="h-full w-full" style={{height:'100%',width:'100%',zIndex:0}}>
      <TileLayer url={process.env.REACT_APP_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'} attribution={process.env.REACT_APP_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'} maxZoom={19} eventHandlers={{tileerror:()=>setTileError(true),load:()=>setTileError(false)}}/>
      <MapEvents target={target} onMove={onMove}/>
      {userLocation && <CircleMarker center={[userLocation.lat,userLocation.lng]} radius={9} pathOptions={{color:'#fff',fillColor:'#276a65',fillOpacity:1,weight:3}}><Tooltip>Your location</Tooltip></CircleMarker>}
      {places.map(p=><CircleMarker key={p.id} center={[p.latitude,p.longitude]} radius={p.id===selectedId?11:7} pathOptions={{color:p.id===selectedId?'#276a65':'#ffffff',fillColor:p.id===selectedId?'#276a65':'#e57d65',fillOpacity:0.95,weight:2}} eventHandlers={{click:()=>onSelect(p.id)}}><Tooltip>{p.name}</Tooltip><Popup><strong>{p.name}</strong><br/>{p.rating===null?'Rating unavailable':`${p.rating} / 5`}</Popup></CircleMarker>)}
    </MapContainer>{tileError&&<p role="status" className="absolute bottom-8 left-3 right-3 z-10 bg-white p-2 rounded-lg text-sm text-gray-700">Some map tiles could not load. You can still search the area and use the place list.</p>}
  </div>;
}
