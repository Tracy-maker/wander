// The routing gateway accepts at most 12 calls per minute. Each adjacent
// swap changes three directed legs; compare up to two four-stop windows
// without building a full matrix or requesting every leg of a long day.
export type WalkScope=Readonly<{from:number;to:number}>;
export type SearchPoint=readonly [number,number];
type Row={point:SearchPoint;canSwap:boolean;duration:number};
const radians=(n:number)=>n*Math.PI/180;
const proximity=(a:SearchPoint,b:SearchPoint)=>{
 const dLat=radians(b[0]-a[0]),dLon=radians(b[1]-a[1]);
 return 2*Math.asin(Math.sqrt(Math.min(1,Math.sin(dLat/2)**2+Math.cos(radians(a[0]))*Math.cos(radians(b[0]))*Math.sin(dLon/2)**2)));
};
const same=(a:SearchPoint,b:SearchPoint)=>a[0]===b[0]&&a[1]===b[1];
export function rankWalkingWindows(rows:readonly Row[],allowed:(i:number,j:number)=>boolean=()=>true):WalkScope[]{
 const candidates:{scope:WalkScope;gain:number}[]=[];
 for(let i=1;i+2<rows.length;i++){
  const [a,b,c,d]=rows.slice(i-1,i+3);
  if(!allowed(i,i+1)||!b.canSwap||!c.canSwap||b.duration!==c.duration||
    [[a,b],[b,c],[c,d],[a,c],[c,b],[b,d]].some(([x,y])=>same(x.point,y.point)))continue;
  // Geometry here is only a deterministic ordering hint. Distances and
  // feasibility shown in the UI always come from verified directed roads.
  const gain=proximity(a.point,b.point)+proximity(c.point,d.point)-proximity(a.point,c.point)-proximity(b.point,d.point);
  candidates.push({scope:{from:i-1,to:i+2},gain});
 }
 return candidates.sort((a,b)=>b.gain-a.gain||a.scope.from-b.scope.from).slice(0,2).map(row=>Object.freeze(row.scope));
}
