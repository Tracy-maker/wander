import test from 'node:test';
import assert from 'node:assert/strict';
import {isUnpinnedMealSlot,itinerarySlot,minutesOutsideMeals} from '../src/utils/whatIfMealWindows.ts';
import {reviewScenario,confirmScenario,undoScenario} from '../src/utils/whatIfReview.ts';
import {proposeSkip} from '../src/utils/whatIfStops.ts';
import {proposeSleep,proposeLessTime} from '../src/utils/whatIfTiming.ts';
import {suggestTimes,timeIssues} from '../src/utils/whatIfTimeDraft.ts';
import {simulateWalkLess,confirmWalkLess,type WalkLookup,type WalkQuery} from '../src/utils/walkLessSimulation.ts';
import type {EditableActivity,SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {SimulationContext} from '../src/utils/whatIfSimulation.ts';

const place=(id:string,x:number,time:string):EditableActivity=>({id,title:id,category:'Attraction',time,estimate:null,
 place:{id,name:id,latitude:48.85+x/1000,longitude:2.34}});
const meal=(name:string,time:string):EditableActivity=>({id:name,title:name+' · place to choose',category:'Food',time,estimate:null});
const lunch=meal('Lunch','12:30'), dinner=meal('Dinner','18:00–19:00');
const make=(items:EditableActivity[]):SavedItinerary=>({id:'p',name:'Paris day',destination:'Paris, France',startDate:'2027-06-01',
 currency:'EUR',budget:100,days:[{id:'d',day:1,items},{id:'d2',day:2,items:[]}],transport:'Walk',accommodation:''});
const life={stage:'planning',visits:[],reviewedDates:[]} as const satisfies {stage:'planning';visits:[];reviewedDates:[]};
const context:SimulationContext={dayId:'d',localToday:'2027-05-31',movableIds:['a','b','c','d','Lunch','Dinner'],lockedIds:[]};
const signal=new AbortController().signal;
const verified=(seconds=600)=>({metres:200,seconds,source:'valhalla'});

test('only unpinned generated meal windows are non-geographic; timed windows remain real constraints',()=>{
 assert.equal(isUnpinnedMealSlot(lunch),true);
 assert.equal(isUnpinnedMealSlot({...lunch,place:place('l',3,'').place}),false);
 assert.equal(isUnpinnedMealSlot({...lunch,title:'Bistro lunch'}),false);
 assert.equal(isUnpinnedMealSlot({...lunch,title:'Coffee · place to choose'}),false);
 assert.deepEqual(itinerarySlot(lunch),{from:750,until:780});
 assert.deepEqual(itinerarySlot(dinner),{from:1080,until:1140});
 assert.equal(minutesOutsideMeals([lunch],740,800),30);
 assert.equal(minutesOutsideMeals([{...lunch,time:''}],740,800),null);
});

test('Skip a stop routes only known locations, keeps meal breaks and supports guarded apply/undo',async()=>{
 const a=place('a',1,'09:00–10:00'),b=place('b',2,'11:00–12:00'),c=place('c',3,'13:30–14:30');
 const plan=make([a,b,lunch,c,dinner]), calls:WalkQuery[]=[];
 const lookup:WalkLookup=async q=>{calls.push(q);return verified();};
 assert.equal(proposeSkip(plan,life,context,lunch.id).status,'unavailable');
 const proposal=proposeSkip(plan,life,context,b.id);
 const review=await reviewScenario(plan,life,context,proposal,lookup,signal);
 assert.equal(review.status,'ready');
 if(review.status!=='ready')return;
 assert.equal(review.block,null);
 assert.equal(review.mealDetourUnverified,true);
 assert.equal(review.after?.mealDetourUnverified,true);
 assert.equal(review.after?.metres,200);
 assert.deepEqual(review.routeItems.after.map(row=>row.id),['a','c']);
 assert.deepEqual(calls.map(({origin,destination})=>[origin[0],destination[0]]),[
  [a.place!.latitude,c.place!.latitude],[a.place!.latitude,b.place!.latitude],[b.place!.latitude,c.place!.latitude],
 ]);
 const applied=confirmScenario(plan,life,context,review,true,false);
 assert.deepEqual(applied?.days[0].items,[a,lunch,c,dinner]);
 assert.deepEqual(applied?.days[1],plan.days[1]);
 assert.deepEqual(applied&&undoScenario({...plan,days:applied.days},life,context,applied.token)?.days,plan.days);
});

test('the direct walking lower bound must still fit around a meal interval; a true unpinned stop stays unresolved',async()=>{
 const a=place('a',1,'11:30–12:25'),b=place('b',2,'13:05–14:00'),c=place('c',3,'15:00–15:30');
 const plan=make([a,lunch,b,c]); const next=[a,lunch,b];
 const review=await reviewScenario(plan,life,context,{status:'ready',items:next,summary:'Skip the afternoon visit'},async()=>verified(11*60),signal);
 assert.equal(review.status,'ready');
 if(review.status==='ready'){
  assert.equal(review.after?.fits,false);
  assert.equal(confirmScenario(plan,life,context,review,true,false),null);
 }
 const unpinned={...b,place:undefined};
 const review2=await reviewScenario(make([a,lunch,unpinned,c]),life,context,{status:'ready',items:[a,lunch,unpinned],summary:'Skip the afternoon visit'},async()=>verified(),signal);
 assert.equal(review2.status,'ready');
 if(review2.status==='ready')assert.match(review2.block??'',/Missing map pin: b/);
});

test('Sleep more and Less time retain meal times, including meals outside the shortened sightseeing window',()=>{
 const breakfast=meal('Breakfast','07:30');
 const a=place('a',1,'09:00–10:00'),b=place('b',2,'13:00–14:00'),c=place('c',3,'15:00–16:00');
 const plan=make([breakfast,a,lunch,b,c,dinner]);
 const sleep=proposeSleep(plan,life,context,9*60+30);
 assert.equal(sleep.status,'ready');
 if(sleep.status==='ready'){
  assert.deepEqual(sleep.items.filter(isUnpinnedMealSlot),[breakfast,lunch,dinner]);
  assert.equal(sleep.items[1].time,'09:30–10:30');
  assert.equal(sleep.previewOnly,undefined);
 }
 const shorter=proposeLessTime(plan,life,context,14*60);
 assert.equal(shorter.status,'ready');
 if(shorter.status==='ready')assert.deepEqual(shorter.items.map(row=>row.id),['Breakfast','a','Lunch','b','Dinner']);
});

test('draft times follow a verified previous anchor over a meal without requiring a restaurant or writing a meal end',async()=>{
 const a=place('a',1,'11:30–12:00'), b=place('b',2,'');
 assert.equal(timeIssues([a,lunch]).length,0);
 const plan=make([a,lunch,b]),calls:WalkQuery[]=[];
 const result=await suggestTimes(plan,life,context,undefined,{},async q=>{calls.push(q);return verified(35*60);},signal);
 assert.equal(result.edits.b,'13:05–14:35');
 assert.equal(result.edits.Lunch,undefined);
 assert.deepEqual(calls.map(q=>[q.origin[0],q.destination[0]]),[[a.place!.latitude,b.place!.latitude]]);
});

test('Walk less preserves meal slot indices, avoids cross-meal swaps and labels known-stop totals',async()=>{
 const a=place('a',1,'09:00–09:30'),b=place('b',2,'10:00–10:30'),c=place('c',3,'11:00–11:30'),d=place('d',4,'14:00–14:30');
 const plan=make([a,b,c,lunch,d]), calls:WalkQuery[]=[];
 const walk:WalkLookup=async q=>{
  calls.push(q);
  const first=q.origin[0],second=q.destination[0];
  return {...verified(),metres:first===a.place!.latitude&&second===b.place!.latitude?1000:200};
 };
 const review=await simulateWalkLess(plan,life,context,walk,signal);
 assert.equal(review.status,'ready');
 if(review.status!=='ready')return;
 assert.equal(review.original.mealDetourUnverified,true);
 assert.equal(review.proposed.mealDetourUnverified,true);
 assert.deepEqual(review.order.map(String),['a','c','b',lunch.title,'d']);
 assert.deepEqual(confirmWalkLess(plan,life,context,review,true)?.days[0].items[3],lunch);
 assert.ok(calls.every(q=>q.origin[0]>48&&q.destination[0]>48));
 const crossed=make([a,b,{...lunch,time:'10:30'},c,d]);
 assert.deepEqual(await simulateWalkLess(crossed,life,context,walk,signal),{status:'unavailable',reason:'select-stops'});
});

test('same-day meal placeholders are never used as the active location anchor',async()=>{
 const a=place('a',1,'09:00–10:00'),b=place('b',2,'15:00–16:00'),c=place('c',3,'17:00–18:00');
 const plan=make([a,lunch,b,c]),calls:WalkQuery[]=[];
 const local={...context,localToday:plan.startDate,localMinute:780};
 const review=await reviewScenario(plan,life,local,proposeSkip(plan,life,local,c.id),async q=>{calls.push(q);return verified();},signal);
 assert.equal(review.status,'ready');
 if(review.status==='ready'){
  assert.deepEqual(review.routeItems.after.map(row=>row.id),['a','b']);
  assert.ok(calls.some(q=>q.origin[0]===a.place!.latitude&&q.destination[0]===b.place!.latitude));
 }
});
