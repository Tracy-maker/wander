import test from 'node:test';
import assert from 'node:assert/strict';
import {discoveryProviderJson,normalizeJoino} from '../server/discovery.mjs';
test('a transient GET retries once, preserving bounded deadlines; 429, Retry-After and POST never retry',async()=>{
 for(const {status,method,headers,calls} of [{status:503,method:'GET',calls:2},{status:429,method:'GET',calls:1},{status:503,method:'GET',headers:{'Retry-After':'15'},calls:1},{status:503,method:'POST',calls:1}]){
  let count=0;
  const stub=async(_url,init)=>{assert.ok(init.signal instanceof AbortSignal);count++;return count===1?new Response(null,{status,headers}):Response.json({ok:true});};
  const request=discoveryProviderJson('https://example.invalid/feed',{method},stub);
  if(calls===2)assert.deepEqual(await request,{ok:true});else await assert.rejects(request,/Provider unavailable/);
  assert.equal(count,calls);
 }
});
test('explicit nonconsecutive Japanese listing dates are preserved and gaps do not become confirmed dates',()=>{
 const range={point:{lat:35.68,lng:139.77},city:'Tokyo',country:'JP',zone:'Asia/Tokyo',from:'2026-12-01',to:'2026-12-31'};
 const payload={events:[{id:'exam',title:'Exhibition',start_date:'2026-12-17',end_date:'2026-12-19',event_dates:['2026-12-17','2026-12-19','2026-12-19'],has_source_link:true,official_url:'https://example.com/event'}]};
 assert.deepEqual(normalizeJoino(payload,range)[0].listedDates,['2026-12-17','2026-12-19']);
 assert.deepEqual(normalizeJoino(payload,{...range,from:'2026-12-18',to:'2026-12-18'}),[]);
});
