import assert from 'node:assert/strict';
import test from 'node:test';
import {fetchWalkingRoute} from '../src/utils/walkingNetworkEvidence.ts';
const q=(time:string)=>({origin:[-37.8,144.9] as const,destination:[-37.81,144.91] as const,date:'2027-01-05',time});
const gate=()=>{let release!:()=>void;const pending=new Promise<void>(r=>{release=r;});return {pending,release};};
test('identical simultaneous walking requests share transport and one cancelling caller does not affect the other',async()=>{
 const g=gate(), signals:AbortSignal[]=[];
 const fetcher:typeof fetch=async(_input,init)=>{signals.push(init!.signal!);await g.pending;return Response.json({status:'no_verified_route',routes:[]});};
 const controller=new AbortController(),other=new AbortController();
 const a=fetchWalkingRoute(q('10:11'),controller.signal,fetcher),b=fetchWalkingRoute(q('10:11'),other.signal,fetcher);
 await Promise.resolve();
 assert.equal(signals.length,1);
 const rejected=assert.rejects(a,{name:'AbortError'});controller.abort();await rejected;
 assert.equal(signals[0].aborted,false);
 g.release();assert.deepEqual(await b,{status:'no_verified_route',routes:[]});
 await fetchWalkingRoute(q('10:11'),other.signal,fetcher);
 assert.equal(signals.length,2,'failed route is not retained');
});
test('last walking consumer aborts shared transport; next request starts clean',async()=>{
 const signals:AbortSignal[]=[];
 const fetcher:typeof fetch=async(_input,init)=>{const signal=init!.signal!;signals.push(signal);if(signals.length===2)return new Response(null,{status:503});return new Promise((_r,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));};
 const a=new AbortController(),b=new AbortController();
 const pa=fetchWalkingRoute(q('10:12'),a.signal,fetcher),pb=fetchWalkingRoute(q('10:12'),b.signal,fetcher);
 await Promise.resolve();assert.equal(signals.length,1);
 const rejected=Promise.all([assert.rejects(pa,{name:'AbortError'}),assert.rejects(pb,{name:'AbortError'})]);
 a.abort();b.abort();await rejected;assert.equal(signals[0].aborted,true);
 assert.equal(await fetchWalkingRoute(q('10:12'),new AbortController().signal,fetcher),null);assert.equal(signals.length,2);
});
