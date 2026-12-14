export type SolarPosition = {declination: number; longitude: number};
// Coordinates and IANA zones for fixed city clocks. The browser handles DST.
const cities: [string,string,number,number][] = [
 ['Honolulu','Pacific/Honolulu',21.3069,-157.8583],['Los Angeles','America/Los_Angeles',34.0522,-118.2437],['New York','America/New_York',40.7128,-74.006],['São Paulo','America/Sao_Paulo',-23.5505,-46.6333],['London','Europe/London',51.5072,-.1276],['Paris','Europe/Paris',48.8566,2.3522],['Cairo','Africa/Cairo',30.0444,31.2357],['Cape Town','Africa/Johannesburg',-33.9249,18.4241],['Dubai','Asia/Dubai',25.2048,55.2708],['Delhi','Asia/Kolkata',28.6139,77.209],['Singapore','Asia/Singapore',1.3521,103.8198],['Shanghai','Asia/Shanghai',31.2304,121.4737],['Tokyo','Asia/Tokyo',35.6762,139.6503],['Melbourne','Australia/Melbourne',-37.8136,144.9631],['Sydney','Australia/Sydney',-33.8688,151.2093],['Auckland','Pacific/Auckland',-36.8509,174.7645]
];
export const WORLD_CITIES=cities.map(([name,zone,lat,lng])=>({name,zone,lat,lng}));
const rad = Math.PI/180;
// Approximate solar position (NOAA fractional-year equations). Not for navigation.
export function solarPosition(date: Date): SolarPosition {
 const day=(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())-Date.UTC(date.getUTCFullYear(),0,1))/86400000+1;
 const h=date.getUTCHours()+date.getUTCMinutes()/60+date.getUTCSeconds()/3600;
 const g=2*Math.PI/365*(day-1+(h-12)/24);
 const declination=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
 const equation=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
 return {declination,longitude:((720-h*60-equation)/4+540)%360-180};
}
export function solarAltitude(lat: number,lng: number,sun: SolarPosition) {
 const p=lat*rad, a=(lng-sun.longitude)*rad;
 const v=Math.sin(p)*Math.sin(sun.declination)+Math.cos(p)*Math.cos(sun.declination)*Math.cos(a);
 return Math.asin(Math.max(-1,Math.min(1,v)))/rad;
}
export const daylight = (altitude: number): 'Daylight' | 'Twilight' | 'Night' => altitude >= -.833 ? 'Daylight' : altitude >= -6 ? 'Twilight' : 'Night';
export function project(lat: number,lng: number): [number,number] { return [(lng+180)/360*1000,(90-lat)/180*500]; }
export function clock(date: Date,zone?: string) {
 return {time:new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(date),date:new Intl.DateTimeFormat('en-GB',{timeZone:zone,weekday:'short',day:'numeric',month:'short'}).format(date),offset:new Intl.DateTimeFormat('en-GB',{timeZone:zone,timeZoneName:'shortOffset'}).formatToParts(date).find(p=>p.type==='timeZoneName')?.value||''};
}
// Build one path per light level instead of thousands of DOM elements.
export function shadePaths(sun: SolarPosition,step=2.5) {
 const paths: Record<'night'|'twilight', string[]>={night:[],twilight:[]};
 for(let lat=-90;lat<90;lat+=step)for(let lng=-180;lng<180;lng+=step){
  const altitude=solarAltitude(lat+step/2,lng+step/2,sun);
  if(altitude>=-.833) continue;
  const [x,y]=project(lat+step,lng), w=step/360*1000,h=step/180*500;
  paths[altitude>=-6?'twilight':'night'].push(`M${x.toFixed(2)},${y.toFixed(2)}h${w.toFixed(3)}v${h.toFixed(3)}h-${w.toFixed(3)}Z`);
 }
 return {night:paths.night.join(''),twilight:paths.twilight.join('')};
}

// Use the visitor's local clock, never a selected remote city's time.
export function worldClockGreeting(date=new Date()){
 const h=date.getHours();
 if(h>=5&&h<11)return 'Good morning, traveler!';
 if(h>=11&&h<14)return 'Happy lunchtime, traveler!';
 if(h>=14&&h<17)return 'Good afternoon, traveler!';
 if(h>=17&&h<21)return 'Good evening, traveler!';
 return 'Hello, night owl!';
}
