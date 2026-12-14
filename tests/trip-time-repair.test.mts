import assert from 'node:assert/strict';
import test from 'node:test';
import {applyTripTimeRepair,reviewTripTimeRepair,tripTimeRepairOptions} from '../src/utils/tripTimeRepair.ts';
import type {TimeRepairLife,TimeRepairScope} from '../src/utils/tripTimeRepair.ts';
import type {EditableActivity,SavedItinerary} from '../src/utils/pipItinerary.mjs';

const stop=(id:string,time:string,category='Indoor'):EditableActivity=>({id,title:id,time,category,estimate:5,place:{id,name:id,latitude:35.68,longitude:139.65}});
const scope:TimeRepairScope={dayId:'first',date:'2030-06-12',stopIds:['walk','gallery']};
const clock={date:'2030-06-11',minute:720};
const planning:TimeRepairLife={stage:'planning',visits:[]};
const day={id:'first',day:1,items:[stop('walk','09:00–10:30','Outdoor'),stop('gallery','10:00–11:00'),stop('lunch','Noon','Food')]};
const other={id:'second',day:2,items:[stop('park','10:30')]};
const plan:Pick<SavedItinerary,'id'|'destination'|'startDate'|'days'>={id:'sample',destination:'Tokyo, Japan',startDate:scope.date,days:[day,other]};

test('safe alternative follows a recorded time range, preserves duration and reports unknown times',()=>{
 const options=tripTimeRepairOptions(plan,scope,planning,clock);
 assert.ok(options.find(r=>r.id==='gallery')?.times.includes('10:30–11:30'));
 assert.ok(!options.find(r=>r.id==='gallery')?.times.includes('10:15–11:15'));
 const proposal=reviewTripTimeRepair(plan,scope,planning,clock,'gallery','10:30–11:30');
 assert.equal(proposal.unchecked,1);
 assert.equal(plan.days[0].items[1].time,'10:00–11:00');
 assert.deepEqual(proposal.after,{...day.items[1],time:'10:30–11:30'});
 const next=applyTripTimeRepair(plan,planning,clock,proposal);
 assert.equal(next[1],other);
 assert.equal(next[0].items[0],day.items[0]);
 assert.deepEqual(next[0].items[1],proposal.after);
 assert.throws(()=>reviewTripTimeRepair(plan,scope,planning,clock,'gallery','10:30'),/no longer available/i);
 assert.throws(()=>reviewTripTimeRepair(plan,scope,planning,clock,'gallery','10:15–11:15'),/no longer available/i);
});

test('stale day, different trip and ended time cannot be confirmed',()=>{
 const proposal=reviewTripTimeRepair(plan,scope,planning,clock,'gallery','10:30–11:30');
 const edited={...plan,days:[{...day,items:[...day.items,stop('snack','12:00')]},other]};
 assert.throws(()=>applyTripTimeRepair(edited,planning,clock,proposal),/changed after preview/i);
 assert.throws(()=>applyTripTimeRepair({...plan,id:'different'},planning,clock,proposal),/different trip/i);
 assert.throws(()=>applyTripTimeRepair(plan,planning,{date:scope.date,minute:605},proposal),/future stop/i);
 assert.throws(()=>applyTripTimeRepair(plan,{...planning,stage:'finished'},clock,proposal),/no longer available/i);
 assert.throws(()=>applyTripTimeRepair(plan,planning,{date:'2030-06-13',minute:25},proposal),/no longer available/i);
});

test('visited and dated event stops are excluded, and only one of the confirmed pair is eligible',()=>{
 const visited:TimeRepairLife={stage:'traveling',visits:[{id:'gallery',date:scope.date,title:'Gallery'}]};
 const events={...plan,days:[{...day,items:[{...day.items[0],category:'Event'},day.items[1],day.items[2]]},other]};
 assert.deepEqual(tripTimeRepairOptions(events,scope,visited,clock),[]);
 assert.throws(()=>reviewTripTimeRepair(plan,scope,visited,clock,'gallery','10:30–11:30'),/unvisited/i);
 assert.throws(()=>reviewTripTimeRepair(events,scope,planning,clock,'walk','10:45–12:15'),/fixed event time/i);
 assert.throws(()=>reviewTripTimeRepair(plan,scope,planning,clock,'lunch','13:00'),/future stop/i);
});
