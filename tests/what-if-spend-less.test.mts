import assert from 'node:assert/strict';
import test from 'node:test';
import type {EditableActivity,SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {Expense} from '../src/utils/tripPlan.mjs';
import type {SimulationContext} from '../src/utils/whatIfSimulation.ts';
import {eligibleSpendLessStops,proposeSpendLess} from '../src/utils/whatIfBudget.ts';

const life={stage:'planning' as const,visits:[],reviewedDates:[]};
const context:SimulationContext={dayId:'day',localToday:'2026-12-18',movableIds:[],lockedIds:[]};
const museum:EditableActivity={id:'museum',title:'Garden Museum',time:'11:00–12:00',category:'Activity',estimate:22.5};
const lookout:EditableActivity={id:'lookout',title:'Park lookout',time:'14:00–15:00',category:'Walk',estimate:null};
const plan:SavedItinerary={id:'trip',startDate:'2026-12-20',name:'Melbourne',destination:'Melbourne, Australia',
 accommodation:'',transport:'',budget:100,currency:'AUD',
 days:[{id:'day',day:1,items:[museum,lookout]},{id:'other',day:2,items:[{...lookout,id:'other-lookout'}]}]};
const confirmed={stopId:museum.id,amount:22.5,currency:'AUD',optionalAndUnpaid:true as const};
const opts={confirmed,expenses:[]};
const ledger=(name:string,category:Expense['category'],itineraryId:string|undefined='trip'):Expense=>
 ({id:'charge',name,category,itineraryId,day:'2026-12-15',amount:2250,currency:'AUD'});

test('verified optionally skipped cost compares in budget currency, without mutating itinerary or history',()=>{
 const snapshot=JSON.stringify(plan);
 const result=proposeSpendLess(plan,life,context,20,opts);
 assert.equal(result.status,'ready');
 if(result.status!=='ready')return;
 assert.deepEqual(result.items,[lookout]);
 assert.deepEqual(result.affected,[museum.title]);
 assert.deepEqual(result.budget,{currency:'AUD',target:20,savings:22.5,original:22.5,suggested:0,tripBudget:100});
 assert.match(result.details.join(' '),/transport fares are not included/);
 assert.equal(JSON.stringify(plan),snapshot);
 assert.equal(plan.days[1].items.length,1);
});

test('a shortfall is visible and not advertised as a saving that meets the goal',()=>{
 const result=proposeSpendLess(plan,life,context,30,opts);
 assert.equal(result.status,'ready');
 if(result.status==='ready')assert.match(result.summary,/less than your AUD 30/);
});

test('an estimate alone, tampered price, different currency, or no exact cost cannot authorize a proposal',()=>{
 for(const options of [{expenses:[]},{...opts,confirmed:{...confirmed,amount:22.49}},{...opts,confirmed:{...confirmed,currency:'USD'}}])
  assert.equal(proposeSpendLess(plan,life,context,20,options).status,'unavailable');
 for(const estimate of [null,0,Infinity,22.501]) {
  assert.equal(eligibleSpendLessStops({...plan,days:[{id:'day',day:1,items:[{...museum,estimate},lookout]}]},life,context,[]).length,0);
 }
 for(const target of [0,-1,NaN,Infinity,10.001])assert.equal(proposeSpendLess(plan,life,context,target,opts).status,'unavailable');
});

test('bookings, paid ledger entries, ambiguous tickets, explicit locks and reviews are protected',()=>{
 for(const payment of [ledger('Garden Museum admission','Other'),ledger('Entry ticket','Tickets'),{...ledger('Unlinked ticket','Tickets'),itineraryId:undefined}]) {
  const expenses=Object.freeze([Object.freeze(payment)]);
  const snapshot=JSON.stringify(expenses);
  assert.equal(proposeSpendLess(plan,life,context,20,{confirmed,expenses}).status,'unavailable');
  assert.equal(JSON.stringify(expenses),snapshot);
 }
 assert.equal(proposeSpendLess(plan,life,context,20,{confirmed,expenses:[ledger('Entry ticket','Tickets','other-trip')]}).status,'ready');
 assert.equal(proposeSpendLess(plan,life,{...context,lockedIds:[museum.id]},20,opts).status,'unavailable');
 assert.equal(proposeSpendLess(plan,{...life,reviewedDates:['2026-12-20']},context,20,opts).status,'unavailable');
 assert.equal(proposeSpendLess(plan,{...life,visits:[{id:museum.id,date:'2026-12-20',title:museum.title}]},context,20,opts).status,'unavailable');
 for(const patch of [{category:'Museum booking'},{eventListing:{id:'event:museum',start:'2026-12-20',end:'2026-12-20'}}]) {
  const booked={...plan,days:[{id:'day',day:1,items:[{...museum,...patch},lookout]}]};
  assert.equal(proposeSpendLess(booked,life,context,20,opts).status,'unavailable');
 }
});
