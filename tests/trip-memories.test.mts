import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tripMemories} from '../src/utils/tripMemories.ts';
import type {SavedItinerary} from '../src/utils/pipItinerary.mjs';
import type {TripLifecycle} from '../src/utils/tripLifecycle.mjs';

test('memories keep plan, dated actual visits, and unconfirmed stops separate',()=>{
 const stop=(id:string)=>({id,title:'Same title',time:'09:00',category:'Other',estimate:null});
 const plan={startDate:'2026-12-30',days:[{id:'d1',day:1,items:[stop('visited'),stop('unchecked')]},{id:'d2',day:2,items:[stop('other')]}]} as SavedItinerary;
 const life:TripLifecycle={stage:'finished',visits:[{id:'off-plan',title:'Original place',date:'2026-12-30'},{id:'visited',title:'Actual place name',date:'2026-12-31'}],
  notes:[{date:'2026-12-31',text:'A good day'}],reviewedDates:['2026-12-31'],finishedOn:'2026-12-31',
  report:{from:'2026-12-30',to:'2026-12-31',days:2,planned:3,unconfirmed:2}};
 const frozen=JSON.stringify({plan,life});
 const m=tripMemories(plan,life);
 assert.deepEqual(m.rows.map(row=>[row.id,row.plannedDate,row.actualVisit?.date??null]),[
  ['visited','2026-12-30','2026-12-31'],['unchecked','2026-12-30',null],['other','2026-12-31',null],
 ]);
 assert.deepEqual(m.offPlanVisits.map(visit=>visit.id),['off-plan']);
 assert.equal(m.summary?.unconfirmed,2);
 assert.equal(m.notes[0].text,'A good day');
 assert.equal(m.cancellationHistory,null);
 assert.equal(JSON.stringify({plan,life}),frozen);
});
