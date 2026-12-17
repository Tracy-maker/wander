import assert from 'node:assert/strict';
import test from 'node:test';
import {offlineRegionalEvents} from '../server/events/offline-regional-events.mts';
import type {EventRange} from '../server/events/providers.mts';

const on=new Date('2026-12-17T10:00:00Z');
const row={id:'one',city:'Published city',date:'2026-12-20',lat:48.8,lng:2.03,
 title:'Fixture only',address:'Fixture hall',category:'Arts',publisher:'Fixture publisher',url:'https://example.invalid'};
const config={id:'fixture',name:'Fixture',credits:()=>'',publisherLink:false};
const snapshot={country:'FR',zone:'Europe/Paris',checkedOn:'2026-12-16',expiresOn:'2026-12-31',events:[row]};
const range=(changes:Partial<EventRange>={}):EventRange=>({
 city:'The user’s nearby municipality',country:'FR',zone:'Europe/Paris',
 point:{lat:48.8,lng:2.05},from:'2026-12-20',to:'2026-12-22',...changes,
} as EventRange);

test('current snapshots still require locality and nearby coordinates',()=>{
 const select=offlineRegionalEvents(snapshot,config);
 assert.equal(select(range(),on).events.length,0);
 assert.equal(select(range({city:'Published city, France'}),on).events.length,1);
 assert.equal(select(range({city:'Published city',point:{lat:49.2,lng:2.1}}),on).events.length,0);
});

test('trusted geofences allow nearby municipalities without an alias, but require source scope as well as proximity',()=>{
 const areas=[{south:48.6,west:2,north:49.3,east:2.5},{south:48.7,west:2,north:48.9,east:2.25}];
 const select=offlineRegionalEvents({...snapshot,events:[row,{...row,id:'outside-county',lng:1.99},
  {...row,id:'outside-proximity',lat:49.2}, {...row,id:'invalid-point',lat:NaN}]},
 {...config,matching:{kind:'geographic',bounds:areas}});
 assert.deepEqual(select(range(),on).events.map(e=>e.id),['fixture:one']);
 assert.equal(select(range({point:{lat:48.8,lng:1.99}}),on).events.length,0);
 assert.equal(select(range({country:'CH'}),on).events.length,0);
 assert.equal(select(range({zone:'Europe/Rome'}),on).events.length,0);
 assert.equal(select(range({from:'2026-12-21'}),on).events.length,0);
 assert.equal(select(range(),new Date('2027-01-01T10:00:00Z')).events.length,0);
});

test('dateline geofence supports nearby coordinates on opposite longitude signs without accepting remote points',()=>{
 const select=offlineRegionalEvents({...snapshot,country:'FJ',zone:'Pacific/Fiji',events:[{...row,lat:-17,lng:179.98}]},
  {...config,matching:{kind:'geographic',bounds:[{south:-18,west:179.8,north:-16,east:-179.8}]}});
 const local=range({country:'FJ',zone:'Pacific/Fiji',point:{lat:-17,lng:-179.97}});
 assert.equal(select(local,on).events.length,1);
 assert.equal(select({...local,point:{lat:-17,lng:0}},on).events.length,0);
});
