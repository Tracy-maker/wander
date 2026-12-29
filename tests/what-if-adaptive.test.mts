import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeAdaptiveDay,proposeWalkGoal} from '../src/utils/whatIfAdaptive.ts';
import {reviewScenario,confirmScenario,undoScenario} from '../src/utils/whatIfReview.ts';
import {proposeSpendLess} from '../src/utils/whatIfBudget.ts';
import {dayTimeSlot} from '../src/utils/tripClockTime.ts';
import type {SavedItinerary,EditableActivity} from '../src/utils/pipItinerary.ts';
import type {SimulationContext} from '../src/utils/whatIfSimulation.ts';
import type {WalkLookup} from '../src/utils/walkLessSimulation.ts';
const life={stage:'planning' as const,visits:[],reviewedDates:[]};
const stop=(id:string,time:string,lat:number,category='Activity'):EditableActivity=>({id,title:id,time,category,estimate:null,place:{id,name:id,latitude:lat,longitude:115.86}});
const base=():SavedItinerary=>({id:'trip',name:'Perth',destination:'Perth, Australia',startDate:'2027-01-01',currency:'AUD',budget:0,transport:'Walk',accommodation:'',
 days:[{id:'day',day:1,items:[
 stop('optional park','09:00–10:15',-31.960),
 stop('favorite gallery','10:30–12:00',-31.958),
 stop('reservation','12:30–13:00',-31.956,'Reservation'),
 {id:'meal',title:'Lunch · place to choose',time:'13:15–13:45',category:'Food',estimate:null},
 stop('optional shops','15:00–16:00',-31.955)]},
 {id:'day2',day:2,items:[]}]});
const ctx=(p:SavedItinerary):SimulationContext=>({dayId:'day',localToday:'2026-12-31',movableIds:p.days[0].items.map(i=>i.id),lockedIds:[]});
const signal=new AbortController().signal;
const route:WalkLookup=async q=>({metres:750,seconds:600,source:'test-network',paths:[[q.origin,q.destination]]});

test('sleep preserves deadline, preferred and booked stops, meals, actual lengths, and undo',async()=>{
 const plan=base(),c=ctx(plan),snapshot=structuredClone(plan);
 const proposal=await proposeAdaptiveDay(plan,life,c,{kind:'sleep',start:10*60+30,finishBy:16*60},route,signal,['favorite gallery']);
 assert.equal(proposal.status,'ready');if(proposal.status!=='ready')return;
 assert.ok(!proposal.items.some(i=>i.id==='optional park'));
 assert.ok(proposal.items.some(i=>i.id==='favorite gallery'));
 assert.deepEqual(proposal.items.find(i=>i.id==='reservation'),plan.days[0].items[2]);
 assert.deepEqual(proposal.items.find(i=>i.id==='meal'),plan.days[0].items[3]);
 assert.ok(proposal.items.filter(i=>i.place).every(i=>dayTimeSlot(i.time)!.until<=16*60));
 const review=await reviewScenario(plan,life,c,proposal,route,signal);
 assert.equal(review.status,'ready');if(review.status!=='ready')return;
 assert.equal(review.block,null);
 const applied=confirmScenario(plan,life,c,review,true,true);assert.ok(applied);
 assert.deepEqual(undoScenario({...plan,days:applied.days},life,c,applied.token)?.days,plan.days);
 assert.deepEqual(plan,snapshot);
});

test('less time reflows earlier visits and protects later appointments instead of truncating prefix',async()=>{
 const plan=base(),c=ctx(plan);
 const proposal=await proposeAdaptiveDay(plan,life,c,{kind:'time',finishBy:15*60},route,signal,['favorite gallery']);
 assert.equal(proposal.status,'ready');if(proposal.status!=='ready')return;
 assert.ok(proposal.items.some(i=>i.id==='reservation'));
 assert.ok(proposal.items.some(i=>i.id==='favorite gallery'));
 const kept=proposal.items.at(-1)!;
 assert.equal(kept.id,'optional shops');assert.ok(dayTimeSlot(kept.time)!.until<=15*60);
});

test('skip recalculates only the retained day and does not fabricate missing route or apply protected skip',async()=>{
 const plan=base(),c=ctx(plan);
 const proposal=await proposeAdaptiveDay(plan,life,c,{kind:'skip',stopId:'optional park'},route,signal);
 assert.equal(proposal.status,'ready');if(proposal.status!=='ready')return;
 assert.ok(!proposal.items.some(i=>i.id==='optional park'));
 assert.notEqual(proposal.items.find(i=>i.id==='favorite gallery')?.time,'10:30–12:00');
 assert.deepEqual(proposal.items.find(i=>i.id==='reservation'),plan.days[0].items[2]);
 const missing=await proposeAdaptiveDay(plan,life,c,{kind:'skip',stopId:'optional park'},async()=>null,signal);
 assert.equal(missing.status,'unavailable');
 assert.equal((await proposeAdaptiveDay(plan,life,c,{kind:'skip',stopId:'reservation'},route,signal)).status,'unavailable');
 const skipLast=await proposeAdaptiveDay(plan,life,c,{kind:'skip',stopId:'optional shops'},route,signal);
 assert.equal(skipLast.status,'ready');if(skipLast.status==='ready')assert.deepEqual(skipLast.items,plan.days[0].items.slice(0,-1));
});

test('route outage alone never creates a misleading deadline or defers a stop that fits the saved clock',async()=>{
 const plan=base(),c=ctx(plan);
 const out=await proposeAdaptiveDay(plan,life,c,{kind:'sleep',start:9*60+30,finishBy:16*60},async()=>null,signal);
 assert.equal(out.status,'ready');if(out.status!=='ready')return;
 assert.ok(out.previewOnly);
 assert.equal(out.items.length,plan.days[0].items.length);
 const review=await reviewScenario(plan,life,c,out,async()=>null,signal);
 assert.equal(review.status,'ready');if(review.status!=='ready')return;
 assert.ok(review.block);assert.equal(confirmScenario(plan,life,c,review,true,true),null);
});

test('walking goal considers actual route detours and never claims an unchecked saving',async()=>{
 const plan=base();const c=ctx(plan);
 // Fictional fixture route evidence, not a claim about Perth geography.
 const a=plan.days[0].items[0],b=plan.days[0].items[1],r=plan.days[0].items[2],s=plan.days[0].items[4];
 a.time='09:00–09:30';b.time='10:30–11:00';r.time='12:30–13:00';s.time='15:00–16:00';
 const calls=new Set<string>();
 const walking:WalkLookup=async q=>{calls.add(JSON.stringify(q));const long=q.origin[0]===b.place!.latitude||q.destination[0]===b.place!.latitude;
 return {metres:long?2000:100,seconds:long?900:90,source:'test-network',paths:[[q.origin,q.destination]]};};
 const proposal=await proposeWalkGoal(plan,life,c,500,walking,signal);
 assert.equal(proposal.status,'ready');assert.ok(calls.size<=12);
 if(proposal.status!=='ready')return;
 const review=await reviewScenario(plan,life,c,proposal,walking,signal);
 assert.equal(review.status,'ready');if(review.status!=='ready')return;
 assert.ok(review.before&&review.after&&review.before.metres>review.after.metres);
 assert.deepEqual(review.suggested.find(i=>i.id==='reservation'),r);
 assert.equal((await proposeWalkGoal(plan,life,c,500,async()=>null,signal)).status,'unavailable');
});

test('spend ceiling combines checked costs without treating unknown prices or paid reservations as free',()=>{
 const p=base(),[a,b,r]=p.days[0].items;
 Object.assign(a,{estimate:25,optionalUnpaidEstimateCurrency:'AUD'});
 Object.assign(b,{estimate:35,optionalUnpaidEstimateCurrency:'AUD'});
 Object.assign(r,{estimate:100,optionalUnpaidEstimateCurrency:'AUD'});
 const out=proposeSpendLess(p,life,ctx(p),10,{expenses:[],ceiling:10});
 assert.equal(out.status,'ready');if(out.status!=='ready')return;
 assert.equal(out.budget.original,60);assert.equal(out.budget.suggested,0);assert.equal(out.budget.savings,60);
 assert.ok(out.items.some(i=>i.id==='reservation'));
 assert.ok(out.items.some(i=>i.id==='optional shops'));
 assert.equal(p.days[0].items.length,5);
});

import {provisionalVisitTimes,untimedFlexibleVisits,withDraftTimes,withDeferredTimingVisits} from '../src/utils/whatIfTimeDraft.ts';
test('missing visit times are provisional, do not mutate saved data and preserve reservations',async()=>{
 const p=base(),c=ctx(p);p.days[0].items[1].time='';p.days[0].items[4].time='';
 const original=structuredClone(p);
 const edits=provisionalVisitTimes(p,life,c);
 assert.equal(edits['favorite gallery'],'10:15–11:00');assert.equal(edits['optional shops'],'13:45–14:30');
 assert.equal(Object.hasOwn(edits,'reservation'),false);assert.deepEqual(p,original);
 const working=withDraftTimes(p,'day',edits);
 const proposal=await proposeAdaptiveDay(working,life,c,{kind:'sleep',start:9*60+30,finishBy:16*60},route,signal);
 assert.equal(proposal.status,'ready'); if(proposal.status!=='ready')return;
 const review=await reviewScenario(p,life,c,proposal,async()=>null,signal);
 assert.equal(review.status,'ready');if(review.status==='ready'){assert.ok(review.block);assert.equal(confirmScenario(p,life,c,review,true,true),null);}
 assert.deepEqual(p,original);
});
test('defer only flexible future incomplete visits, never paid/booked/must-do or unknown past',()=>{
 const p=base();p.days[0].items[0].time='';p.days[0].items[1].time='';p.days[0].items[2].time='';p.days[0].items[4].time='15:00';
 const c={...ctx(p),lockedIds:['favorite gallery']};
 assert.deepEqual(untimedFlexibleVisits(p,life,c).map(i=>i.id),['optional park','optional shops']);
 const next=withDeferredTimingVisits(p,'day',untimedFlexibleVisits(p,life,c).map(i=>i.id));
 assert.deepEqual(next.days[0].items.map(i=>i.id),['favorite gallery','reservation','meal']);
 assert.equal(p.days[0].items.length,5);
 const active={...c,localToday:'2027-01-01',localMinute:14*60};
 assert.deepEqual(untimedFlexibleVisits(p,life,active).map(i=>i.id),['optional shops']);
 assert.equal(Object.hasOwn(provisionalVisitTimes(p,life,active),'optional park'),false);
});

import {reviewManualSkip} from '../src/utils/whatIfReview.ts';
test('manual skip has independent snapshot proof; never changes retained activities, booking, or other days',()=>{
 const p=base(),c=ctx(p);p.days[0].items[1].time='';p.transport='Drive';
 const original=structuredClone(p);const review=reviewManualSkip(p,life,c,'favorite gallery');
 assert.equal(review.status,'ready');if(review.status!=='ready')return;
 assert.equal(review.manualOnly,true);assert.equal(review.before,null);assert.equal(review.after,null);assert.equal(review.block,null);
 assert.deepEqual(review.suggested,p.days[0].items.filter(i=>i.id!=='favorite gallery'));
 assert.equal(confirmScenario(p,life,c,review,false,false),null);
 assert.equal(confirmScenario(p,life,{...c,lockedIds:['favorite gallery']},review,true,false),null);
 assert.equal(confirmScenario({...p,budget:10},life,c,review,true,false),null);
 const changed=confirmScenario(p,life,c,review,true,false);assert.ok(changed);
 assert.deepEqual(changed.days[1],p.days[1]);assert.deepEqual(undoScenario({...p,days:changed.days},life,c,changed.token)?.days,p.days);
 assert.deepEqual(p,original);
 assert.equal(reviewManualSkip(p,life,c,'reservation').status,'unavailable');
 assert.equal(reviewManualSkip(p,life,{...c,localToday:'2027-01-01',localMinute:540},'favorite gallery').status,'unavailable');
});
test('partial routes retain verified paths and cannot authorize an optimized plan',async()=>{
 const p=base(),c=ctx(p);const next=p.days[0].items.filter(i=>i.id!=='optional shops');
 const r=await reviewScenario(p,life,c,{status:'ready',items:next,summary:'Possible plan'},async q=>q.origin[0]===-31.960?route(q,signal):null,signal);
 assert.equal(r.status,'ready');if(r.status!=='ready')return;
 assert.ok(r.partialRoute?.after.paths?.length);assert.ok(r.block);assert.equal(r.after,null);
 assert.equal(confirmScenario(p,life,c,r,true,true),null);
});

test('time-based walking goal accepts verified shorter walking time while exposing a longer distance',async()=>{
 const p=base(),[a,b,r]=p.days[0].items;
 p.days[0].items=[a,b,r];
 const c={...ctx(p),lockedIds:[a.id,r.id]};
 const fixture:WalkLookup=async q=>{
  const direct=q.origin[0]===a.place!.latitude&&q.destination[0]===r.place!.latitude;
  return {metres:direct?900:300,seconds:direct?480:600,source:'test-network',paths:[[q.origin,q.destination]]};
 };
 const result=await proposeWalkGoal(p,life,c,0,fixture,signal,[],10);
 assert.equal(result.status,'ready');if(result.status!=='ready')return;
 const review=await reviewScenario(p,life,c,result,fixture,signal);
 assert.equal(review.status,'ready');if(review.status!=='ready')return;
 assert.equal(review.block,null);
 assert.equal(review.before?.seconds,1200);assert.equal(review.after?.seconds,480);
 assert.equal(review.before?.metres,600);assert.equal(review.after?.metres,900);
 assert.deepEqual(review.suggested,[a,r]);
 assert.ok(confirmScenario(p,life,c,review,true,true));
 assert.equal((await proposeWalkGoal(p,life,c,100,fixture,signal)).status,'unavailable');
});

import {proposeClockWindowDraft} from '../src/utils/whatIfAdaptive.ts';
test('schedule-window fallback changes the later start even with an unrelated missing visit time',async()=>{
 const p=base(),c=ctx(p);p.days[0].items[4].time='23:50';
 const snapshot=JSON.stringify(p);
 const result=proposeClockWindowDraft(p,life,c,{kind:'sleep',start:10*60+30,finishBy:16*60});
 assert.equal(result.status,'ready');if(result.status!=='ready')return;
 assert.equal(result.items[0].id,'favorite gallery');assert.equal(result.items[0].time,'10:30–12:00');
 assert.deepEqual(result.items.find(i=>i.id==='reservation'),p.days[0].items[2]);assert.deepEqual(result.items.find(i=>i.id==='meal'),p.days[0].items[3]);
 assert.ok(!result.items.some(i=>i.id==='optional shops'));
 const missing=await reviewScenario(p,life,c,result,async()=>null,signal);assert.equal(missing.status,'ready');if(missing.status==='ready'){assert.ok(missing.block);assert.equal(confirmScenario(p,life,c,missing,true,true),null);}
 const checked=await reviewScenario(p,life,c,result,route,signal);assert.equal(checked.status,'ready');if(checked.status==='ready'){assert.equal(checked.block,null);assert.ok(confirmScenario(p,life,c,checked,true,true));}
 assert.equal(JSON.stringify(p),snapshot);
 const conflict=proposeClockWindowDraft(p,life,{...c,lockedIds:['optional park']},{kind:'sleep',start:10*60+30,finishBy:16*60});assert.equal(conflict.status,'unavailable');if(conflict.status==='unavailable')assert.match(conflict.reason,/10:30.*protected stop optional park/);
});
