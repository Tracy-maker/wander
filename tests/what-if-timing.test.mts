import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeLessTime,proposeSleep} from '../src/utils/whatIfTiming.ts';
import type {EditableActivity,SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {SimulationContext} from '../src/utils/whatIfSimulation.ts';
import type {TripLifecycle} from '../src/utils/tripLifecycle.ts';

const stop=(id:string,time:string):EditableActivity=>({id,time,title:id,estimate:null,category:'Activity',
 place:{id:'p-'+id,name:id,latitude:48.8566,longitude:2.3522}});
function fixture(){
 const plan:SavedItinerary={id:'trip',name:'Trip',destination:'Paris, France',startDate:'2027-06-01',
  accommodation:'',transport:'',currency:'EUR',budget:300,days:[
   {id:'day',day:1,items:[stop('a','09:00–09:45'),stop('b','10:00–11:00'),stop('c','13:00–14:00')]},
   {id:'other',day:2,items:[stop('d','15:00–16:00')]},
  ]};
 const life:TripLifecycle={stage:'planning',reviewedDates:[],visits:[],notes:[],finishedOn:'',report:null};
 const c:SimulationContext={dayId:'day',localToday:'2027-05-31',movableIds:['a','b','c'],lockedIds:[]};
 return {plan,life,c};
}
test('Sleep more proposes a later start while keeping durations, existing transfer gaps and bookings',()=>{
 const {plan,life,c}=fixture();
 plan.days[0].items[2].category='Reservation';
 const original=structuredClone(plan);
 const result=proposeSleep(plan,life,c,9*60+30);
 assert.equal(result.status,'ready');
 if(result.status!=='ready')return;
 assert.deepEqual(result.items.map(item=>item.time),['09:30–10:15','10:30–11:30','13:00–14:00']);
 assert.deepEqual(result.items.map(({time:_,...item})=>item),original.days[0].items.map(({time:_,...item})=>item));
 assert.equal(result.previewOnly,undefined);
 assert.deepEqual(plan,original);
});
test('Sleep more uses schedule-only preview if the visit duration is unknown',()=>{
 const {plan,life,c}=fixture();
 plan.days[0].items[0].time='09:00';
 const result=proposeSleep(plan,life,c,9*60+30);
 assert.equal(result.status,'ready');
 if(result.status==='ready')assert.match(result.previewOnly??'',/start and end/);
});
test('Sleep more rejects a conflicting delayed start, missing pin on shifted stop and overflow',()=>{
 const {plan,life,c}=fixture();
 assert.equal(proposeSleep(plan,life,{...c,lockedIds:['b']},10*60).status,'unavailable');
 assert.equal(proposeSleep(plan,life,c,23*60+58).status,'unavailable');
 delete plan.days[0].items[0].place;
 assert.equal(proposeSleep(plan,life,c,9*60+30).status,'unavailable');
});
test('Less time proposes the full prefix by deadline, without shortening visits or changing saved data',()=>{
 const {plan,life,c}=fixture(), original=structuredClone(plan);
 const result=proposeLessTime(plan,life,c,13*60+30);
 assert.equal(result.status,'ready');
 if(result.status!=='ready')return;
 assert.equal(result.summary,'Finish the last stop at 11:00 and keep 2 stops.');
 assert.deepEqual(result.items,original.days[0].items.slice(0,2));
 assert.deepEqual(plan,original);
});
test('Less time will not discard a fixed, paid/locked, visited or non-opt-in stop',()=>{
 const {plan,life,c}=fixture(),target=12*60;
 assert.equal(proposeLessTime(plan,life,{...c,movableIds:['a','b']},target).status,'unavailable');
 assert.equal(proposeLessTime(plan,life,{...c,lockedIds:['c']},target).status,'unavailable');
 assert.equal(proposeLessTime(plan,{...life,visits:[{id:'c',date:plan.startDate,title:'c'}]},c,target).status,'unavailable');
 plan.days[0].items[2].eventListing={id:'ticket',start:plan.startDate,end:plan.startDate};
 assert.equal(proposeLessTime(plan,life,c,target).status,'unavailable');
});
test('Both protect past/current days, already-traveling or reviewed trips and bad clock inputs',()=>{
 const {plan,life,c}=fixture();
 for (const [proposal,minute] of [[proposeSleep,9*60+30],[proposeLessTime,12*60]] as const){
  assert.equal(proposal(plan,life,{...c,localToday:plan.startDate},minute).status,'unavailable');
  assert.equal(proposal(plan,{...life,stage:'traveling'},c,minute).status,'unavailable');
  assert.equal(proposal(plan,{...life,reviewedDates:[plan.startDate]},c,minute).status,'unavailable');
  assert.equal(proposal(plan,life,c,NaN).status,'unavailable');
  assert.equal(proposal({...plan,arrival:{date:plan.startDate,planThatDay:false}},life,c,minute).status,'unavailable');
  assert.equal(proposal({...plan,arrival:{date:plan.startDate,planThatDay:true,time:'10:00'}},life,c,minute).status,'unavailable');
 }
});
test('Less time never treats a point-only label as an end time or returns an empty itinerary',()=>{
 const {plan,life,c}=fixture();
 assert.equal(proposeLessTime(plan,life,c,9*60+15).status,'unavailable');
 assert.equal(proposeLessTime(plan,life,c,14*60).status,'unavailable');
 plan.days[0].items[2].time='13:00';
 assert.equal(proposeLessTime(plan,life,c,14*60).status,'unavailable');
});
