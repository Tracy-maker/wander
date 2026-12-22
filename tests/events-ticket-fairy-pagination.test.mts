import assert from 'node:assert/strict';
import test from 'node:test';
import {planEventSources,validateEvents} from '../server/events/providers.mts';
const query={city:'Melbourne',country:'AU',lat:-37.8136,lng:144.9631,zone:'Australia/Melbourne',from:'2026-12-16',to:'2026-12-31'};
const event={displayName:'Fixture',url:'https://www.ticketfairy.com/event/fixture',startDate:'2026-12-17T18:00:00+11:00',venue:{city:'Melbourne',country:'AU',name:'Venue'}};
test('Ticket Fairy v1 pagination marks incomplete pages without issuing extra requests',async t=>{
 let payload:unknown;
 const fetch=t.mock.method(globalThis,'fetch',async (input:RequestInfo|URL)=>{
  const url=new URL(String(input));
  assert.equal(url.origin,'https://www.ticketfairy.com');
  assert.equal(url.searchParams.get('size'),'50');
  assert.equal(url.searchParams.has('cursor'),false);
  return Response.json(payload);
 });
 const cases=[
  [{data:{events:[event],pagination:{totalCount:2}}},true],
  [{data:{events:[event],pagination:{totalCount:1,nextCursor:'fixture-next'}}},true],
  [{data:{events:[event],pagination:{totalPages:2}}},true],
  [{data:{events:[event],pagination:{total:2}}},true],
  [{data:{events:[event]},pagination:{total:2}},true],
  [{data:{events:[event],pagination:{totalCount:1,totalPages:1,nextCursor:null}}},false],
  [{data:{events:[],pagination:{totalCount:0,totalPages:0,nextCursor:null}}},false],
 ] as const;
 for(const [value,expected] of cases){
  payload=value;
  const source=planEventSources(validateEvents(query),{}).find(j=>j.name==='Ticket Fairy');
  assert.ok(source);
  const started=fetch.mock.callCount();
  const result=await source.run();
  assert.ok(!Array.isArray(result));
  assert.equal(result.truncated,expected);
  assert.equal(result.partial,false);
  assert.equal(fetch.mock.callCount(),started+1);
 }
});
