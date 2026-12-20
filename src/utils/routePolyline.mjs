// Polyline5 as returned by the existing route service. Never synthesize a line.
/** @param {string} line @returns {[number,number][]} */
export function decodeRoutePolyline(line) {
 /** @type {[number,number][]} */
 const points=[];
 if(line.length>250_000)throw Error('Route geometry too large');
 let i=0,lat=0,lng=0;
 function next(){
  let value=0,shift=0;
  while(i<line.length&&shift<=30){
   const b=line.charCodeAt(i++)-63;
   if(b<0||b>63)break;
   value+=(b&31)*2**shift;
   if(b<32)return value%2?-(value+1)/2:value/2;
   shift+=5;
  }
  throw Error('Invalid route geometry');
 }
 while(i<line.length){
  lat+=next();lng+=next();
  if(Math.abs(lat)>9e6||Math.abs(lng)>18e6)throw Error('Invalid route coordinates');
  points.push([lat/1e5,lng/1e5]);
 }
 return points;
}
