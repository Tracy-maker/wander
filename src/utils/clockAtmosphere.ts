import {clock,solarAltitude,solarPosition} from './worldTime.mjs';

export type ClockPhase='dawn'|'day'|'dusk'|'night';
export type ClockAtmosphereScene={phase:ClockPhase;minute:number;city:string};
type Place={name:string;zone:string;lat:number;lng:number};
export const clockPhaseLabel:Record<ClockPhase,string>={dawn:'Dawn',day:'Daylight',dusk:'Dusk',night:'Night'};

export function clockAtmosphere(now:Date,place?:Place|null):ClockAtmosphereScene{
 const [hours,minutes]=clock(now,place?.zone).time.split(':').map(Number);
 const minute=hours*60+minutes;
 // With no confirmed coordinates, use the device's civil clock only.
 let phase:ClockPhase=minute<300||minute>=1200?'night':minute<420?'dawn':minute>=1020?'dusk':'day';
 if(place){
  const sun=solarPosition(now);
  const altitude=solarAltitude(place.lat,place.lng,sun);
  const hourAngle=((place.lng-sun.longitude+540)%360)-180;
  phase=altitude< -6?'night':altitude>6?'day':hourAngle<0?'dawn':'dusk';
 }
 return {phase,minute,city:place?.name??'Your local time'};
}
