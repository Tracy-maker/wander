import assert from 'node:assert/strict';
import test from 'node:test';
import {fetchRoute,type RouteQuery} from '../src/utils/routeRequest.ts';
const query:RouteQuery={origin:[1.28,103.85],destination:[1.29,103.86],date:'2027-03-20',time:'09:00',mode:'walk'};
const signal=new AbortController().signal;
const success={status:'ok',routes:[{totalSeconds:120,legs:[{geometrySource:'street_network',legGeometry:{points:'_c~FeaywSgEgE'}}]}]};
test('identical concurrent routes and repeated checks share one request; other modes/dates remain independent',async()=>{
 let calls=0;
 const f:typeof fetch=async()=>{calls++;return Response.json(success);};
 await Promise.all([fetchRoute(query,signal,f),fetchRoute(query,signal,f),fetchRoute(query,signal,f)]);
 assert.equal(calls,1);await fetchRoute(query,signal,f);assert.equal(calls,1);
 await fetchRoute({...query,mode:'car'},signal,f);assert.equal((await fetchRoute({...query,mode:'transit'},signal,f)).notice,'route_mode_retired');
 await fetchRoute({...query,date:'2027-03-21'},signal,f);assert.equal(calls,3);
 await fetchRoute(query,signal,f);assert.equal(calls,3);
});
test('HTTP 429 is not mislabelled as daily allowance or cached, and recovers on explicit next request',async()=>{
 let calls=0;
 const f:typeof fetch=async()=>++calls===1?new Response(null,{status:429}):Response.json(success);
 assert.equal((await fetchRoute(query,signal,f)).notice,'route_rate_limited');
 assert.equal((await fetchRoute(query,signal,f)).status,'ok');assert.equal(calls,2);
});
test('verified ordered road batch seeds only the exact adjacent segment caches for reuse by What If',async()=>{
 let calls=0;
 const pts=[[1.28,103.85],[1.29,103.86],[1.30,103.87]] as const;
 function encode(points:readonly (readonly[number,number])[]){let last=[0,0],s='';for(const point of points){const p=point.map(n=>Math.round(n*1e5));p.forEach((n,i)=>{const d=n-last[i];let v=d<0?~(d<<1):d<<1;while(v>=32){s+=String.fromCharCode((v&31|32)+63);v>>=5;}s+=String.fromCharCode(v+63);});last=p;}return s;}
 const legs=pts.slice(1).map((end,i)=>({mode:'WALK',geometrySource:'street_network',distance:1600,seconds:1200,legGeometry:{points:encode([pts[i],end])},end:{scheduledTime:'2027-03-20T09:20:00'}}));
 const f:typeof fetch=async()=>{calls++;return Response.json({status:'ok',region:'geoapify',coverage:'network',routes:[{totalSeconds:2400,legs}]});};
 await fetchRoute({...query,origin:pts[0],destination:pts[2],waypoints:[pts[1]]},signal,f);
 for(let i=0;i<2;i++){const data=await fetchRoute({...query,origin:pts[i],destination:pts[i+1]},signal,f);assert.equal(data.routes[0].totalSeconds,1200);}
 assert.equal(calls,1);
 await fetchRoute({...query,origin:pts[1],destination:pts[0]},signal,f);assert.equal(calls,2);
});

test('network failure and gateway timeout remain distinct; both are retryable, without weakening cancellation',async()=>{
 let calls=0;
 const f:typeof fetch=async()=>{
  if(++calls===1)throw new TypeError('Failed to fetch');
  if(calls===2)return new Response(null,{status:504});
  return Response.json(success);
 };
 assert.equal((await fetchRoute(query,signal,f)).notice,'route_network_error');
 assert.equal((await fetchRoute(query,signal,f)).status,'timed_out');
 assert.equal((await fetchRoute(query,signal,f)).status,'ok');
 assert.equal(calls,3);
 const aborted=new AbortController();
 const waiting:typeof fetch=async(_input,init)=>new Promise((_resolve,reject)=>{
  init?.signal?.addEventListener('abort',()=>reject(new TypeError('Aborted')),{once:true});
 });
 const request=fetchRoute(query,aborted.signal,waiting);
 aborted.abort();await assert.rejects(request);
});
