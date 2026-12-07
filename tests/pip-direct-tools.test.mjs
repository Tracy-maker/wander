import {test} from 'node:test';
import assert from 'node:assert/strict';
import {directClock} from '../src/utils/pipDirectTools.mjs';
const date=new Date('2026-12-07T12:00:00Z');
test('explicit time questions work without a model',()=>{assert.match(directClock('What time is it in Tokyo?',date).text,/21:00:00/);assert.match(directClock('东京现在几点了？',date).text,/21:00:00/);assert.match(directClock('What is the local time in New York?',date).text,/07:00:00/);});
test('does not intercept general or ambiguous requests',()=>{for(const q of ['Plan a trip to Tokyo','What time is it in Atlantis?','Tokyo weather','What time is it in Tokyo and London?'])assert.equal(directClock(q,date),null);});
