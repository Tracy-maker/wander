import assert from 'node:assert/strict';
import test from 'node:test';
import {brisbaneCouncilBackup,brisbaneCouncilEvents} from '../server/events/brisbane.mts';
import snapshot from '../server/events/data/brisbane-council-events.json' with {type:'json'};
import {addDays} from '../src/utils/eventCities.mjs';

const range={point:{lat:-27.4698,lng:153.0251},city:'Brisbane City, Australia',country:'AU',zone:'Australia/Brisbane',from:snapshot.checkedOn,to:addDays(snapshot.checkedOn,1)};
const now=new Date(snapshot.checkedOn+'T02:00:00Z');
test('official real Brisbane future listings are scoped and the short backup expires',()=>{
 const backup=brisbaneCouncilBackup(range,now);
 assert.ok(backup.partial&&backup.limitedScope);
 assert.ok(backup.events.some(e=>snapshot.events.some(row=>row.title===e.title&&row.date===e.start)));
 assert.ok(backup.events.every(e=>/^https:\/\/www\.brisbane\.qld\.gov\.au\/trumba\?/.test(e.url)&&e.venue&&e.start===e.end&&e.cost==='unknown'));
 assert.deepEqual(brisbaneCouncilBackup({...range,city:'Ipswich'},now).events,[]);
 assert.deepEqual(brisbaneCouncilBackup(range,new Date(addDays(snapshot.expiresOn,1)+'T02:00:00Z')).events,[]);
});

test('backup appears only when all live pages fail, never on genuine empty or partial results',async t=>{
 t.mock.timers.enable({apis:['Date'],now});
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('Fixture live outage');});
 const outage=await brisbaneCouncilEvents(range);
 assert.ok(outage.partial&&outage.events.length>0);
 fetch.mock.mockImplementation(async()=>Response.json({results:[],total_count:0}));
 const current=await brisbaneCouncilEvents(range);
 assert.deepEqual(current.events,[]);
 assert.equal(current.partial,false);
 let sequence=0;
 fetch.mock.mockImplementation(async()=>{
  if(sequence++===0)throw Error('Fixture failure for one live page');
  return Response.json({results:[],total_count:0});
 });
 const degraded=await brisbaneCouncilEvents(range);
 assert.equal(degraded.partial,true);
 assert.deepEqual(degraded.events,[]);
});
