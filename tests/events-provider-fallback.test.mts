import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ProviderHttpFailure} from '../server/provider-reliability.mjs';
import {createEventsService} from '../server/events/index.mts';
import type {EventBatch,FoundEvent} from '../server/events/providers.mts';

const query={city:'Jakarta',country:'ID',zone:'Asia/Jakarta',lat:-6.2,lng:106.8,from:'2026-12-01',to:'2026-12-31'};
const event=(id:string,source:string):FoundEvent=>({id,title:id,source,venue:'Hall',start:'2026-12-19',end:'2026-12-21',url:'https://example.test/'+id,cost:'unknown',price:'',image:null,category:'Culture',imageCredit:'',caution:''});
const seed=Date.parse('2026-12-14T01:00:00.000Z');
function fixture(){
 let time=seed;
 const outcomes:Record<string,FoundEvent[]|EventBatch|Error>={
  A:[event('old-A','A')], B:[event('old-B','B')],
 };
 const service=createEventsService({now:()=>time,plan:()=>Object.entries(outcomes).map(([name,value])=>({
  name,run:async()=>{if(value instanceof Error)throw value;return value;},
 }))});
 return {service,outcomes,advance:(n:number)=>{time+=n;}};
}
test('partial outage keeps only the failed provider snapshot and distinguishes checked and cached sources',async()=>{
 const {service,outcomes,advance}=fixture();
 await service(query);
 advance(300001);
 outcomes.A=new Error('provider offline');
 outcomes.B=[event('new-B','B')];
 const result=await service(query);
 assert.deepEqual(result.events.map(e=>e.id),['new-B','old-A']);
 assert.deepEqual(result.sources,['B']);
 assert.deepEqual(result.staleSources,['A']);
 assert.deepEqual(result.sourceCounts,{'A':1,'B':1});
 assert.equal(result.retrievedAt,new Date(seed).toISOString());
 assert.equal(result.stale,true);
 assert.equal(result.partial,true);
 // Requests for a different month or city must never inherit the prior snapshot.
 const other=await service({...query,city:'Surabaya',lat:-7.25,lng:112.74});
 assert.deepEqual(other.events.map(e=>e.id),['new-B']);
 assert.equal(other.staleSources,undefined);
});
test('fresh duplicates are preferred over a stale copy',async()=>{
 const {service,outcomes,advance}=fixture();
 await service(query);
 advance(300001);
 outcomes.A=new Error('provider offline');
 outcomes.B=[{...event('different-id','B'),title:'old-A'}];
 const result=await service(query);
 assert.equal(result.events.length,1);
 assert.equal(result.events[0].source,'B');
 assert.equal(result.staleSources,undefined);
 assert.equal(result.partial,true);
});
test('the last-known-good lifetime is not renewed by partial runs or fallback',async()=>{
 const {service,outcomes,advance}=fixture();
 await service(query);
 advance(300001);
 outcomes.A={events:[event('partial-A','A')],partial:true};
 await service(query);
 advance(31000);
 outcomes.A=new Error('provider offline');
 let result=await service(query);
 assert.ok(result.events.some(e=>e.id==='old-A'));
 assert.ok(!result.events.some(e=>e.id==='partial-A'));
 advance(269000);
 result=await service(query);
 assert.ok(!result.events.some(e=>e.id==='old-A'));
 assert.equal(result.staleSources,undefined);
 assert.equal(result.partial,true);
});
test('a successful provider empty result retires previously known rows',async()=>{
 const {service,outcomes,advance}=fixture();
 await service(query);
 advance(300001);
 outcomes.A=[];
 const final=await service(query);
 assert.deepEqual(final.events.map(e=>e.id),['old-B']);
 advance(300001);
 outcomes.A=new Error('provider offline');
 const result=await service(query);
 assert.deepEqual(result.events.map(e=>e.id),['old-B']);
 assert.equal(result.staleSources,undefined);
 assert.equal(result.partial,true);
});
test('coverage without any source evidence remains unavailable, never a verified zero',async()=>{
 const {service,outcomes}=fixture();
 outcomes.A=new Error('provider offline');
 outcomes.B=new Error('provider offline');
 await assert.rejects(service(query),{status:503});
});

test('an aggregate result and stale provider backup never cross destination-local midnight',async()=>{
 // Jakarta midnight at 17:00 UTC, including during a 5-minute cache window.
 let time=Date.parse('2026-12-14T16:59:30Z'),calls=0;
 const service=createEventsService({now:()=>time,plan:(_r,_env,at)=>{
  assert.equal(at?.getTime(),time);
  return [{name:'A',run:async()=>{calls++;if(calls===2)throw Error('expired source');return [event('old','A')];}}];
 }});
 assert.equal((await service(query)).events.length,1);
 time+=60_000;
 await assert.rejects(service(query),{status:503});
 assert.equal(calls,2);
});

test('all deadline failures are distinct from an empty result or service outage',async()=>{
 const {service,outcomes}=fixture();
 outcomes.A=new DOMException('deadline','TimeoutError');
 outcomes.B=new DOMException('deadline','TimeoutError');
 await assert.rejects(service(query),{status:503,message:'Event sources timed out.'});
});
test('a partial timeout preserves verified listings and identifies the failed check',async()=>{
 const {service,outcomes}=fixture();
 outcomes.A=new DOMException('deadline','TimeoutError');
 const result=await service(query);
 assert.equal(result.partial,true);assert.equal(result.timedOut,true);
 assert.equal(result.sourceUnavailable,undefined);assert.equal(result.events[0].id,'old-B');
});

test('ordinary provider 429 is distinct from daily quota and generic outages',async()=>{
 const {service,outcomes}=fixture();
 outcomes.A=new ProviderHttpFailure(429,30_000);
 outcomes.B=new ProviderHttpFailure(429,null);
 await assert.rejects(service(query),{status:429,message:'Event sources are temporarily rate limited.'});
});
test('partial source throttling preserves verified listings and Holidays',async()=>{
 const {service,outcomes}=fixture();
 outcomes.A=new ProviderHttpFailure(429,30_000);
 const result=await service(query);
 assert.equal(result.sourceThrottled,true);assert.equal(result.quotaLimited,undefined);
 assert.equal(result.sourceUnavailable,undefined);assert.equal(result.partial,true);
 assert.equal(result.events[0].id,'old-B');assert.ok(Array.isArray(result.holidays));
});
test('mixed provider 429 and unrelated outage do not imply a global throttle',async()=>{
 const {service,outcomes}=fixture();
 outcomes.A=new ProviderHttpFailure(429,30_000);outcomes.B=new ProviderHttpFailure(503,null);
 await assert.rejects(service(query),{status:503,message:'Connected event sources are temporarily unavailable.'});
});
