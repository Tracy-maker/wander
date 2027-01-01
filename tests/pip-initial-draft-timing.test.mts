import test from 'node:test';
import assert from 'node:assert/strict';
import {initialDraftTiming} from '../src/utils/pipInitialDraftTiming.ts';
import type {PipReviewDraft} from '../src/utils/pipDraftReview.ts';
import type {EventCity} from '../src/utils/eventCities.mjs';

const city:EventCity={name:'Paris, France',country:'FR',lat:48.8566,lng:2.3522,zone:'Europe/Paris'};
const rows=[
 ['a','Museum','22:30–23:15','Museum'],
 ['b','Booked dinner','18:30–19:30','Reservation'],
 ['c','Manually set museum','15:00–16:00','Museum'],
 ['d','Theme park','23:30','Theme park'],
 ['e','Manual blank','','Sightseeing'],
 ['f','Gallery','','Sightseeing']
];
function fixture():PipReviewDraft{
 return {id:'qa',kind:'chat',updated:1,persistent:true,timingReview:{protectedIds:['c','e']},plan:{destination:city.name,destinationCity:city,name:'Paris draft',startDate:'2031-02-02',accommodation:'',transport:'Walk',budget:0,currency:'EUR',days:[{id:'day-1',day:1,items:rows.map(([id,title,time,category])=>({id,title,time,category,estimate:null}))}]}};
}
test('initial timing is immutable, preserves manual/fixed anchors and leaves theme park for later',()=>{
 const draft=fixture(),original=structuredClone(draft);
 const result=initialDraftTiming(draft,{city,localToday:'2031-02-01',localMinute:600});
 assert.deepEqual(draft,original);
 assert.equal(result.changed,true);assert.equal(result.needsReview,true);
 const items=result.plan.days[0].items;
 assert.deepEqual(items.map(i=>i.id).sort(),rows.map(r=>r[0]).sort());
 for(const id of ['b','c','e'])assert.deepEqual(items.find(i=>i.id===id),draft.plan.days[0].items.find(i=>i.id===id));
 assert.equal(items.find(i=>i.id==='d')!.time,'');
 assert.notEqual(items.find(i=>i.id==='a')!.time,'22:30–23:15');
 assert.ok(result.days[0].draft.unplaced.some(i=>i.id==='d'));
});
test('legacy drafts protect all pre-existing times and do not force timing review',()=>{
 const draft=fixture();delete draft.timingReview;
 const result=initialDraftTiming(draft,{city,localToday:'2031-02-01'});
 for(const stop of draft.plan.days[0].items.filter(i=>i.time))assert.deepEqual(result.plan.days[0].items.find(i=>i.id===stop.id),stop);
 assert.equal(result.needsReview,false);
});
test('guided draft is unchanged',()=>{
 const draft=fixture();draft.kind='guided';
 const result=initialDraftTiming(draft,{city,localToday:'2031-02-01'});
 assert.equal(result.changed,false);assert.deepEqual(result.plan,draft.plan);
});
