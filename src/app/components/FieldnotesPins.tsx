import {lazy,Suspense,useMemo,useState} from 'react';
import {coordinate} from '../../utils/mapData.mjs';
import type {Stop} from './ItineraryMapCanvas';
const Canvas=lazy(()=>import('./ItineraryMapCanvas'));
const noPaths:[]= [];
type Place={id:string;name:string;latitude?:number|null;longitude?:number|null};
// A read-only geographic index. No route or geocoding request; missing pins stay in the list.
export default function FieldnotesPins({places,city,label}:{places:readonly Place[];city?:{lat:number;lng:number}|null;label:string}){
 const [selected,setSelected]=useState<string|null>(null),[reset,setReset]=useState(0);
 const stops=useMemo(()=>places.flatMap<Stop>((p,index)=>{const point=coordinate(p.latitude,p.longitude);return point?[{id:p.id,index,title:p.name,point:[point.lat,point.lng]}]:[];}),[places]);
 const center=useMemo<[number,number]|null>(()=>stops[0]?.point??(city?[city.lat,city.lng]:null),[stops,city?.lat,city?.lng]);
 return <section className="ww-fieldnotes-pins" aria-label={label}><header><h3>{label}</h3><span>{stops.length} pinned</span>{stops.length>0&&<button type="button" className="ww-secondary" onClick={()=>{setSelected(null);setReset(value=>value+1);}}>Fit saved places</button>}</header>
 {center?<Suspense fallback={<p role="status">Opening map…</p>}><Canvas stops={stops} center={center} selected={selected} onSelect={setSelected} view="map" cityName={label} totalStops={stops.length} comparisonPaths={noPaths} pinsOnly pinsReset={reset}/></Suspense>:<p>No confirmed map locations yet. Your saved places are still available below.</p>}
 {selected&&stops.some(stop=>stop.id===selected)&&<p role="status">{stops.find(stop=>stop.id===selected)?.title}</p>}</section>;
}
