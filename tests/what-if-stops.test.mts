import assert from 'node:assert/strict';
import test from 'node:test';
import {proposeRain,proposeSkip} from '../src/utils/whatIfStops.ts';
import type {SavedItinerary} from '../src/utils/pipItinerary.mjs';
import type {TripLifecycle} from '../src/utils/tripLifecycle.mjs';
import type {Expense} from '../src/utils/tripPlan.mjs';
import type {SimulationContext} from '../src/utils/whatIfSimulation.ts';

const plan:SavedItinerary={id:'trip-1',destination:'Melbourne, Australia',startDate:'2027-01-01',name:'Melbourne',
 accommodation:'',transport:'Walk',currency:'AUD',budget:60,days:[{id:'today',day:1,items:[
 {id:'park',title:'Carlton Gardens',time:'09:30–10:30',category:'Garden',estimate:null},
 {id:'museum',title:'Melbourne Museum',time:'11:00–13:00',category:'Museum',estimate:18},
 {id:'ticket',title:'Garden booking',time:'14:00–15:00',category:'Garden',estimate:0},
 {id:'meal',title:'Lunch',time:'15:20–16:00',category:'Food',estimate:null},
 {id:'unknown',title:'Flinders Street',time:'17:00',category:'Sightseeing',estimate:null},
 ]},{id:'next',day:2,items:[{id:'other',title:'Gallery',time:'11:00–13:00',category:'Gallery',estimate:0}]}]};
const life:Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>={stage:'planning',visits:[],reviewedDates:[]};
const context:SimulationContext={dayId:'today',localToday:'2026-12-31',lockedIds:[],movableIds:[]};
const rainEvidence={cityKey:'melbourne',forecast:{cityKey:'melbourne',localDate:'2027-01-01',source:'Destination weather service',probability:75}};

test('rain leaves open time instead of the outdoor stop, keeping indoor, fixed, meal and unknown stops',()=>{
 const before=JSON.stringify(plan);
 const result=proposeRain(plan,life,context,rainEvidence);
 assert.equal(result.status,'ready');
 if(result.status!=='ready')return;
 assert.deepEqual(result.items.map(i=>i.id),['museum','ticket','meal','unknown']);
 assert.equal(result.items[0].time,'11:00–13:00');
 assert.match(result.details!.join(' '),/75% peak hourly chance.*Melbourne Museum.*Fixed outdoor stops remain/);
 assert.equal(result.previewOnly,undefined);
 assert.equal(JSON.stringify(plan),before);
});

test('rain does not claim a forecast when date, destination or probability is invalid',()=>{
 for(const override of [{localDate:'2027-01-02'},{cityKey:'Sydney'},{probability:Infinity},{probability:105}]){
  const result=proposeRain(plan,life,context,{...rainEvidence,forecast:{...rainEvidence.forecast,...override}});
  assert.equal(result.status,'ready');
  if(result.status==='ready')assert.match(result.details![0],/Assuming rain/);
 }
});

test('rain cannot trim all stops on apply or remove a protected outdoor stop',()=>{
 const [day]=plan.days;
 const parkOnly={...plan,days:[{...day,items:day.items.slice(0,1)}]};
 const result=proposeRain(parkOnly,life,context);
 assert.equal(result.status,'ready');
 if(result.status==='ready'){
  assert.deepEqual(result.items,[]);
  assert.match(result.previewOnly!,/confirmed indoor option/);
 }
 assert.equal(proposeRain(parkOnly,life,{...context,lockedIds:['park']}).status,'unavailable');
});

test('skip is stop-specific and keeps exact times and other-day data, without inventing a cost delta',()=>{
 const before=JSON.stringify(plan);
 const result=proposeSkip(plan,life,context,'museum');
 assert.equal(result.status,'ready');
 if(result.status!=='ready')return;
 assert.deepEqual(result.items,plan.days[0].items.filter(i=>i.id!=='museum'));
 assert.match(result.summary,/Melbourne Museum/);
 assert.equal(JSON.stringify(plan),before);
 assert.equal(proposeSkip(plan,life,context,'other').status,'unavailable');
 assert.equal(proposeSkip(plan,life,context,'ticket').status,'unavailable');
 assert.equal(proposeSkip(plan,life,{...context,lockedIds:['park']},'park').status,'unavailable');
});

test('skip and rain guard known receipts without touching spending or unrelated trips',()=>{
 const ticket:Expense={itineraryId:plan.id,id:'p-1',day:'2026-12-30',name:'Carlton Gardens tickets',currency:'AUD',amount:500,category:'Tickets'};
 assert.equal(proposeSkip(plan,life,context,'park',[ticket]).status,'unavailable');
 assert.equal(proposeRain(plan,life,context,{expenses:[ticket]}).status,'unavailable');
 const ambiguous={...ticket,day:'2027-01-01',name:'Admission'};
 assert.equal(proposeSkip(plan,life,context,'park',[ambiguous]).status,'unavailable');
 assert.equal(proposeSkip(plan,life,context,'park',[{...ambiguous,itineraryId:'trip-other'}]).status,'ready');
});

test('neither scenario changes historic, reviewed, finished or ambiguous plans',()=>{
 for(const stage of ['finished'] as const){
  assert.equal(proposeSkip(plan,{...life,stage},context,'park').status,'unavailable');
  assert.equal(proposeRain(plan,{...life,stage},context).status,'unavailable');
 }
 assert.equal(proposeSkip(plan,{...life,reviewedDates:['2027-01-01']},context,'park').status,'unavailable');
 assert.equal(proposeRain(plan,life,{...context,localToday:'2027-01-01'}).status,'unavailable');
 const ambiguous={...plan,days:[...plan.days,plan.days[0]]};
 assert.equal(proposeRain(ambiguous,life,context).status,'unavailable');
 assert.equal(proposeSkip(ambiguous,life,context,'park').status,'unavailable');
});

test('rain can use the traveler’s outdoor choice without changing saved categories',()=>{
 const items=plan.days[0].items.map(i=>({...i,category:i.id===plan.days[0].items[0].id?'Activity':'Indoor'}));
 const chosen=items[0];
 // This selection still has to pass the same booked/paid/started protections.
 const editable={...plan,days:plan.days.map((day,i)=>i===0?{...day,items}:day)};
 const selection={...context,movableIds:[chosen.id]};
 const result=proposeRain(editable,life,selection,{outdoorId:chosen.id});
 assert.equal(result.status,'ready');
 if(result.status==='ready')assert.ok(!result.items.some(item=>item.id===chosen.id));
 assert.equal(items[0].category,'Activity');
 const protectedResult=proposeRain(editable,life,{...selection,lockedIds:[chosen.id]},{outdoorId:chosen.id});
 assert.equal(protectedResult.status,'unavailable');
});
