import assert from 'node:assert/strict';
import test from 'node:test';
import {fetchEvents,type EventCity} from '../src/utils/eventCities.ts';
const city=(name:string):EventCity=>({name,country:'AU',zone:'Australia/Melbourne',lat:-37.8136,lng:144.9631});
const date='2027-01-02';
const feed={events:[{id:'1',title:'Event',start:date,source:'Fixture'}],sources:['Fixture','Regional'],holidays:[{day:date,name:'holiday'}]};
test('client coalesces identical requests while one waiter aborts independently; a fresh month can answer a day',async t=>{
 let calls=0,resolve!:()=>void;
 t.mock.method(globalThis,'fetch',async (_url:string,init?:RequestInit)=>{
  calls++; await new Promise<void>(r=>resolve=r); assert.equal(init?.signal?.aborted,false);
  return Response.json(feed);
 });
 const c=city('Cache fixture one'),a=new AbortController(),b=new AbortController();
 const first=fetchEvents(c,'2027-01-01','2027-01-31',a.signal);
 const second=fetchEvents(c,'2027-01-01','2027-01-31',b.signal);
 await new Promise(r=>setImmediate(r)); assert.equal(calls,1);
 a.abort();await assert.rejects(first,{name:'AbortError'}); resolve();assert.equal((await second).events.length,1);
 assert.equal((await fetchEvents(c,date,date,b.signal)).events.length,1);
 assert.equal((await fetchEvents(c,'2027-01-03','2027-01-03',b.signal)).events.length,0);
 assert.equal(calls,1);
});
test('degraded responses are never cached as full; retry bypasses complete cache',async t=>{
 let calls=0,partial=true;
 t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({...feed,partial});});
 const c=city('Cache fixture two'),signal=new AbortController().signal;
 await fetchEvents(c,date,date,signal); await fetchEvents(c,date,date,signal);assert.equal(calls,2);
 partial=false;await fetchEvents(c,date,date,signal);await fetchEvents(c,date,date,signal);assert.equal(calls,3);
 await fetchEvents(c,date,date,signal,true);assert.equal(calls,4);
});
