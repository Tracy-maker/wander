import test from 'node:test';
import assert from 'node:assert/strict';
import {toPortableTrip} from '../src/utils/portableTrip.mjs';

const sample = {
 id: 'sample-trip', createdAt: '2026-12-11T00:00:00.000Z', startDate: '2026-12-12',
 destination: 'Tokyo', source: 'manual', currency: 'JPY', budget: 12000,
 conversation: [{role: 'You', text: 'DO NOT TRANSFER CHAT'}], expenses: [{amount: 999}],
 favorites: [{name: 'Not in this trip'}], locationHistory: [1, 2], email: 'example@example.test',
 days: [{items: [{title: 'Museum', time: '10:00', estimate: 1000, extra: 'unrelated',
  place: {id: 'museum', name: 'Museum', latitude: 35.7, longitude: 139.7, extra: 'unrelated'}}]}],
};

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
