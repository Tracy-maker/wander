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

test('day-by-day memory keeps visits on the actual date, including off-plan dates',async()=>{
 const {memoriesByDay}=await import('../src/utils/tripMemories.ts');
 const planned={id:'museum',title:'Museum',plannedDate:'2026-12-16',plannedTime:'09:00',actualVisit:{id:'museum',title:'Museum',date:'2026-12-17'}};
 const missing={id:'park',title:'Park',plannedDate:'2026-12-18',plannedTime:'',actualVisit:null};
 const offPlan={id:'pier',title:'Pier',date:'2026-12-20'};
 const m={rows:[planned,missing],visits:[planned.actualVisit,offPlan],offPlanVisits:[offPlan],notes:[],cancellationHistory:null,summary:null};
 const days=memoriesByDay(m);
 assert.deepEqual(days.map(d=>[d.date,d.planned.map(r=>r.id),d.recorded.map(r=>r.id),d.otherVisits.map(r=>r.id)]),[
  ['2026-12-16',['museum'],[],[]],['2026-12-17',[],['museum'],['museum']],['2026-12-18',['park'],[],[]],['2026-12-20',[],['pier'],['pier']],
 ]);
});
