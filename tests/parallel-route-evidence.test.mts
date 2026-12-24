import test from 'node:test';
import assert from 'node:assert/strict';
import type {EditableActivity} from '../src/utils/pipItinerary.ts';
import {checkParallelRoutes,parallelRouteLeg} from '../src/utils/parallelRouteEvidence.ts';
import {fetchRoute,type RouteQuery} from '../src/utils/routeRequest.ts';

const date='2027-01-20',time='09:00';
const pt=(i:number):[number,number]=>[-31.95+i*.01,115.85];
const item=(i:number):EditableActivity=>({id:String(i),title:'Fixture '+i,time:'10:00–10:30',category:'Indoor',estimate:null,place:{id:String(i),name:'Fixture '+i,latitude:pt(i)[0],longitude:pt(i)[1]}});
function polyline(points:readonly (readonly number[])[]){
 let text='',prior=[0,0];
 for(const point of points)point.forEach((value,i)=>{const next=Math.round(value*1e5),delta=next-prior[i];prior[i]=next;let n=delta<0?-delta*2-1:delta*2;while(n>=32){text+=String.fromCharCode(63+32+n%32);n=Math.floor(n/32);}text+=String.fromCharCode(63+n);});
 return text;
}
const route=(q:RouteQuery)=>({totalSeconds:60,legs:[{mode:'CAR',distance:1100,durationSeconds:60,geometrySource:'street_network',legGeometry:{points:polyline([q.origin,q.destination])}}]});
const payload=(q:RouteQuery)=>({status:'ok',coverage:'network',region:'fixture',routes:[route(q)]});
const query=(a:number,b:number):RouteQuery=>({origin:pt(a),destination:pt(b),date,time,mode:'car'});

test('verified mode and endpoints are required for a route shape',()=>{
 const q=query(0,1);
 assert.ok(parallelRouteLeg(payload(q),q));
 assert.equal(parallelRouteLeg(payload(query(2,3)),q),null);
 const wrong=payload(q);wrong.routes[0].legs[0].mode='WALK';
 assert.equal(parallelRouteLeg(wrong,q),null);
});

test('daily limit on partially verified batch preserves shared and separately cached alternative legs',async()=>{
 const real=globalThis.fetch;
 const requests:RouteQuery[]=[];
 globalThis.fetch=(async (_url,init)=>{
  const q=JSON.parse(String(init?.body)) as RouteQuery;requests.push(q);
  const data=q.waypoints?{status:'partial',coverage:'partial',notice:'geoapify_daily_limit',routes:[],
   segments:[{index:0,status:'ok',region:'fixture',route:route({...q,destination:q.waypoints[0]})},{index:1,status:'unavailable'}]}:payload(q);
  return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
 }) as typeof fetch;
 try{
  const signal=new AbortController().signal;
  // A prior My Plan lookup checked B→D. It is still useful after the cap.
  await fetchRoute(query(1,3),signal);
  const notices:string[]=[];
  const groups=[[item(0),item(1),item(2)],[item(0),item(1),item(3)]];
  const [original,alternative]=await checkParallelRoutes(groups,date,'car',signal,m=>notices.push(m));
  assert.equal(requests.length,2);
  assert.equal(requests[1].waypoints?.length,1);
  assert.equal(original.checked,1);
  assert.equal(original.seconds,null);
  assert.equal(original.paths.length,1);
  assert.equal(alternative.checked,2);
  assert.equal(alternative.seconds,120);
  assert.equal(alternative.paths.length,2);
  assert.match(notices[0],/Today’s free backup routing allowance/);
 }finally{globalThis.fetch=real;}
});

test('at most twelve uncached hops are admitted and unverified remainder stays absent',async()=>{
 let hops=0;
 const [trace]=await checkParallelRoutes([Array.from({length:15},(_,i)=>item(i))],date,'car',new AbortController().signal,()=>{},async q=>{
  const points=[q.origin,...q.waypoints??[],q.destination];hops+=points.length-1;
  return {status:'ok',coverage:'network',region:'fixture',routes:[{totalSeconds:60*(points.length-1),legs:points.slice(1).map((destination,i)=>route({...q,origin:points[i],destination}).legs[0])}]};
 });
 assert.equal(hops,12);assert.equal(trace.checked,12);assert.equal(trace.expected,14);assert.equal(trace.seconds,null);
});
