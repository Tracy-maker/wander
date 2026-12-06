import {test} from 'node:test';
import assert from 'node:assert/strict';
import {worldClockGreeting} from '../src/utils/worldTime.mjs';
test('world clock titles change at every local time boundary',()=>{const cases=[[0,'Hello, night owl!'],[4,'Hello, night owl!'],[5,'Good morning, explorer!'],[10,'Good morning, explorer!'],[11,'Hello, midday sunshine!'],[13,'Hello, midday sunshine!'],[14,'Good afternoon, explorer!'],[16,'Good afternoon, explorer!'],[17,'Good evening, explorer!'],[20,'Good evening, explorer!'],[21,'Hello, night owl!'],[23,'Hello, night owl!']];for(const [hour,title] of cases)assert.equal(worldClockGreeting(new Date(2026,11,6,hour)),title);});
