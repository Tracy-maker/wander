import test from 'node:test';
import assert from 'node:assert/strict';
import {toPortableTrip} from '../src/utils/portableTrip.mjs';
import {copyMissingBackupTrips,encodeDeviceBackup,parseDeviceBackup,readDeviceBackup,restoreDeviceBackup} from '../src/utils/deviceBackup.mjs';
import {itineraryKey} from '../src/utils/pipItinerary.mjs';
import {readCloudTrips,saveTripToDevice,setCloudTrip} from '../src/utils/tripSync.mjs';

const sample = {
 id: 'sample-trip', createdAt: '2026-12-11T00:00:00.000Z', startDate: '2026-12-12',
 destination: 'Tokyo', source: 'manual', currency: 'JPY', budget: 12000,
 conversation: [{role: 'You', text: 'DO NOT TRANSFER CHAT'}], expenses: [{amount: 999}],
 favorites: [{name: 'Not in this trip'}], locationHistory: [1, 2], email: 'example@example.test',
 days: [{items: [{title: 'Museum', time: '10:00', estimate: 1000, extra: 'unrelated',
  place: {id: 'museum', name: 'Museum', latitude: 35.7, longitude: 139.7, extra: 'unrelated'}}]}],
};

const arrival = {date:sample.startDate,departureDate:'2026-12-11',time:'19:00',planThatDay:true};
const overnightPlan = {...sample,departureCity:'  Osaka, Japan  ',arrival:{...arrival,privateNote:'Do not transfer'}};
function fixtureStorage(entries=[]) {
 const values=new Map(entries);
 return {
  get length(){return values.size;},
  key:i=>[...values.keys()][i]??null,
  getItem:key=>values.get(key)??null,
  setItem:(key,value)=>values.set(key,value),
  removeItem:key=>values.delete(key),
 };
}

test('transfers trip itinerary, planned budget, and confirmed stops only', () => {
 const trip = toPortableTrip(sample);
 assert.equal(trip.budget, 12000);
 assert.equal(trip.days[0].items[0].place.name, 'Museum');
 assert.equal(trip.days[0].items[0].place.latitude, 35.7);
 for (const key of ['conversation', 'expenses', 'favorites', 'locationHistory', 'email']) assert.ok(!(key in trip));
 assert.ok(!JSON.stringify(trip).includes('unrelated'));
 assert.deepEqual(toPortableTrip(trip), trip);
});

test('rejects demo, malformed identifiers and damaged dates', () => {
 for (const patch of [{id: 'preview'}, {id: 'a/b'}, {createdAt: 'bad'}, {startDate: '2026-02-30'}, {days: []}]) {
  assert.throws(() => toPortableTrip({...sample, ...patch}));
 }
});

test('round trips an individual cloud itinerary with arrival details and no private data', () => {
 const revision1={schema:1,revision:1,trips:setCloudTrip({revision:0,trips:[]},overnightPlan)};
 const parsed=readCloudTrips(JSON.parse(JSON.stringify(revision1)));
 const storage=fixtureStorage();
 saveTripToDevice(storage,parsed.trips[0]);
 const saved=JSON.parse(storage.getItem(itineraryKey))[0];
 assert.equal(saved.departureCity,'Osaka, Japan');
 assert.deepEqual(saved.arrival,arrival);
 assert.ok(!JSON.stringify(revision1).includes('Do not transfer'));
 for(const key of ['conversation','expenses','favorites','locationHistory','email'])assert.ok(!(key in parsed.trips[0]));
});

test('exports, restores and copies a device backup with overnight arrival and legacy trips', () => {
 const openDay={date:sample.startDate,departureDate:'2026-12-11',planThatDay:false};
 const older={...sample,id:'legacy'};
 const entries=fixtureStorage([[itineraryKey,JSON.stringify([{...overnightPlan,arrival:openDay},older])],['unrelated','not backed up']]);
 const backup=encodeDeviceBackup(readDeviceBackup(entries));
 const restored=fixtureStorage();
 restoreDeviceBackup(restored,parseDeviceBackup(backup));
 const [imported,legacy]=JSON.parse(restored.getItem(itineraryKey));
 assert.equal(imported.departureCity,'Osaka, Japan');
 assert.deepEqual(imported.arrival,openDay);
 assert.ok(!Object.hasOwn(legacy,'arrival'));
 assert.ok(!Object.hasOwn(legacy,'departureCity'));
 assert.equal(restored.getItem('unrelated'),null);

 const existing={...older,destination:'Taipei'};
 const copied=fixtureStorage([[itineraryKey,JSON.stringify([existing])],['unrelated','keep']]);
 assert.equal(copyMissingBackupTrips(copied,backup),1);
 const [unchanged,added]=JSON.parse(copied.getItem(itineraryKey));
 assert.deepEqual(unchanged,existing);
 assert.deepEqual(added.arrival,openDay);
 assert.equal(copied.getItem('unrelated'),'keep');
});

test('never invents legacy timing or accepts incompatible arrival dates and times', () => {
 const legacy=readCloudTrips({schema:1,revision:1,trips:[sample]}).trips[0];
 assert.ok(!Object.hasOwn(legacy,'departureCity'));
 assert.ok(!Object.hasOwn(legacy,'arrival'));
 for(const patch of [{date:'2026-12-13'},{time:'25:00'},{time:undefined}]){
  assert.ok(!Object.hasOwn(toPortableTrip({...overnightPlan,arrival:{...arrival,...patch}}),'arrival'));
 }
});

test('carries a stated free or later intent but never assumes one for a legacy zero budget', () => {
 for (const budgetIntent of ['free','later']) {
  const trip=toPortableTrip({...sample,budget:0,budgetIntent});
  assert.equal(trip.budgetIntent,budgetIntent);
  assert.deepEqual(toPortableTrip(trip),trip);
 }
 for (const patch of [{budget:0},{budget:0,budgetIntent:'unknown'},{budgetIntent:'free'}]) {
  assert.ok(!Object.hasOwn(toPortableTrip({...sample,...patch}),'budgetIntent'));
 }
 const plans=[{...sample,budget:0,budgetIntent:'free'},{...sample,id:'old-zero',budget:0}];
 const restored=JSON.parse(parseDeviceBackup(encodeDeviceBackup({schema:1,entries:{[itineraryKey]:JSON.stringify(plans)}})).entries[itineraryKey]);
 assert.equal(restored[0].budgetIntent,'free');
 assert.ok(!Object.hasOwn(restored[1],'budgetIntent'));
});
