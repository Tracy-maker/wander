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
 for(const estimate of [0,Infinity,22.501]) {
  assert.equal(eligibleSpendLessStops({...plan,days:[{id:'day',day:1,items:[{...museum,estimate},lookout]}]},life,context,[]).some(stop=>stop.id===museum.id),false);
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

test('a locally checked exact price enables a previously unpriced optional stop without saving a price',()=>{
 assert.ok(eligibleSpendLessStops(plan,life,context,[]).some(stop=>stop.id===lookout.id));
 const userCheck={...confirmed,stopId:lookout.id,amount:31.25};
 assert.equal(proposeSpendLess(plan,life,context,20,{expenses:[]}).status,'unavailable');
 for(const badAmount of [0,Infinity,31.257]){
  assert.equal(proposeSpendLess(plan,life,context,20,{expenses:[],confirmed:{...userCheck,amount:badAmount}}).status,'unavailable');
 }
 assert.equal(proposeSpendLess(plan,life,context,20,{expenses:[],confirmed:{...userCheck,currency:'USD'}}).status,'unavailable');
 const result=proposeSpendLess(plan,life,context,20,{expenses:[],confirmed:userCheck});
 assert.equal(result.status,'ready');
 if(result.status==='ready'){
  assert.deepEqual(result.items,[museum]);
  assert.equal(result.budget.savings,31.25);
 }
 assert.equal(lookout.estimate,null);
});

test('target-only comparison uses the smallest recorded optional cost that meets the goal without trusting other estimates',()=>{
 const known={...museum,optionalUnpaidEstimateCurrency:'AUD'};
 const choices={...plan,days:[{...plan.days[0],items:[known,lookout,
  {...museum,id:'larger',title:'Second gallery',estimate:35,optionalUnpaidEstimateCurrency:'AUD'},
  {...museum,id:'unverified',title:'Pip estimate',estimate:21},
  {...museum,id:'foreign',title:'Foreign estimate',estimate:21.5,optionalUnpaidEstimateCurrency:'USD'},
  {...museum,id:'already-paid',title:'Already paid gallery',estimate:20,optionalUnpaidEstimateCurrency:'AUD',category:'Paid'},
 ]},plan.days[1]]};
 const original=JSON.stringify(choices);
 const result=proposeSpendLess(choices,life,context,20,{expenses:[]});
 assert.equal(result.status,'ready');
 if(result.status==='ready'){
  assert.equal(result.budget.savings,22.5);
  assert.equal(result.budget.tripBudget,100);
  assert.deepEqual(result.affected,[museum.title]);
  assert.match(result.summary,/estimated/);
 }
 const shortfall=proposeSpendLess(choices,life,context,50,{expenses:[]});
 assert.equal(shortfall.status,'ready');
 if(shortfall.status==='ready'){assert.equal(shortfall.budget.savings,57.5);assert.equal(shortfall.budget.original,57.5);assert.equal(shortfall.budget.suggested,0);assert.equal(shortfall.affected.length,2);}
 assert.equal(proposeSpendLess({...choices,currency:'JPY'},life,context,20,{expenses:[]}).status,'unavailable');
 assert.equal(proposeSpendLess({...choices,days:[{...choices.days[0],items:[known,lookout]},choices.days[1]]},life,context,20,{expenses:[ledger('Garden Museum admission','Other')]}).status,'unavailable');
 assert.equal(JSON.stringify(choices),original);
});

test('percentage savings use only checked optional costs in the trip currency',()=>{
 const known={...museum,optionalUnpaidEstimateCurrency:'AUD'};
 const extra={...museum,id:'additional',title:'Optional exhibit',estimate:17.50,optionalUnpaidEstimateCurrency:'AUD'};
 const paid={...museum,id:'paid',title:'Paid exhibit',estimate:150,optionalUnpaidEstimateCurrency:'AUD'};
 const unverified={...museum,id:'unverified',title:'Unconfirmed estimate',estimate:60};
 const copy={...plan,days:[{...plan.days[0],items:[known,extra,paid,unverified,lookout]},plan.days[1]]};
 const snapshot=JSON.stringify(copy);
 const result=proposeSpendLess(copy,life,context,0,{percentage:50,expenses:[ledger('Paid exhibit','Other')]});
 assert.equal(result.status,'ready');
 if(result.status==='ready'){
  assert.equal(result.budget.original,40);
  assert.equal(result.budget.target,20);
  assert.equal(result.budget.savings,22.5);
  assert.equal(result.budget.suggested,17.5);
  assert.match(result.details.join(' '),/50% goal applies only to checked optional/);
  assert.deepEqual(result.items.map(i=>i.id),['additional','paid','unverified','lookout']);
 }
 assert.equal(JSON.stringify(copy),snapshot);
 for(const percentage of [0,-1,101,Infinity,NaN])assert.equal(proposeSpendLess(copy,life,context,0,{percentage,expenses:[]}).status,'unavailable');
 assert.equal(proposeSpendLess(copy,life,context,0,{percentage:50,ceiling:10,expenses:[]}).status,'unavailable');
 const entered=proposeSpendLess(plan,life,context,0,{percentage:33.3,confirmed,expenses:[]});
 assert.equal(entered.status,'ready');if(entered.status==='ready')assert.equal(entered.budget.target,7.5);
});
