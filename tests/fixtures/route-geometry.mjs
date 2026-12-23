// Test-only synthetic encoded shapes, not live road evidence. Anchor fixture
// geometry to the exact requested pair so an unrelated city cannot pass.
export function fixturePolyline(points){
 let output='',lat=0,lng=0;
 const add=delta=>{let n=delta<0?~(delta<<1):delta<<1;while(n>=32){output+=String.fromCharCode((n&31|32)+63);n>>>=5;}output+=String.fromCharCode(n+63);};
 for(const [a,b] of points){const nextLat=Math.round(a*1e5),nextLng=Math.round(b*1e5);add(nextLat-lat);add(nextLng-lng);lat=nextLat;lng=nextLng;}
 return output;
}
export const fixtureRoad=(body,seconds=100)=>({
 status:'ok',routes:[{totalSeconds:seconds,legs:[body.mode==='transit'
 ?{mode:'RAIL',geometrySource:'stop_sequence_only'}
 :{mode:body.mode==='walk'?'WALK':'CAR',distance:132,geometrySource:'street_network',legGeometry:{points:fixturePolyline([body.origin,body.destination])}}]}]
});
