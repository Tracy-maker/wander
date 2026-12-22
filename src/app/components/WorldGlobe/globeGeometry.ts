import type { SolarPosition } from '../../../utils/worldTime';

// Three SphereGeometry's longitude -180 begins at -X, with east towards -Z.
// Its UVs match NASA's north-up, equirectangular images.
export function globePosition(lat:number,lng:number,radius=1):[number,number,number] {
  const phi=lat*Math.PI/180, theta=lng*Math.PI/180;
  return [radius*Math.cos(phi)*Math.cos(theta), radius*Math.sin(phi), -radius*Math.cos(phi)*Math.sin(theta)];
}
export function solarVector(sun:SolarPosition) {
  return globePosition(sun.declination*180/Math.PI,sun.longitude);
}

export function globeCoordinates(point:readonly [number,number,number]){
 const [x,y,z]=point;
 return {lat:Math.asin(y/Math.hypot(x,y,z))*180/Math.PI,lng:Math.atan2(-z,x)*180/Math.PI};
}
// The sphere is sampled against known city coordinates, never fabricated
// geocoding. On a sparse dataset no answer is better than a distant guess.
export function nearestGlobeCity<T extends {lat:number;lng:number}>(point:readonly [number,number,number],cities:readonly T[],maxKm=350){
 const length=Math.hypot(...point);
 if(!length)return null;
 let nearest:{city:T;km:number}|null=null;
 for(const city of cities){
  const vector=globePosition(city.lat,city.lng);
  const cosine=vector.reduce((sum,v,i)=>sum+v*point[i]/length,0);
  const km=Math.acos(Math.max(-1,Math.min(1,cosine)))*6371;
  if(km<=maxKm&&(!nearest||km<nearest.km))nearest={city,km};
 }
 return nearest;
}
