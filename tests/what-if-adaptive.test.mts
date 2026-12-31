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

test('a nine-stop mixed-time sightseeing day never collapses to its only restaurant when delaying the start',async()=>{
 const p=base();
 const entries=[
  stop('Early sight','10:30',-31.960,'Attraction'),
  stop('Museum','',-31.959,'Museum'),
  stop('Restaurant','12:30–13:30',-31.958,'Food'),
  stop('Gallery','',-31.957,'Gallery'),
  stop('Park','',-31.956,'Garden'),
  stop('Landmark','',-31.955,'Sightseeing'),
  stop('Square','',-31.954,'Activity'),
  stop('Distant attraction','',-31.50,'Sightseeing'),
  stop('Last visit','',-31.953,'Attraction'),
 ];
 p.days[0].items=entries;const c=ctx(p),snapshot=structuredClone(p);
 let calls=0;
 const missing:WalkLookup=async()=>{calls++;return null;};
 const req={kind:'sleep' as const,start:12*60+30,finishBy:1439,flexibleEnd:true};
 const draft=await proposeAdaptiveDay(p,life,c,req,missing,signal);
 assert.equal(draft.status,'ready');if(draft.status!=='ready')return;
 assert.equal(calls,0);
 assert.equal(draft.previewOnly!==undefined,true);
 assert.deepEqual(draft.items.map(i=>i.id),entries.map(i=>i.id));
 assert.deepEqual(draft.estimatedTimeIds,entries.filter(i=>i.id!=='Restaurant').map(i=>i.id));
 assert.equal(dayTimeSlot(draft.items[0].time)?.from,750);
 assert.ok(draft.items.every(i=>dayTimeSlot(i.time)?.until!==undefined));
 const reviewed=await reviewScenario(p,life,c,draft,missing,signal);
 assert.equal(reviewed.status,'ready');
 if(reviewed.status==='ready'){assert.ok(reviewed.block);assert.equal(confirmScenario(p,life,c,reviewed,true,true),null);}
 assert.deepEqual(p,snapshot);
});

test('verified route failure does not trigger omission search or apply a meal-only Sleep More result',async()=>{
 const p=base(),c=ctx(p);
 const entries=p.days[0].items.filter(i=>i.id!=='reservation');
 p.days[0].items=entries;
 let calls=0;const missing:WalkLookup=async()=>{calls++;return null;};
 const result=await proposeAdaptiveDay(p,life,c,{kind:'sleep',start:9*60+15,finishBy:1439,flexibleEnd:true},missing,signal);
 assert.equal(result.status,'ready');if(result.status==='ready'){assert.equal(result.items.length,entries.length);assert.ok(result.previewOnly);}
 assert.equal(calls,1);
 const restaurant=stop('Restaurant','12:30–13:30',-31.958,'Food');
 const dining={...p,days:[{...p.days[0],items:[entries[0],restaurant]}]};
 const rejected=await reviewScenario(dining,life,ctx(dining),{status:'ready',items:[restaurant],summary:'Sleep later',sleepStart:12*60+30},route,signal);
 assert.equal(rejected.status,'ready');
 if(rejected.status==='ready'){assert.match(rejected.block??'',/non-meal visits/);assert.equal(confirmScenario(dining,life,ctx(dining),rejected,true,true),null);}
});

test('a verified long transfer is prioritized over unrelated optional local sights, within the existing lookup cap',async()=>{
 const p=base(),entries=[
  stop('Local one','09:00–09:45',-31.960),
  stop('Local two','10:00–10:45',-31.959),
  stop('Local three','11:00–11:45',-31.958),
  stop('Local four','12:00–12:45',-31.957),
  stop('Local five','13:00–13:45',-31.956),
  stop('Local six','14:00–14:45',-31.955),
  stop('Distant attraction','15:00–15:30',-31.50),
  stop('Local seven','17:00–17:45',-31.954),
  stop('Local eight','18:00–18:45',-31.953),
 ];
 p.days[0].items=entries;const c=ctx(p),snapshot=structuredClone(p);
 const keys=new Set<string>();
 // Controlled evidence: a 9-hour walk to/from one remote pin, local legs
 // take 8 minutes. No real-provider claims or requests are made.
 const checked:WalkLookup=async q=>{
  keys.add(JSON.stringify([q.origin,q.destination,q.date,q.time]));
  const remote=q.origin[0]===-31.50||q.destination[0]===-31.50;
  return {metres:remote?40000:500,seconds:remote?9*3600:8*60,source:'test-network'};
 };
 const result=await proposeAdaptiveDay(p,life,c,{kind:'sleep',start:10*60+30,finishBy:20*60,flexibleEnd:false},checked,signal);
 assert.equal(result.status,'ready');if(result.status!=='ready')return;
 assert.deepEqual(result.items.map(i=>i.id),entries.filter(i=>i.id!=='Distant attraction').map(i=>i.id));
 assert.match(result.details?.join(' ')??'',/checked 540 min walk.*Distant attraction/);
 assert.ok(keys.size<=12);
 const review=await reviewScenario(p,life,c,result,checked,signal);
 assert.equal(review.status,'ready');if(review.status==='ready'){assert.equal(review.block,null);assert.ok(confirmScenario(p,life,c,review,true,true));}
 assert.deepEqual(p,snapshot);
});

test('Walk less checks a seventy-minute reduction with nine mixed-time visits without waiting for complete clocks',async()=>{
 const p=base();p.days[0].items=[
  stop('Local one','10:30',-31.960),
  stop('Local two','',-31.959),
  stop('Local three','',-31.958),
  stop('Local four','13:30–14:30',-31.957,'Food'),
  stop('Local five','',-31.956),
  stop('Local six','',-31.955),
  stop('Remote attraction','',-31.50),
  stop('Local seven','',-31.954),
  stop('Local eight','',-31.953),
 ];
 const c={...ctx(p),lockedIds:['Local four']},snapshot=structuredClone(p);
 const keys=new Set<string>();
 const checked:WalkLookup=async q=>{
  keys.add(JSON.stringify([q.origin,q.destination,q.date,q.time]));
  const remote=q.origin[0]===-31.50||q.destination[0]===-31.50;
  return {metres:remote?30000:500,seconds:remote?7*3600:8*60,source:'test-network'};
 };
 const proposal=await proposeWalkGoal(p,life,c,0,checked,signal,[],70);
 assert.equal(proposal.status,'ready');if(proposal.status!=='ready')return;
 assert.equal(proposal.previewOnly,undefined);
 assert.deepEqual(proposal.items.find(i=>i.id==='Local four'),p.days[0].items[3]);
 assert.deepEqual(proposal.items.map(i=>i.id),p.days[0].items.filter(i=>i.id!=='Remote attraction').map(i=>i.id));
 assert.equal(proposal.estimatedTimeIds?.length,7);
 assert.ok(proposal.items.every(i=>dayTimeSlot(i.time)!.until>dayTimeSlot(i.time)!.from));
 assert.ok(keys.size<=12);
 const review=await reviewScenario(p,life,c,proposal,checked,signal);
 assert.equal(review.status,'ready');if(review.status==='ready'){
  assert.ok(review.before&&review.after);
  assert.ok(review.before.seconds-review.after.seconds>=70*60);
  assert.equal(review.block,null);assert.equal(review.hoursNeeded,true);
  assert.equal(confirmScenario(p,life,c,review,true,false),null);
  const applied=confirmScenario(p,life,c,review,true,true);assert.ok(applied);
  assert.deepEqual(undoScenario({...p,days:applied.days},life,c,applied.token)?.days,p.days);

 }
 const unverifiableReview=await reviewScenario(p,life,c,proposal,async()=>null,signal);
 if(unverifiableReview.status==='ready'){assert.ok(unverifiableReview.block);assert.equal(confirmScenario(p,life,c,unverifiableReview,true,true),null);}
 assert.deepEqual(p,snapshot);
 const outage=await proposeWalkGoal(p,life,c,0,async()=>null,signal,[],70);
 assert.equal(outage.status,'ready');
 if(outage.status==='ready'){
  assert.ok(outage.previewOnly);assert.equal(outage.preparationOnly,undefined);
  assert.match(outage.details?.join(' ')??'',/Walking reduction cannot be verified/);
  assert.deepEqual(outage.items.map(i=>i.id),p.days[0].items.map(i=>i.id));
  const failed=await reviewScenario(p,life,c,outage,async()=>null,signal);
  if(failed.status==='ready')assert.equal(confirmScenario(p,life,c,failed,true,true),null);
 }
 assert.deepEqual(p,snapshot);
});
