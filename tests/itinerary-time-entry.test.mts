import test from 'node:test';
import assert from 'node:assert/strict';
import {applyMissingTimes,missingTimeEntryIds,proposeItineraryTimes,undoMissingTimes} from '../src/utils/itineraryTimeEntry.ts';
import {dayTimeSlot} from '../src/utils/tripClockTime.ts';
import type {SavedItinerary,EditableActivity} from '../src/utils/pipItinerary.ts';
const item=(id:string,time='',category='Sightseeing'):EditableActivity=>({id,title:id,time,category,estimate:null});
const plan:SavedItinerary={id:'p',name:'Nine stops',destination:'Melbourne, Australia',startDate:'2027-04-01',accommodation:'',transport:'Walk',currency:'AUD',budget:0,
 days:[{id:'d',day:1,items:[item('first','09:00–09:30'),item('blank1'),item('point','11:00'),item('blank2'),item('booked','','Reservation'),item('fixed','14:00–15:00','Event'),item('blank3'),item('blank4'),item('last','19:30–20:00')]}]};
const scope={life:{stage:'planning' as const,visits:[],reviewedDates:[]},context:{dayId:'d',localToday:'2027-03-30',localMinute:600,lockedIds:[],movableIds:[]},expenses:[]};
test('local Pip estimates preserve all nine activities, completed clocks and protected bookings; draft itself never writes',()=>{
 const before=structuredClone(plan);
 const edits=proposeItineraryTimes(plan,scope,540);
 assert.ok(Object.keys(edits).length>0);
 assert.ok(Object.keys(edits).every(id=>missingTimeEntryIds(plan,scope).includes(id)));
 assert.equal(Object.hasOwn(edits,'booked'),false);assert.equal(Object.hasOwn(edits,'point'),false);
 assert.deepEqual(plan,before);
 const rows=Object.entries(edits).map(([id,time])=>({stop:plan.days[0].items.find(i=>i.id===id)!,time}));
 const {days,undo}=applyMissingTimes(plan,scope,plan.days[0],plan.startDate,rows);
 assert.equal(days[0].items.length,9);
 assert.deepEqual(days[0].items.map(i=>i.id),plan.days[0].items.map(i=>i.id));
 assert.deepEqual(days[0].items.find(i=>i.id==='point'),plan.days[0].items[2]);
 assert.deepEqual(days[0].items.find(i=>i.id==='booked'),plan.days[0].items[4]);
 assert.deepEqual(undoMissingTimes({...plan,days},scope,undo),plan.days);
 assert.deepEqual(plan,before);
});
test('manual time edit accepts start-only, excludes stale snapshots and cannot overwrite a protected or filled stop',()=>{
 const stop=plan.days[0].items[1];
 const result=applyMissingTimes(plan,scope,plan.days[0],plan.startDate,[{stop,time:'10:00'}]);
 assert.equal(result.days[0].items[1].time,'10:00');
 assert.throws(()=>applyMissingTimes(plan,scope,plan.days[0],plan.startDate,[{stop:plan.days[0].items[4],time:'11:15'}]),/protected/);
 assert.throws(()=>applyMissingTimes({...plan,days:result.days},scope,plan.days[0],plan.startDate,[{stop,time:'10:15'}]),/changed/);
 assert.throws(()=>undoMissingTimes({...plan,days:result.days},{...scope,context:{...scope.context,lockedIds:[stop.id]}},result.undo),/changed/);
});
test('explicit draft start and manual rows are respected; no travel provider is needed',()=>{
 const edits=proposeItineraryTimes(plan,scope,14*60,{blank3:'15:30–17:00'});
 for(const [id,time] of Object.entries(edits)){
  assert.notEqual(id,'blank3');const slot=dayTimeSlot(time)!;
  assert.ok(slot.from>=14*60);
  assert.ok(slot.until<=15*60+30||slot.from>=17*60);
 }
 const none=proposeItineraryTimes(plan,{...scope,life:{...scope.life,stage:'finished'}},540);
 assert.deepEqual(none,{});
});
