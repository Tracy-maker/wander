import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createExplorePlaceRequests} from '../src/utils/explorePlaceRequests.ts';
const t0=Date.parse('2026-12-25T00:00:00Z');
const q={type:'attractions' as const,point:{lat:-37.81,lng:144.96},cuisine:'',radius:50,city:'Melbourne, Australia',category:'',publicCity:true};
const sig=()=>new AbortController().signal;
const feed=(at=t0)=>({places:[{id:'fixture',name:'Fixture museum',latitude:q.point.lat,longitude:q.point.lng,rating:null}],stale:false,retrievedAt:new Date(at).toISOString()});
test('same exact public city is cached for at most 60s, never beyond the upstream 120s freshness',async()=>{
 let calls=0,now=t0;
 const load=createExplorePlaceRequests(async()=>{calls++;return feed(now);},()=>now);
 await load(q,sig());await load(q,sig());assert.equal(calls,1);
 now+=60_000;await load(q,sig());assert.equal(calls,2);
 let older=t0;const oldLoad=createExplorePlaceRequests(async()=>{calls++;return feed(t0-119_000);},()=>older);
 await oldLoad(q,sig());older+=1_001;await oldLoad(q,sig());assert.equal(calls,4);
});
test('type, exact coordinates, named city, scope, cuisine, category and explicit retry do not share a wrong query',async()=>{
 let calls=0;const load=createExplorePlaceRequests(async()=>{calls++;return feed();},()=>t0);
 await load(q,sig());await load(q,sig());assert.equal(calls,1);
 for(const variant of [{type:'restaurants' as const},{point:{lat:-37.8101,lng:144.96}},{city:'Sydney, Australia'},{radius:10},{cuisine:'vegan'},{category:'lodging'},{publicCity:false}]){
  await load({...q,...variant},sig());
 }
 assert.equal(calls,8);await load(q,sig(),true);assert.equal(calls,9);
 await load(q,sig());assert.equal(calls,9);
});
test('private/device data only shares active work, never reads or populates the public cache',async()=>{
 let calls=0;const load=createExplorePlaceRequests(async()=>{calls++;return feed();},()=>t0);
 await load(q,sig());await load({...q,publicCity:false},sig());await load({...q,publicCity:false},sig());assert.equal(calls,3);
 await load(q,sig());assert.equal(calls,3);
});
test('stale, empty, timestamp-less, future and failed responses never poison the public cache',async()=>{
 for(const result of [{...feed(),stale:true},{...feed(),places:[]},{...feed(),retrievedAt:undefined},{...feed(),retrievedAt:new Date(t0+1).toISOString()},{...feed(),retrievedAt:new Date(t0-120_000).toISOString()}]){
  let calls=0;const load=createExplorePlaceRequests(async()=>{calls++;return result;},()=>t0);
  await load(q,sig());await load(q,sig());assert.equal(calls,2);
 }
 let calls=0;const fail=createExplorePlaceRequests(async()=>{calls++;if(calls===1)throw Error('unavailable');return feed();},()=>t0);
 await assert.rejects(fail(q,sig()));await fail(q,sig());await fail(q,sig());assert.equal(calls,2);
});
test('simultaneous exact requests share one transport; individual cancellation does not poison the other reader',async()=>{
 let finish!:(value:ReturnType<typeof feed>)=>void,transport:AbortSignal|undefined,calls=0;
 const load=createExplorePlaceRequests(async(_t,_p,_c,s)=>{calls++;transport=s;return new Promise(resolve=>{finish=resolve;});},()=>t0);
 const a=new AbortController(),b=new AbortController();
 const first=load(q,a.signal),second=load(q,b.signal);await Promise.resolve();
 assert.equal(calls,1);a.abort();await assert.rejects(first);assert.equal(transport?.aborted,false);
 finish(feed());await second;await load(q,sig());assert.equal(calls,1);
});
test('all subscribers leaving aborts the transport; a late obsolete reply cannot enter cache or displace new request',async()=>{
 const pending:{signal:AbortSignal;finish:(v:ReturnType<typeof feed>)=>void}[]=[];
 const load=createExplorePlaceRequests(async(_t,_p,_c,s)=>new Promise(resolve=>pending.push({signal:s,finish:resolve})),()=>t0);
 const a=new AbortController();const first=load(q,a.signal);await Promise.resolve();a.abort();await assert.rejects(first);
 assert.equal(pending[0].signal.aborted,true);
 const next=load(q,sig());await Promise.resolve();assert.equal(pending.length,2);
 pending[0].finish({...feed(),places:[{...feed().places[0],name:'Obsolete'}]});
 pending[1].finish(feed());
 assert.equal((await next).places[0].name,'Fixture museum');assert.equal((await load(q,sig())).places[0].name,'Fixture museum');
});
test('private searches never request the pre-existing recent-attractions memo and saturation fails closed',async()=>{
 const options:unknown[]=[];
 const load=createExplorePlaceRequests(async(_t,_p,_c,_s,_r,_city,_category,o)=>{options.push(o);return feed();},()=>t0);
 await load({...q,publicCity:false},sig());await load(q,sig());
 assert.deepEqual(options,[{rememberAttractions:false},{rememberAttractions:true}]);
 let calls=0;
 const pending=createExplorePlaceRequests(async()=>{calls++;return new Promise(()=>{});},()=>t0);
 const controls=Array.from({length:24},()=>new AbortController());
 const reads=controls.map((controller,index)=>pending({...q,city:'Fixture '+index},controller.signal));
 await Promise.resolve();assert.equal(calls,24);
 await assert.rejects(pending({...q,city:'Overflow'},sig()),{name:'ExploreRequestBusy'});
 const all=Promise.allSettled(reads);controls.forEach(controller=>controller.abort());await all;
 assert.equal(calls,24);
});
