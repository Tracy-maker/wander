import {coordinate} from './mapData.ts';

export type RouteMode='walk'|'car'|'transit';
type Point=readonly [number,number];
type PinnedStop={index:number;point:Point};

export function mapsDirections(from:Point,to:Point,mode:RouteMode,waypoints:readonly Point[]=[]){
 const params=new URLSearchParams({
  api:'1',origin:from.join(','),destination:to.join(','),
  travelmode:{walk:'walking',car:'driving',transit:'transit'}[mode],
 });
 if(mode!=='transit'&&waypoints.length)params.set('waypoints',waypoints.map(p=>p.join(',')).join('|'));
 return 'https://www.google.com/maps/dir/?'+params;
}

export function tripDirectionsFallback(stops:readonly PinnedStop[],totalStops:number,mode:RouteMode){
 if(totalStops<2)return null;
 const from=stops.find(s=>s.index===0)?.point,to=stops.find(s=>s.index===totalStops-1)?.point;
 if(!from||!to||!coordinate(...from)||!coordinate(...to))return null;
 const allStops=stops.length===totalStops&&stops.every((s,i)=>s.index===i&&coordinate(...s.point));
 // Mobile browsers support only up to three intermediate waypoints, and
 // public transport is offered as an endpoint check rather than a multi-stop plan.
 const includesAll=totalStops===2||mode!=='transit'&&totalStops<=5&&allStops;
 if(!includesAll&&from[0]===to[0]&&from[1]===to[1])return null;
 return {href:mapsDirections(from,to,mode,includesAll?stops.slice(1,-1).map(s=>s.point):[]),includesAll};
}
