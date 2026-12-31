import test from 'node:test';
import assert from 'node:assert/strict';
import {stopPriority,proposeRain,proposeSkip} from '../src/utils/whatIfStops.ts';
import {proposeAdaptiveDay,proposeClockWindowDraft,proposeWalkGoal} from '../src/utils/whatIfAdaptive.ts';
import {proposeSpendLess} from '../src/utils/whatIfBudget.ts';
import {simulateWalkLess,type WalkLookup} from '../src/utils/walkLessSimulation.ts';
import {reviewScenario,confirmScenario,reviewManualSkip} from '../src/utils/whatIfReview.ts';
import type {EditableActivity,SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {SimulationContext} from '../src/utils/whatIfSimulation.ts';

const life={stage:'planning' as const,visits:[],reviewedDates:[]};
const date='2027-02-01';
function stop(id:string,time:string,lat:number,category='Activity'):EditableActivity{
 return {id,title:id,time,category,estimate:null,place:{id,name:id,latitude:lat,longitude:151}};
}
const plan:SavedItinerary={id:'trip',name:'Sydney',destination:'Sydney, Australia',startDate:date,currency:'AUD',budget:100,
 transport:'Walk',accommodation:'',budgetScope:{mustDo:['Garden']},days:[{id:'d',day:1,items:[
 stop('Garden','09:00–09:30',-33.85,'Garden'),
 {...stop('Event','10:00–11:00',-33.86,'Outdoor'),eventListing:{id:'event:1',start:date,end:date}},
 {...stop('Optional gallery','12:00–13:00',-33.87,'Gallery'),estimate:20,optionalUnpaidEstimateCurrency:'AUD'},
 {id:'meal',title:'Dinner · place to choose',time:'18:00–19:00',category:'Food',estimate:null},
 ]}]};
const context:SimulationContext={dayId:'d',localToday:'2027-01-30',lockedIds:[],movableIds:plan.days[0].items.map(i=>i.id)};
const signal=new AbortController().signal;
const route:WalkLookup=async()=>({metres:500,seconds:600,source:'test-network'});
const [must,event,optional,meal]=plan.days[0].items;
const priority=(item:EditableActivity)=>stopPriority(item,life,context,plan,date);

test('all decision proposals protect explicitly requested must visits and fixed imported events',async()=>{
 assert.equal(priority(must).kind,'must-visit');assert.equal(priority(event).kind,'fixed');assert.equal(priority(optional).kind,'flexible');
 assert.equal(priority(meal).kind,'fixed');
 for(const item of [must,event]){
  assert.equal(proposeSkip(plan,life,context,item.id).status,'unavailable');
  assert.equal(reviewManualSkip(plan,life,context,item.id).status,'unavailable');
  assert.equal((await proposeAdaptiveDay(plan,life,context,{kind:'skip',stopId:item.id},route,signal)).status,'unavailable');
  assert.equal((await reviewScenario(plan,life,context,{status:'ready',items:plan.days[0].items.filter(i=>i.id!==item.id),summary:'Remove protected stop'},route,signal)).status,'unavailable');
 }
 assert.equal(proposeRain(plan,life,context).status,'unavailable');
 const budget=proposeSpendLess(plan,life,context,10,{expenses:[]});
 assert.equal(budget.status,'ready');
 if(budget.status==='ready')assert.deepEqual(budget.items,[must,event,meal]);
});

test('retained meal break outside requested deadline cannot become a verified shorter day',async()=>{
 let requests=0;
 const checked:WalkLookup=async()=>{requests++;return route({origin:[-33.85,151],destination:[-33.86,151],date,time:'09:00'},signal);};
 const limited={kind:'time' as const,finishBy:17*60,returnToStay:false};
 const adaptive=await proposeAdaptiveDay(plan,life,context,limited,checked,signal);
 assert.equal(adaptive.status,'unavailable');
 if(adaptive.status==='unavailable')assert.match(adaptive.reason,/protected stop.*meal break.*Dinner/);
 assert.equal(proposeClockWindowDraft(plan,life,context,limited).status,'unavailable');
 assert.equal(requests,0);
 const review=await reviewScenario(plan,life,context,{status:'ready',items:[must,event,meal],summary:'Shorter day',scheduleFinishBy:17*60},route,signal);
 assert.equal(review.status,'ready');
 if(review.status!=='ready')return;
 assert.match(review.block??'',/requested finish time/);
 assert.equal(confirmScenario(plan,life,context,review,true,true),null);
 assert.equal(plan.days[0].items.length,4);
});

test('nonwalking plans do not silently count driving distances as walking savings',async()=>{
 const drive={...plan,transport:'Drive'};
 let requests=0;
 const lookup:WalkLookup=async()=>{requests++;return null;};
 assert.deepEqual(await simulateWalkLess(drive,life,context,lookup,signal),{status:'unavailable',reason:'non-walking'});
 const goal=await proposeWalkGoal(drive,life,context,0,lookup,signal,[],15);
 assert.equal(goal.status,'unavailable');
 assert.equal(requests,0);
});

test('Spend Less reports precisely the optional unpaid estimates included; unknown and foreign costs are not compared',()=>{
 const foreign={...stop('Foreign venue','14:00–14:30',-33.88),estimate:40,optionalUnpaidEstimateCurrency:'USD'};
 const unpriced=stop('Unknown','15:00–16:00',-33.89);
 const second={...stop('Checked venue','16:15–17:00',-33.90),estimate:10,optionalUnpaidEstimateCurrency:undefined};
 const p={...plan,days:[{...plan.days[0],items:[must,event,optional,foreign,unpriced,second,meal]}]};
 const c={...context,movableIds:p.days[0].items.map(i=>i.id)};
 const result=proposeSpendLess(p,life,c,10,{expenses:[],confirmed:{stopId:second.id,amount:10,currency:'AUD',optionalAndUnpaid:true}});
 assert.equal(result.status,'ready');
 if(result.status!=='ready')return;
 assert.deepEqual(result.costEvidence,[
  {stopId:optional.id,title:optional.title,amount:20,currency:'AUD',source:'saved-optional-unpaid',removed:false},
  {stopId:second.id,title:second.title,amount:10,currency:'AUD',source:'traveller-checked',removed:true},
 ]);
 assert.equal(result.budget.original,30);
 assert.equal(result.budget.suggested,20);
 assert.equal(result.budget.savings,10);
 assert.ok(result.items.includes(foreign)&&result.items.includes(unpriced));
});

// A final reservation that has a start only cannot verify a finish time.
test('a start-only final reservation cannot establish a known end',async()=>{
 const final={...event,time:'14:00'};
 const p={...plan,days:[{...plan.days[0],items:[must,optional,final]}]};
 const r=await reviewScenario(p,life,context,{status:'ready',items:[must,final],summary:'Shorter day',scheduleFinishBy:15*60},route,signal);
 assert.equal(r.status,'ready');if(r.status==='ready'){
  assert.match(r.block??'',/time is unconfirmed/);assert.equal(confirmScenario(p,life,context,r,true,true),null);
 }
});
