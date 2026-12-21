import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scenarioImpact} from '../src/utils/whatIfReview.ts';
import type {EditableActivity} from '../src/utils/pipItinerary.ts';

const item=(id:string,time='09:00–10:00'):EditableActivity=>({id,title:id,time,category:'Sightseeing',estimate:null});

test('What If impacts assign each original stop once and list replacements separately',()=>{
 const same=item('same'),moved=item('moved'),outdoor=item('outdoor'),indoor=item('indoor');
 const result=scenarioImpact([same,moved,outdoor],[same,{...moved,time:'10:00–11:00'},indoor]);
 assert.equal(result.kept,1);
 assert.deepEqual(result.adjusted.map(stop=>stop.id),['moved']);
 assert.deepEqual(result.setAside.map(stop=>stop.id),['outdoor']);
 assert.deepEqual(result.added.map(stop=>stop.id),['indoor']);
 assert.equal(result.kept+result.adjusted.length+result.setAside.length,3);
});

test('an unchanged itinerary is entirely kept; an empty comparison has no fabricated effects',()=>{
 assert.deepEqual(scenarioImpact([item('old')],[item('old')]),{kept:1,adjusted:[],setAside:[],added:[]});
 assert.deepEqual(scenarioImpact([],[]),{kept:0,adjusted:[],setAside:[],added:[]});
});
