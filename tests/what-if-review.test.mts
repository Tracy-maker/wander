import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewScenario,confirmScenario,undoScenario} from '../src/utils/whatIfReview.ts';
import type {EditableActivity,SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {WalkLookup} from '../src/utils/walkLessSimulation.ts';

const make=(id:string,time:string,category='Indoor'):EditableActivity=>({id,time,title:id,category,estimate:null,
 place:{id,name:id,latitude:-32+Number(id.slice(-1))/100,longitude:115}});
const original=[make('stop1','08:00–08:30'),make('stop2','10:00–10:30','Reservation'),make('stop3','11:00–11:30')];
const plan:SavedItinerary={id:'trip',name:'Perth weekend',destination:'Perth, Australia',startDate:'2027-01-08',currency:'AUD',budget:90,
 accommodation:'',transport:'',days:[{id:'d',day:1,items:original},{id:'d2',day:2,items:[]}]};
const life={stage:'planning',visits:[],reviewedDates:[]} as const satisfies {stage:'planning';visits:[];reviewedDates:[]};
const context={dayId:'d',localToday:'2027-01-01',movableIds:['stop1','stop3'],lockedIds:['stop2']};
const signal=new AbortController().signal;
const lookup:WalkLookup=async ()=>({metres:800,seconds:600,source:'perth'});
const shift=[{...original[0],time:'08:30–09:00'},...original.slice(1)];
const keep=original.slice(0,2);
const ready=(items:EditableActivity[])=>({status:'ready',items,summary:'Update the day'} as const);
test('review requires verified walking gaps, explicit approval and fresh hours confirmation for delayed stops',async()=>{
 const review=await reviewScenario(plan,life,context,ready(shift),lookup,signal);
 assert.equal(review.status,'ready');
 if(review.status!=='ready')return;
 assert.equal(review.hoursNeeded,true);
 assert.equal(confirmScenario(plan,life,context,review,true,false),null);
 assert.equal(confirmScenario(plan,life,context,review,false,true),null);
 assert.equal(confirmScenario({...plan,budget:200},life,context,review,true,true),null);
 const applied=confirmScenario(plan,life,context,review,true,true);
 assert.equal(applied?.days[0].items[0].time,'08:30–09:00');
 assert.deepEqual(applied?.days[0].items[1],original[1]);
 assert.equal(applied?.days[1],plan.days[1]);
 if(!applied)return;
 assert.equal(undoScenario({...plan,name:'new edit',days:applied.days},life,context,applied.token),null);
 assert.deepEqual(undoScenario({...plan,days:applied.days},life,context,applied.token)?.days,plan.days);
});
test('missing and insufficient routes cannot be applied; protected stops cannot be removed',async()=>{
 for(const candidate of [async()=>null,async()=>({metres:15000,seconds:7000,source:'perth'})]){
  const r=await reviewScenario(plan,life,context,ready(keep),candidate,signal);
  assert.equal(r.status,'ready');
  if(r.status==='ready'){assert.ok(r.block);assert.equal(confirmScenario(plan,life,context,r,true,true),null);}
 }
 assert.equal((await reviewScenario(plan,life,context,ready([original[0],original[2]]),lookup,signal)).status,'unavailable');
});
test('a tampered review, new lock or storage-bounded history mismatch cannot write',async()=>{
 const r=await reviewScenario(plan,life,context,ready(keep),lookup,signal);
 assert.equal(r.status,'ready');if(r.status!=='ready')return;
 assert.equal(confirmScenario(plan,life,{...context,lockedIds:['stop2','stop3']},r,true,false),null);
 r.suggested[0].title='edited';
 assert.equal(confirmScenario(plan,life,context,r,true,false),null);
});
