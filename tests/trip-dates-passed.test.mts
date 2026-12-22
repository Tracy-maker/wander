import assert from 'node:assert/strict';
import test from 'node:test';
import {tripDatesPassed} from '../src/utils/tripDatesPassed.ts';

test('last travel date includes the entire destination-local day',()=>{
 const day='2027-01-20',zone='Australia/Perth';
 assert.equal(tripDatesPassed(day,zone,new Date('2027-01-20T15:59:59Z')),false);
 assert.equal(tripDatesPassed(day,zone,new Date('2027-01-20T16:00:00Z')),true);
 assert.equal(tripDatesPassed('2027-01-21',zone,new Date('2027-01-20T16:00:00Z')),false);
});

test('destination-local midnight follows DST and avoids guessing missing timezones',()=>{
 const now=new Date('2027-03-15T04:00:00Z');
 assert.equal(tripDatesPassed('2027-03-14','America/New_York',now),true);
 assert.equal(tripDatesPassed('2027-03-14','America/Los_Angeles',now),false);
 assert.equal(tripDatesPassed('2027-03-14','unknown-zone',now),false);
 assert.equal(tripDatesPassed('2027-03-14',undefined,now),false);
 assert.equal(tripDatesPassed('2027-02-29','UTC',now),false);
});
