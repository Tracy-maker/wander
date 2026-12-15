import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmSimulation,simulateDay,undoSimulation,type SimulationContext} from '../src/utils/whatIfSimulation.ts';
import type {EditableActivity,SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {TripLifecycle} from '../src/utils/tripLifecycle.ts';

const stop=(id:string,time:string):EditableActivity=>({id,time,title:id,estimate:null,category:'Activity',place:{id:'p-'+id,name:id,latitude:48.8566,longitude:2.3522}});
const fixture=()=>{
 const plan:SavedItinerary={id:'trip',name:'Trip',destination:'Paris, France',startDate:'2027-06-01',
  accommodation:'',transport:'',currency:'EUR',budget:300,
  days:[{id:'day',day:1,items:[stop('a','09:00–09:45'),stop('b','10:00–11:00'),stop('c','13:00')]}]};
 const life:TripLifecycle={stage:'planning',reviewedDates:[],visits:[],notes:[],finishedOn:'',report:null};
 const c:SimulationContext={dayId:'day',localToday:'2027-05-31',movableIds:['a','b'],lockedIds:['c']};
 return {plan,life,c};
};
const sleep={scenarios:['sleep-more'] as const,startAtOrAfter:570};
test('preview is immutable, keeps confirmed stops and copies only relevant clock fields',()=>{
 const {plan,life,c}=fixture(), before=structuredClone(plan);
 const out=simulateDay(plan,life,c,sleep);
 assert.equal(out.status,'ready');
 if(out.status!=='ready')return;
 assert.deepEqual(out.changes.map(({stopId,before,after})=>[stopId,before,after]),[
  ['a','09:00–09:45','09:30–10:15'],['b','10:00–11:00','10:15–11:15']]);
 assert.ok(out.unknown.includes('travel-times'));
 assert.ok(Object.isFrozen(out)&&Object.isFrozen(out.changes)&&Object.isFrozen(out.changes[0]));
 assert.deepEqual(plan,before);
 assert.equal(confirmSimulation(plan,life,c,out,false),null);
 assert.equal(confirmSimulation(plan,life,c,{...out},true),null);
 const applied=confirmSimulation(plan,life,c,out,true);
 assert.ok(applied);
 assert.equal(applied.days[0].items[2],plan.days[0].items[2]);
 const candidate={...plan,days:applied.days};
 assert.equal(undoSimulation(candidate,life,c,applied.undo,false),null);
 assert.deepEqual(undoSimulation(candidate,life,c,applied.undo,true),{days:before.days});
 assert.equal(undoSimulation({...candidate,budget:325},life,c,applied.undo,true),null);
 assert.deepEqual(plan,before);
});
test('slow down uses existing durations; can combine with a later start',()=>{
 const {plan,life,c}=fixture();
 const out=simulateDay(plan,life,c,{...sleep,scenarios:['sleep-more','slow-down'],scheduledGap:20});
 assert.equal(out.status,'ready');
 if(out.status==='ready')assert.equal(out.changes[1]?.after,'10:35–11:35');
 plan.days[0].items[0].time='09:00';
 assert.deepEqual(simulateDay(plan,life,c,{scenarios:['slow-down'],scheduledGap:20}),
  {status:'unavailable',missing:['scheduled-activity-durations']});
});
test('evidence-dependent presets never silently apply a partial combination',()=>{
 const {plan,life,c}=fixture();
 const out=simulateDay(plan,life,c,{...sleep,scenarios:['sleep-more','rainy-day','walk-less','save-money','surprise-me']});
 assert.deepEqual(out,{status:'unavailable',missing:['opening-hours','verified-indoor-options',
  'verified-network-walking-routes','priced-alternatives','shared-fx-snapshot','verified-destination-alternatives']});
});
test('timed stops require opt-in; user lock, events, visits are immutable even with opt-in',()=>{
 const {plan,life,c}=fixture();
 assert.deepEqual(simulateDay(plan,life,{...c,movableIds:[]},sleep),{status:'conflict',reason:'protected-stop',stopId:'a'});
 assert.deepEqual(simulateDay(plan,life,{...c,lockedIds:['a']},sleep),{status:'conflict',reason:'protected-stop',stopId:'a'});
 life.visits.push({id:'a',date:plan.startDate,title:'a'});
 assert.deepEqual(simulateDay(plan,life,c,sleep),{status:'conflict',reason:'protected-stop',stopId:'a'});
 life.visits.length=0;
 plan.days[0].items[0].eventListing={id:'fixed',start:plan.startDate,end:plan.startDate};
 assert.deepEqual(simulateDay(plan,life,c,sleep),{status:'conflict',reason:'protected-stop',stopId:'a'});
});
test('past/current/traveling/reviewed/finished and blocked arrival days not simulated',()=>{
 const {plan,life,c}=fixture();
 for(const date of ['2027-06-01','2027-06-02'])assert.equal(simulateDay(plan,life,{...c,localToday:date},sleep).status,'conflict');
 for(const stage of ['traveling','finished'] as const)assert.equal(simulateDay(plan,{...life,stage},c,sleep).status,'conflict');
 assert.equal(simulateDay(plan,{...life,reviewedDates:[plan.startDate]},c,sleep).status,'conflict');
 plan.arrival={date:plan.startDate,planThatDay:false};
 assert.equal(simulateDay(plan,life,c,sleep).status,'conflict');
 plan.arrival={date:plan.startDate,planThatDay:true,time:'09:40'};
 const out=simulateDay(plan,life,c,sleep);
 assert.equal(out.status,'ready');
 if(out.status==='ready')assert.equal(out.changes[0].after,'09:40–10:25');
});
test('invalid clocks, existing overlaps and overflow reject instead of inventing data',()=>{
 const {plan,life,c}=fixture();
 assert.equal(simulateDay(plan,life,c,{...sleep,startAtOrAfter:NaN}).status,'conflict');
 assert.equal(simulateDay(plan,life,c,{...sleep,startAtOrAfter:0}).status,'unchanged');
 assert.deepEqual(simulateDay(plan,life,c,{...sleep,startAtOrAfter:1439}),{status:'conflict',reason:'out-of-day',stopId:'a'});
 plan.days[0].items[0].time='Morning';
 assert.deepEqual(simulateDay(plan,life,c,sleep),{status:'conflict',reason:'uncertain-clock',stopId:'a'});
 plan.days[0].items[0].time='09:00–10:20';
 assert.equal(simulateDay(plan,life,c,sleep).status,'conflict');
});
test('confirm fails closed if source data, visit, lock or local clock changes',()=>{
 const {plan,life,c}=fixture();
 const out=simulateDay(plan,life,c,sleep);
 assert.equal(out.status,'ready');
 if(out.status!=='ready')return;
 assert.equal(confirmSimulation({...plan,id:'other'},life,c,out,true),null);
 assert.equal(confirmSimulation({...plan,currency:'AUD'},life,c,out,true),null);
 assert.equal(confirmSimulation(plan,{...life,stage:'traveling'},c,out,true),null);
 assert.equal(confirmSimulation(plan,{...life,visits:[{id:'a',date:plan.startDate,title:'a'}]},c,out,true),null);
 assert.equal(confirmSimulation(plan,life,{...c,lockedIds:['b','c']},out,true),null);
 assert.equal(confirmSimulation(plan,life,{...c,localToday:plan.startDate},out,true),null);
});

test('apply and undo work against the actual itinerary transaction without changing unrelated rows',async()=>{
 const {itineraryKey,readItineraries,updateItinerary}=await import('../src/utils/pipItinerary.ts');
 const {plan,life,c}=fixture(),other={...plan,id:'other',name:'Other Trip'};
 const db=new Map([[itineraryKey,JSON.stringify([plan,other])],['unrelated-ledger','untouched']]);
 const storage={getItem:(k:string)=>db.get(k)??null,setItem:(k:string,value:string)=>{db.set(k,value);}};
 const old=readItineraries(storage)[0];
 const preview=simulateDay(old,life,c,sleep);
 assert.equal(preview.status,'ready');
 if(preview.status!=='ready')return;
 let rollback:NonNullable<ReturnType<typeof confirmSimulation>>['undo']|undefined;
 updateItinerary(storage,plan.id,current=>{
  const reviewed=confirmSimulation(current,life,c,preview,true);
  assert.ok(reviewed);
  rollback=reviewed.undo;
  return {days:reviewed.days};
 });
 assert.equal(readItineraries(storage)[0].days[0].items[0].time,'09:30–10:15');
 const unrelated=JSON.parse(storage.getItem(itineraryKey)!)[1];
 assert.deepEqual(unrelated,other);
 assert.equal(storage.getItem('unrelated-ledger'),'untouched');
 updateItinerary(storage,plan.id,current=>{
  assert.ok(rollback);
  const restored=undoSimulation(current,life,c,rollback,true);
  assert.ok(restored);
  return restored;
 });
 assert.deepEqual(readItineraries(storage)[0],old);
 assert.deepEqual(JSON.parse(storage.getItem(itineraryKey)!)[1],other);
});
