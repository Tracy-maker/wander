import test from 'node:test';
import assert from 'node:assert/strict';
import {destinationBrief} from '../src/utils/destinationBrief.ts';
test('destination briefs are scoped to a verified city and country',()=>{
 assert.equal(destinationBrief({name:'Tokyo, Japan',country:'JP'})?.heading,'A little Tokyo');
 assert.equal(destinationBrief({name:'Melbourne',country:'AU'})?.heading,'A little Melbourne');
 assert.equal(destinationBrief({name:'Melbourne',country:'US'}),null);
 assert.equal(destinationBrief({name:'Osaka',country:'JP'}),null);
 assert.equal(destinationBrief(null),null);
});
