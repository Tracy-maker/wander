import {useEffect,useRef,useState} from 'react';
import {MapContainer,TileLayer,CircleMarker,useMap,useMapEvents} from 'react-leaflet';
import type {MapPoint} from '../../utils/discovery.mjs';
import {coordinate} from '../../utils/mapData.mjs';
import 'leaflet/dist/leaflet.css';

function PickEvents({onPick}:{onPick:(point:MapPoint)=>void}){
 const map=useMap();const cb=useRef(onPick);cb.current=onPick;
 const read=()=>{const point=map.getCenter(),wrapped=((point.lng+180)%360+360)%360-180;const valid=coordinate(point.lat,wrapped);if(valid)cb.current(valid);};
 useMapEvents({click(e){map.panTo(e.latlng,{animate:false});read();},moveend:read});
 useEffect(()=>{read();const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(()=>map.invalidateSize());observer?.observe(map.getContainer());return ()=>observer?.disconnect();},[map]);
 return null;
}
export default function AccommodationMapPicker({center,onChoose,onClose}:{center:MapPoint;onChoose:(p:MapPoint)=>void;onClose:()=>void}){
 const mapCenter={lat:Math.max(-85,Math.min(85,center.lat)),lng:center.lng};
 const [point,setPoint]=useState(mapCenter),[hasTiles,setHasTiles]=useState(false);
 return <section className="ww-stay-map-picker" aria-label="Choose accommodation map location">
  <p className="ww-small">Move the map or click the hotel building. Check the location before using it.</p>
  <MapContainer center={[mapCenter.lat,mapCenter.lng]} zoom={15} maxBounds={[[-85,-180],[85,180]]} scrollWheelZoom={false} style={{height:'230px',width:'100%',zIndex:0}}>
   <TileLayer url={process.env.REACT_APP_MAP_TILE_URL||'https://tile.openstreetmap.org/{z}/{x}/{y}.png'} attribution={process.env.REACT_APP_MAP_TILE_ATTRIBUTION||'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'} maxZoom={19} eventHandlers={{loading:()=>setHasTiles(false),tileload:()=>setHasTiles(true)}}/>
   <PickEvents onPick={setPoint}/><CircleMarker center={[point.lat,point.lng]} radius={8} pathOptions={{color:'#276a65',fillColor:'#e57d65',fillOpacity:1,weight:3}} interactive={false}/>
  </MapContainer>
  {!hasTiles&&<p className="ww-small" role="status">Loading the map. If it is unavailable, you can still save without a map location.</p>}
  <div className="ww-trip-actions"><button type="button" className="ww-secondary" disabled={!hasTiles} onClick={()=>onChoose(point)}>Confirm map position</button><button type="button" className="ww-secondary" onClick={onClose}>Close map</button></div>
 </section>;
}
