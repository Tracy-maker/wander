import {test} from 'node:test';
import assert from 'node:assert/strict';
import {globePosition,solarVector,globeCoordinates,nearestGlobeCity} from '../src/app/components/WorldGlobe/globeGeometry.ts';
import {solarPosition,solarAltitude,WORLD_CITIES} from '../src/utils/worldTime.ts';
const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test('Earth geometry maps Greenwich, longitude, poles and antimeridian to sphere UVs',()=>{
 for(const [lat,lng,expected] of [[0,0,[1,0,0]],[0,90,[0,0,-1]],[0,-90,[0,0,1]],[90,0,[0,1,0]],[0,180,[-1,0,0]]] as const)
  globePosition(lat,lng).forEach((v,i)=>close(v,expected[i]));
});
test('3D sun incidence agrees with existing solar altitude for real UTC times and cities',()=>{
 for(const date of ['2026-06-21T12:00:00Z','2026-12-21T21:00:00Z','2026-03-21T00:00:00Z']){
  const sun=solarPosition(new Date(date)),direction=solarVector(sun);
  for(const [lat,lng] of [[51.5,-.13],[-37.8,144.9],[35.7,139.6],[0,180],[89,80]]){
   const position=globePosition(lat,lng);
   close(position.reduce((d,v,i)=>d+v*direction[i],0),Math.sin(solarAltitude(lat,lng,sun)*Math.PI/180));
  }
 }
});

test('nearest surface lookup uses verified city coordinates and rejects distant locations',()=>{
 const london=globePosition(51.6,-.2);
 const nearest=nearestGlobeCity(london,WORLD_CITIES);
 assert.equal(nearest?.city.name,'London');assert.ok(nearest!.km<20);
 assert.equal(nearestGlobeCity(globePosition(0,-140),WORLD_CITIES),null);
 const p=globeCoordinates(globePosition(-37.8,145));close(p.lat,-37.8);close(p.lng,145);
});
