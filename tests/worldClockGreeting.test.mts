import {test} from 'node:test';
import assert from 'node:assert/strict';
import {worldClockGreeting} from '../src/utils/worldTime.mjs';
test('world clock titles change at every local time boundary',()=>{const cases=[[0,'Hello, night owl!'],[4,'Hello, night owl!'],[5,'Good morning, traveler!'],[10,'Good morning, traveler!'],[11,'Happy lunchtime, traveler!'],[13,'Happy lunchtime, traveler!'],[14,'Good afternoon, traveler!'],[16,'Good afternoon, traveler!'],[17,'Good evening, traveler!'],[20,'Good evening, traveler!'],[21,'Hello, night owl!'],[23,'Hello, night owl!']] as const;for(const [hour,title] of cases)assert.equal(worldClockGreeting(new Date(2026,11,6,hour)),title);});
