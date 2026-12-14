type Point={lat:number;lng:number};

// Center relative east/north positions, wrapping at the date line. The drawing
// is a schematic: it is not a street map and does not imply a route.
export function projectStopOverview<T extends Point>(points:readonly T[]){
 if(!points.length)return [];
 const wrap=(lng:number)=>((lng+180)%360+360)%360-180;
 const meanLat=points.reduce((total,p)=>total+p.lat,0)/points.length;
 const cos=Math.max(.08,Math.cos(meanLat*Math.PI/180));
 const coords=points.map(p=>({...p,east:wrap(p.lng-points[0].lng)*cos,north:p.lat}));
 const xs=coords.map(p=>p.east),ys=coords.map(p=>p.north);
 const left=Math.min(...xs),right=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
 const scale=Math.min(270/Math.max(.00001,right-left),122/Math.max(.00001,top-bottom));
 return coords.map(p=>({...p,x:(176+(p.east-(left+right)/2)*scale).toFixed(2),y:(96-(p.north-(top+bottom)/2)*scale).toFixed(2)}));
}

export function groupStopPositions<T extends {x:string;y:string}>(positions:readonly T[]){
 const groups=new Map<string,T[]>();
 for(const p of positions){
  const k=p.x+'/'+p.y;
  const peers=groups.get(k)||[];
  peers.push(p);groups.set(k,peers);
 }
 return [...groups.values()];
}
