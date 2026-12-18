import assert from 'node:assert/strict';
import test from 'node:test';
import {municipalEventBatch,municipalEventSourceName} from '../server/events/municipal-snapshots.mts';
import snapshot from '../server/events/data/nyc-parks-events.json' with {type:'json'};
import {addDays} from '../src/utils/eventCities.mjs';
import {planEventSources} from '../server/events/providers.mts';

const q={city:'New York City, United States',country:'US',zone:'America/New_York',point:{lat:40.7128,lng:-74.006},
 from:snapshot.checkedOn,to:addDays(snapshot.checkedOn,2)};
const now=new Date(snapshot.checkedOn+'T17:00:00Z');
const expected=snapshot.events.filter(row=>row.date>=q.from&&row.date<=q.to);
test('NYC Parks snapshots are actual scoped dated records, not predicted sessions or prices',()=>{
 const batch=municipalEventBatch(q,now);
 const rows=batch.events.filter(e=>e.source==='NYC Parks (open-data snapshot)');
 assert.ok(batch.limitedScope&&rows.length>5);
 const witness=expected.find(e=>e.title==='44th Annual Wreath Interpretations at the Arsenal Gallery')??expected[0];
 assert.ok(witness,'the reviewed snapshot must provide a dated witness');
 assert.ok(rows.some(e=>e.title===witness.title&&e.start===witness.date&&e.venue===witness.venue&&e.url===witness.url));
 assert.ok(rows.every(e=>e.start===e.end&&e.venue&&e.cost==='unknown'&&e.url.startsWith('https://www.nycgovparks.org/events/')));
 assert.equal(municipalEventBatch({...q,city:'Manhattan',admin:'US-NY'},now).events.length,batch.events.length);
 assert.deepEqual(municipalEventBatch({...q,city:'Toronto',country:'CA',zone:'America/Toronto',point:{lat:43.65,lng:-79.38}},now).events,[]);
 assert.deepEqual(municipalEventBatch({...q,city:'New Jersey',admin:'US-NJ'},now).events,[]);
 assert.deepEqual(municipalEventBatch({...q,city:'Far from NYC',point:{lat:42.1,lng:-74}},now).events,[]);
 assert.deepEqual(municipalEventBatch(q,new Date(addDays(snapshot.expiresOn,1)+'T17:00:00Z')).events,[]);
 assert.deepEqual(municipalEventBatch(q,new Date(addDays(snapshot.checkedOn,-1)+'T17:00:00Z')).events,[]);
});
test('provider registry selects the shared municipal batch without requiring a key',t=>{
 t.mock.timers.enable({apis:['Date'],now});
 const providers=planEventSources(q,{});
 assert.ok(providers.some(source=>source.name===municipalEventSourceName));
});
