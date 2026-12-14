import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCatalogueCache} from '../server/catalogue-cache.mts';
import {acquirePublicCatalogueSample, collectPublicCatalogueQuality, normalizePublicCatalogue} from '../scripts/collect-catalogue-quality.mts';

type Batch={rows: string[]; observedAt: string; partial?: boolean; stale?: boolean};
const failed=()=>Object.assign(new Error('provider error'),{status:503});
const policy={freshMs:30,staleMs:90,degradedMs:10,
 canStore:(batch:Batch)=>!batch.partial && batch.rows.length>0,
 fallback:(batch:Batch)=>({...batch,stale:true,partial:true})};
const clean:Batch={rows:['public output'],observedAt:'2026-12-13T11:30:00Z'};

test('live, partial and stale refresh are distinct; a partial result cannot extend the original snapshot', async()=>{
 let time=0;
 const cache=createCatalogueCache<Batch>({now:()=>time});
 assert.deepEqual(await cache.get('events:melbourne',policy,async()=>clean),clean);
 time=15;
 assert.deepEqual(await cache.get('events:melbourne',policy,async()=>{throw failed()}),clean);
 time=40;
 const partial={rows:['another result'],observedAt:'2026-12-13T11:35:00Z',partial:true};
 assert.deepEqual(await cache.get('events:melbourne',policy,async()=>partial),partial);
 time=45;
 assert.deepEqual(await cache.get('events:melbourne',policy,async()=>{throw failed()}),partial);
 time=60;
 const stale=await cache.get('events:melbourne',policy,async()=>{throw failed()});
 assert.deepEqual(stale,{...clean,stale:true,partial:true});
 assert.equal(clean.partial,undefined);
 time=91;
 await assert.rejects(cache.get('events:melbourne',policy,async()=>{throw failed()}),/provider error/);
});

test('coalesces concurrent same-scope lookups, bounds active work, and never leaks a different city',async()=>{
 const cache=createCatalogueCache<Batch>({maxInflight:1});
 let calls=0;
 let resolve!: (value:Batch)=>void;
 const pending=cache.get('events:melbourne',policy,()=>{calls++;return new Promise(r=>{resolve=r})});
 const join=cache.get('events:melbourne',policy,async()=>{calls++;return {...clean,rows:['duplicate']};});
 assert.equal(pending,join);
 await assert.rejects(cache.get('events:tokyo',policy,async()=>{calls++;return clean}),{status:503});
 resolve(clean);
 assert.deepEqual(await join,clean);
 assert.equal(calls,1);
});

test('does not mask invalid programme state as a stale listing',async()=>{
 let time=0;
 const cache=createCatalogueCache<Batch>({now:()=>time});
 await cache.get('a',policy,async()=>clean);
 time=35;
 await assert.rejects(cache.get('a',policy,async()=>{throw new Error('unexpected') }),/unexpected/);
});

test('converts route shape to allowlisted aggregate evidence with separate provenance and snapshot time',async()=>{
 let tick=100;
 const r=await collectPublicCatalogueQuality('melbourne',{
  now:()=>new Date('2026-12-13T15:00:00Z'),monotonic:()=>++tick,
  places:async q=>{
   assert.deepEqual([q.city,q.type,q.radius],['Melbourne','attractions',5]);
   return {places:[{name:'PRIVATE_MARKER',source:'OpenStreetMap · Photon search',latitude:-37.8,longitude:144.97,email:'PRIVATE_EMAIL'},
    {name:'unknown',source:'PRIVATE_SOURCE',latitude:-37.8,longitude:144.96}],retrievedAt:'2026-12-12T15:00:00Z',stale:true};
  },
  events:async q=>{
   assert.deepEqual([q.from,q.to,q.country],['2026-12-14','2026-12-16','AU']);
   return {events:[{title:'PRIVATE_EVENT',source:'Headliner',start:'2026-12-14',end:'2026-12-14',latitude:-37.8,longitude:144.96}],retrievedAt:'bad-timestamp',partial:true,truncated:true};
  },
 });
 assert.deepEqual(r.measurements.map(m=>m.outcome),['stale','partial']);
 const [place,event]=r.measurements;
 assert.equal(place.observedAt,'2026-12-12T15:00:00Z');
 assert.equal(place.providerSourceUpdatedAt,null);
 assert.deepEqual(place.quality?.bySource,{OpenStreetMap:1});
 assert.equal(place.quality?.totals.missingOrUnrecognizedSource,1);
 assert.equal(place.quality?.totals.complete,1);
 assert.equal(event.observedAt,null);
 assert.equal(event.truncated,true);
 assert.equal(event.quality?.totals.expired,0);
 assert.equal(event.quality?.totals.missingOrInvalidTimestamp,1);
 assert.doesNotMatch(JSON.stringify(r),/PRIVATE_|144\.96|37\.8/);
});

test('separates unknown response, actual service error and a valid empty sample',async()=>{
 let calls=0;
 const d={places:async()=>{calls++;return {places:[]}},
  events:async()=>{calls++;throw new Error('PRIVATE_URL')},now:()=>new Date('2026-12-13T11:00:00Z'),monotonic:()=>1};
 await assert.rejects(collectPublicCatalogueQuality('__proto__',d),/preset/);
 assert.equal(calls,0);
 const out=await collectPublicCatalogueQuality('osaka',d);
 assert.deepEqual(out.measurements.map(m=>m.outcome),['available','unavailable']);
 assert.equal(out.measurements[0].quality?.totals.completeness,null);
 assert.equal(out.measurements[1].quality,null);
 assert.doesNotMatch(JSON.stringify(out),/PRIVATE_URL/);
 assert.equal(normalizePublicCatalogue({places:'invalid'},'place',{city:'Melbourne',countryCode:'AU'}),null);
});

test('explicit sample export is compatible with the dashboard and drops unexpected fields', async()=>{
 const result=await acquirePublicCatalogueSample('tokyo',{
  now:()=>new Date('2026-12-13T00:00:00Z'),monotonic:()=>1,
  events:async()=>({events:[{title:'Sample venue',source:'joino',start:'2026-12-13',end:'2026-12-14',latitude:35.67,
   longitude:139.65,address:'PRIVATE_ADDRESS',url:'PRIVATE_URL',providerResponse:'PRIVATE_RESPONSE'}],retrievedAt:'2026-12-13T00:00:00Z'}),
  places:async()=>{throw new Error('PRIVATE_FETCH');},
 });
 assert.equal(result.catalogueRows.length,1);
 assert.deepEqual(result.catalogueRows[0],{kind:'event',source:'Joino',name:'Sample venue',city:'Tokyo',countryCode:'JP',
  observedAt:'2026-12-13T00:00:00Z',latitude:35.67,longitude:139.65,startDate:'2026-12-13',endDate:'2026-12-14'});
 assert.deepEqual(result.operationsRows,[{service:'Explore',outcome:'unavailable',elapsedMs:0},{service:'Events',outcome:'ok',elapsedMs:0}]);
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE_/);
});

test('bounded Rome samples distinguish Food from Explore and incomplete event windows',async()=>{
 const calls:unknown[]=[];
 const r=await acquirePublicCatalogueSample('rome',{
  now:()=>new Date('2026-12-13T23:30:00Z'),monotonic:()=>1,
  places:async q=>{
   calls.push(q);
   return {places:[
    {name:'Nearby sample',source:'OpenStreetMap',latitude:41.9,longitude:12.49},
    {name:'Out-of-radius sample',source:'OpenStreetMap',latitude:52.52,longitude:13.40},
    {name:'Location missing',source:'OpenStreetMap',latitude:null,longitude:12.49},
   ],retrievedAt:'2026-12-13T23:30:00Z'};
  },
  events:async q=>{
   assert.deepEqual([q.city,q.country,q.zone,q.from,q.to],['Rome','IT','Europe/Rome','2026-12-14','2026-12-16']);
   return {events:[],truncated:true};
  },
 },{withFood:true});
 assert.deepEqual(calls.map((q:any)=>q.type),['attractions','restaurants']);
 assert.deepEqual(r.summary.measurements.map(m=>[m.service,m.outcome]),[['Explore','available'],['Events','truncated'],['Food','available']]);
 assert.deepEqual(r.summary.measurements.filter(m=>m.kind==='place').map(m=>[m.coordinatesChecked,m.outsideQueryRadius]),[[2,1],[2,1]]);
 assert.deepEqual(r.operationsRows.map(m=>[m.service,m.outcome]),[['Explore','ok'],['Events','unverified'],['Food','ok']]);
 assert.doesNotMatch(JSON.stringify(r.summary),/Nearby sample|41\.9/);
});

test('explicit Events retry refreshes only degraded cache, shares work and observes its own cooldown',async()=>{
 let time=0,calls=0;
 const cache=createCatalogueCache<Batch>({now:()=>time});
 const refresh={...policy,refreshDegradedCooldownMs:5};
 const partial={...clean,partial:true};
 const key='events:tokyo';
 const loadPartial=async()=>{calls++;return partial;};
 assert.deepEqual(await cache.get(key,policy,loadPartial),partial);
 time=1;
 assert.deepEqual(await cache.get(key,policy,loadPartial),partial);
 assert.equal(calls,1,'a normal same-month re-read keeps cached results');
 let resolve!: (value:Batch)=>void;
 const check=cache.get(key,refresh,()=>{calls++;return new Promise(r=>{resolve=r;});});
 const duplicate=cache.get(key,refresh,loadPartial);
 assert.equal(check,duplicate,'two explicit refreshes share live work');
 assert.deepEqual(await cache.get(key,policy,loadPartial),partial);
 resolve(partial);
 assert.deepEqual(await check,partial);
 time=2;
 assert.deepEqual(await cache.get(key,refresh,loadPartial),partial);
 assert.equal(calls,2,'cooldown also applies when the refresh is still partial');
 time=6;
 assert.deepEqual(await cache.get(key,refresh,async()=>{calls++;return clean;}),clean);
 assert.deepEqual(await cache.get(key,refresh,loadPartial),clean);
 assert.equal(calls,3,'explicit refresh never bypasses a current complete result');
});
