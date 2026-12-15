// One bounded comparison for this pilot. The first stop remains the starting point.
// Only like-for-like flexible time labels can trade places. Distance is not used as
// a journey estimate; we ask the route service for every leg in both orders.
export type OrderStop = {id:string;index:number;title:string;time?:string;locked?:boolean;point:[number,number]};
export const routeLegKey=(from:Pick<OrderStop,'id'|'point'>,to:Pick<OrderStop,'id'|'point'>)=>JSON.stringify([from.id,from.point,to.id,to.point]);
const flexibleSlot=(time?:string)=>(time??'').trim().toLowerCase();
const flexibleLabels=new Set(['','flexible','any time','anytime','morning','afternoon','evening','night']);
export function orderCandidate(stops:readonly OrderStop[]){
 if(stops.length<3||stops.length>5||stops.some((s,i)=>s.index!==i))return null;
 const distance=(a:OrderStop,b:OrderStop)=>{
  const dy=a.point[0]-b.point[0],dx=(a.point[1]-b.point[1])*Math.cos((a.point[0]+b.point[0])*Math.PI/360);
  return Math.hypot(dx,dy);
 };
 const screeningCost=(order:readonly OrderStop[])=>order.slice(1).reduce((cost,next,i)=>cost+distance(order[i],next),0);
 let score=Infinity,candidate:OrderStop[]|null=null;
 for(let i=1;i<stops.length-1;i++){
  const a=stops[i],b=stops[i+1],label=flexibleSlot(a.time);
  if(a.locked||b.locked||!flexibleLabels.has(label)||label!==flexibleSlot(b.time))continue;
  const order=[...stops];[order[i],order[i+1]]=[order[i+1],order[i]];
  const nextScore=screeningCost(order);
  if(nextScore<score){score=nextScore;candidate=order;}
 }
 return candidate;
}
export async function compareStopOrder(stops:readonly OrderStop[],candidate:readonly OrderStop[],leg:(a:OrderStop,b:OrderStop)=>Promise<number|null>){
 const cache=new Map<string,number|null>();
 const score=async(order:readonly OrderStop[])=>{
  let total=0;
  for(let i=1;i<order.length;i++){
   const a=order[i-1],b=order[i],key=JSON.stringify([a.id,b.id]);
   if(!cache.has(key))cache.set(key,await leg(a,b));
   const seconds=cache.get(key);
   if(typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<=0)return null;
   total+=seconds;
  }
  return total;
 };
 const original=await score(stops);
 if(original===null)return {status:'unavailable'} as const;
 const suggested=await score(candidate);
 if(suggested===null)return {status:'unavailable'} as const;
 if(original-suggested<60)return {status:'no_improvement'} as const;
 return {status:'improvement',original,suggested} as const;
}
