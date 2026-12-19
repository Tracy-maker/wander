import test from 'node:test';
import assert from 'node:assert/strict';
import {nextTransitDeparture} from '../src/utils/transitDayTiming.ts';
const date='2026-12-17';
test('an ordered connection uses arrival time, rounded forward to a whole minute',()=>{
 assert.equal(nextTransitDeparture(date,'09:00',date+'T09:21:00+08:00'),'09:21');
 assert.equal(nextTransitDeparture(date,'09:00',date+'T09:21:01.025+08:00'),'09:22');
 assert.equal(nextTransitDeparture(date,'09:00',date+'T09:21:00.001+08:00'),'09:22');
});
test('a future named stop end beats arrival; a late arrival never leaves earlier',()=>{
 assert.equal(nextTransitDeparture(date,'09:00',date+'T09:21:00+08:00','9:30–10:00'),'10:00');
 assert.equal(nextTransitDeparture(date,'09:00',date+'T09:21:00+08:00','9:40'),'09:40');
 assert.equal(nextTransitDeparture(date,'09:00',date+'T10:04:00+08:00','09:30 - 10:00'),'10:04');
});
test('missing, impossible or next-day arrivals do not invent a usable connection',()=>{
 assert.equal(nextTransitDeparture(date,'09:00',undefined),null);
 assert.equal(nextTransitDeparture(date,'09:00',date+'T08:59:00+08:00'),null);
 assert.equal(nextTransitDeparture(date,'09:00','2026-12-18T00:22:00+08:00'),null);
 assert.equal(nextTransitDeparture(date,'09:00',date+'T23:59:45+08:00'),null);
 assert.equal(nextTransitDeparture(date,'09:00',date+'T23:30:00+08:00','23:45–00:15'),null);
});
