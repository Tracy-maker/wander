import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeRain,proposeSkip,stopChangeProtection} from '../src/utils/whatIfStops.ts';
import {proposeSleep,proposeLessTime} from '../src/utils/whatIfTiming.ts';
import {proposeSpendLess} from '../src/utils/whatIfBudget.ts';
import {reviewScenario,confirmScenario,undoScenario} from '../src/utils/whatIfReview.ts';
import {simulateWalkLess,confirmWalkLess,undoWalkLess,type WalkLookup,type WalkQuery} from '../src/utils/walkLessSimulation.ts';
import type {EditableActivity,SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {SimulationContext} from '../src/utils/whatIfSimulation.ts';
import type {TripLifecycle} from '../src/utils/tripLifecycle.ts';
import type {Expense} from '../src/utils/tripPlan.ts';

const date='2027-01-01',signal=new AbortController().signal;
const stop=(id:string,time:string,i:number,category='Indoor'):EditableActivity=>({id,title:id,category,time,estimate:null,
 place:{id,name:id,latitude:-32+i/100,longitude:115}});
function fixture(){
 const items=[stop('Breakfast','08:00–08:30',0,'Breakfast'),stop('Outdoor market','09:40–10:30',1,'Outdoor'),
  stop('Optional gallery','11:30–12:00',2,'Outdoor'),stop('Reserved museum','14:00–15:00',3,'Reservation'),
  stop('Walk in park','16:00–17:00',4,'Outdoor')];
 Object.assign(items[2],{estimate:25,optionalUnpaidEstimateCurrency:'AUD'});
 const plan:SavedItinerary={id:'trip',name:'Perth trip',destination:'Perth, Australia',startDate:date,currency:'AUD',budget:100,
  accommodation:'',transport:'',days:[{id:'d',day:1,items},{id:'d2',day:2,items:[stop('Other day','16:00–17:00',6)]}]};
 const life:TripLifecycle={stage:'traveling',visits:[{id:'Breakfast',title:'Breakfast',date}],reviewedDates:[],notes:[],finishedOn:'',report:null};
 const c:SimulationContext={dayId:'d',localToday:date,localMinute:600,movableIds:items.map(x=>x.id),lockedIds:[]};
 const paid={id:'receipt',name:'Walk in park admission',amount:1600,currency:'AUD',day:'2026-12-30',category:'Other',itineraryId:'trip'} as Expense;
 return {items,plan,life,c,paid};
}
const lookup:WalkLookup=async()=>({metres:500,seconds:300,source:'perth'});
test('Five scenario proposals use remaining local time, protecting breakfast, an ongoing market, booking and payments',()=>{
 const {items,plan,life,c,paid}=fixture();
 const exact=structuredClone(plan);
 const rain=proposeRain(plan,life,c,{expenses:[paid]});
 assert.equal(rain.status,'ready');
 if(rain.status==='ready')assert.deepEqual(rain.items.map(i=>i.id),[items[0],items[1],items[3],items[4]].map(i=>i.id));
 const sleep=proposeSleep(plan,life,c,12*60);
 assert.equal(sleep.status,'ready');
 if(sleep.status==='ready'){
  assert.deepEqual(sleep.items.slice(0,2),items.slice(0,2));
  assert.equal(sleep.items[2].time,'12:00–12:30');
  assert.deepEqual(sleep.items[3],items[3]);
 }
 const hours=proposeLessTime(plan,life,c,15*60+30);
 assert.equal(hours.status,'ready');
 if(hours.status==='ready')assert.deepEqual(hours.items,items.slice(0,4));
 assert.equal(proposeLessTime(plan,life,c,12*60).status,'unavailable','fixed reservation prevents removal');
 const spend=proposeSpendLess(plan,life,c,20,{expenses:[paid]});
 assert.equal(spend.status,'ready');
 if(spend.status==='ready')assert.deepEqual(spend.items.map(i=>i.id),[items[0],items[1],items[3],items[4]].map(i=>i.id));
 for(const item of [items[0],items[1],items[3],items[4]])assert.equal(proposeSkip(plan,life,c,item.id,[paid]).status,'unavailable');
 assert.equal(proposeSkip(plan,life,c,items[2].id,[paid]).status,'ready');
 assert.deepEqual(plan,exact);
});
test('Date/clock fail closed and later days of active trips remain eligible',()=>{
 const {items,plan,life,c}=fixture(), id=items[2].id;
 for(const localMinute of [undefined,-1,NaN,690])assert.equal(proposeSkip(plan,life,{...c,localMinute},id).status,'unavailable');
 assert.equal(proposeSkip(plan,life,{...c,localToday:'2027-01-02'},id).status,'unavailable');
 assert.equal(proposeSkip(plan,{...life,stage:'finished'},c,id).status,'unavailable');
 assert.equal(proposeSkip(plan,{...life,reviewedDates:[date]},c,id).status,'unavailable');
 assert.equal(proposeSkip(plan,{...life,stage:'planning'},c,id).status,'ready','calendar time, not Start trip, governs protection');
 assert.equal(proposeSkip(plan,life,{...c,localToday:'2026-12-31'},id).status,'ready');
 assert.ok(stopChangeProtection({...items[2],time:'This afternoon'},life,c,plan,date));
});
test('Apply rechecks the clock, and Undo cannot resurrect a skipped activity once its start passes',async()=>{
 const {items,plan,life,c}=fixture();
 const r=await reviewScenario(plan,life,c,proposeSkip(plan,life,c,items[2].id),lookup,signal);
 assert.equal(r.status,'ready');
 if(r.status!=='ready')return;
 assert.equal(confirmScenario(plan,life,{...c,localMinute:690},r,true,true),null);
 const changed=confirmScenario(plan,life,{...c,localMinute:605},r,true,true);
 assert.ok(changed);
 assert.deepEqual(changed.days[0].items.slice(0,2),items.slice(0,2));
 assert.deepEqual(changed.days[1],plan.days[1]);
 const saved={...plan,days:changed.days};
 assert.deepEqual(undoScenario(saved,life,{...c,localMinute:606},changed.token)?.days,plan.days);
 assert.equal(undoScenario(saved,life,{...c,localMinute:690},changed.token),null);
 const tamper=await reviewScenario(plan,life,c,{status:'ready',summary:'Move an ongoing stop',items:items.filter(i=>i.id!==items[1].id)},lookup,signal);
 assert.equal(tamper.status,'unavailable');
});
test('Walk less verifies only remaining legs, keeps the started prefix and rejects a stale swap',async()=>{
 const {plan,life,c}=fixture();
 const items=[stop('Breakfast','08:00–08:30',0),stop('Current','09:40–10:30',1),stop('C','11:30–12:00',2),stop('D','13:00–13:30',3),stop('End','16:00–17:00',4)];
 plan.days[0].items=items;
 const context={...c,movableIds:items.map(x=>x.id)},queries:WalkQuery[]=[];
 const review=await simulateWalkLess(plan,life,context,async q=>{
  queries.push(q);
  const code=(lat:number)=>Math.round((lat+32)*100);
  const key=''+code(q.origin[0])+code(q.destination[0]);
  return {metres:['13','32','24'].includes(key)?350:1000,seconds:300,source:'perth'};
 },signal);
 assert.equal(review.status,'ready');
 if(review.status!=='ready')return;
 assert.deepEqual(review.segment,{from:1,to:4});
 assert.ok(queries.every(q=>q.origin[0]!==-32&&q.destination[0]!==-32));
 assert.equal(confirmWalkLess(plan,life,{...context,localMinute:690},review,true),null);
 const applied=confirmWalkLess(plan,life,{...context,localMinute:601},review,true);
 assert.ok(applied);
 assert.deepEqual(applied.days[0].items.slice(0,2),items.slice(0,2));
 assert.deepEqual(applied.days[0].items.map(i=>i.id),['Breakfast','Current','D','C','End']);
 assert.equal(undoWalkLess({...plan,days:applied.days},life,{...context,localMinute:690},applied.undo,true),null);
});
