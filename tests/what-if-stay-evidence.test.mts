import test from 'node:test';
import assert from 'node:assert/strict';
import {staySimulation,stayEstimateLabels} from '../src/utils/whatIfStayEvidence.ts';
import {resolveStayDayAnchors} from '../src/utils/stayRouting.ts';
import {reviewScenario,confirmScenario,undoScenario} from '../src/utils/whatIfReview.ts';
import {proposeLessTimeWithStay,proposeSleepAdjustment} from '../src/utils/whatIfTiming.ts';
import {proposeSkip} from '../src/utils/whatIfStops.ts';
import {simulateWalkLess,confirmWalkLess,undoWalkLess,type WalkQuery,type WalkLookup} from '../src/utils/walkLessSimulation.ts';
import {proposeSpendLess} from '../src/utils/whatIfBudget.ts';
import type {EditableActivity,SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {StayDraft} from '../src/utils/stayDraft.ts';
import type {SimulationContext} from '../src/utils/whatIfSimulation.ts';
const date='2030-01-02',life={stage:'planning' as const,visits:[],reviewedDates:[]};
const hotel=(id:string,checkIn:string,checkOut:string,latitude:number):StayDraft=>({id:id.replaceAll(' ','-'),name:id,checkIn,checkOut,point:{name:id,latitude,longitude:115,confirmation:'user-confirmed'},estimate:{kind:'estimate',amountMinor:12000,currency:'AUD',basis:'night'}});
const stays=[{...hotel('Hotel A','2030-01-01',date,-32.01),checkOutTime:'10:00'}, {...hotel('Hotel B',date,'2030-01-04',-31.94),checkInTime:'11:00'}];
const accommodation=staySimulation(date,resolveStayDayAnchors(stays,date),stays)!;
const stop=(id:string,time:string,index:number,category='Indoor'):EditableActivity=>({id,title:id,time,category,estimate:null,place:{id,name:id,latitude:-32+index/100,longitude:115}});
const items=[stop('a','05:00–05:30',0),stop('b','06:00–06:30',1),stop('c','07:00–07:30',2),stop('d','08:00–08:30',3),stop('e','09:00–09:30',4)];
const plan:SavedItinerary={id:'trip',destination:'Perth, Australia',name:'Trip',startDate:date,currency:'AUD',budget:400,accommodation:'Legacy note',transport:'Walking',days:[{id:'day',day:1,items}]};
const c:SimulationContext={dayId:'day',localToday:'2030-01-01',movableIds:['a','b','c','d','e'],lockedIds:[],stay:accommodation};
const signal=new AbortController().signal;
function lookup(calls:WalkQuery[],seconds=600):WalkLookup{return async q=>{calls.push(q);return {metres:1000,seconds,source:'fixture',paths:[[q.origin,q.destination]]};};}
test('calendar transitions resolve only confirmed hotel points, including explicit off and unknown pin',()=>{
 assert.equal(accommodation.start?.stayId,'Hotel-A');assert.equal(accommodation.return?.stayId,'Hotel-B');assert.equal(accommodation.checkoutBy,600);assert.equal(accommodation.checkinAt,660);assert.equal(accommodation.uncertain,false);
 assert.deepEqual(stayEstimateLabels(accommodation).map(x=>x.includes('per night')),[true,true]);
 const bad=[{...stays[0],point:null},stays[1]];
 assert.equal(staySimulation(date,resolveStayDayAnchors(bad,date),bad)?.uncertain,true);
 assert.equal(staySimulation(date,resolveStayDayAnchors(bad,date,{start:null}),bad,{start:null})?.uncertain,false);
});
test('Sleep more and Skip include both hotel transfer legs, compare and undo without saving synthetic hotel stops',async()=>{
 for(const proposal of [proposeSleepAdjustment(plan,life,c,315),proposeSkip(plan,life,c,'b')]){
  assert.equal(proposal.status,'ready');const calls:WalkQuery[]=[];
  const review=await reviewScenario(plan,life,c,proposal,lookup(calls,300),signal);assert.equal(review.status,'ready');if(review.status!=='ready')continue;
  assert.equal(review.block,null);assert.equal(review.routeItems.before[0].title,'Depart from Hotel A');assert.equal(review.routeItems.after.at(-1)?.title,'Return to Hotel B');
  assert.ok(calls.some(q=>q.origin[0]===-32.01));assert.ok(calls.some(q=>q.destination[0]===-31.94));
  assert.equal(review.before?.metres,6000);assert.ok(review.accommodation?.afterReturn!==undefined);
  const changed={...c,stay:{...accommodation,return:null}};assert.equal(confirmScenario(plan,life,changed,review,true,true),null);
  const applied=confirmScenario(plan,life,c,review,true,true);assert.ok(applied);
  assert.ok(applied.days[0].items.every(i=>!i.id.startsWith('what-if-hotel:')));
  assert.deepEqual(undoScenario({...plan,days:applied.days},life,c,applied.token)?.days,plan.days);
 }
});
test('Less time derives return from checked route, not simply end of last visit; protects fixed visits',async()=>{
 const calls:WalkQuery[]=[];const proposal=await proposeLessTimeWithStay(plan,life,c,575,lookup(calls),signal);
 assert.equal(proposal.status,'ready');if(proposal.status!=='ready')return;
 assert.equal(proposal.items.at(-1)?.id,'d');assert.match(proposal.summary,/Return to Hotel B around 08:40/);
 const r=await reviewScenario(plan,life,c,proposal,lookup(calls),signal);assert.equal(r.status,'ready');if(r.status==='ready'){assert.equal(r.block,null);assert.equal(r.accommodation?.afterReturn,520);}
 const locked={...c,lockedIds:['e']};assert.equal((await proposeLessTimeWithStay(plan,life,locked,575,lookup([]),signal)).status,'unavailable');
 const unavailable=await proposeLessTimeWithStay(plan,life,c,530,async()=>null,signal);assert.ok(unavailable.status==='unavailable'||unavailable.previewOnly);
});
test('Walk less counts verified hotel legs for both orders; hotel deletion invalidates proof',async()=>{
 const ctx={...c,movableIds:['b','c','d'],lockedIds:['a','e']};const calls:WalkQuery[]=[];
 const r=await simulateWalkLess(plan,life,ctx,async q=>{calls.push(q);const p=q.origin[0],n=q.destination[0];return {metres:p===-32&&n===-31.98||p===-31.98&&n===-31.99||p===-31.99&&n===-31.97?100:1000,seconds:300,source:'fixture'};},signal);
 assert.equal(r.status,'ready');if(r.status!=='ready')return;
 assert.equal(r.includesAccommodation,true);assert.equal(r.original.metres,6000);assert.ok(r.proposed.metres<6000);assert.ok(calls.length<=12);
 assert.equal(confirmWalkLess(plan,life,{...ctx,stay:{...accommodation,start:null}},r,true),null);
 const applied=confirmWalkLess(plan,life,ctx,r,true);assert.ok(applied);
 assert.deepEqual(undoWalkLess({...plan,days:applied.days},life,ctx,applied.undo,true)?.days,plan.days);
});
test('Spend less can skip explicitly unpaid optional activity while identified hotel payment stays unchanged',async()=>{
 const paid={id:'invoice',itineraryId:plan.id,name:'Hotel A room',category:'Accommodation' as const,amount:12000,currency:'AUD',day:date};
 const p={...plan,days:[{...plan.days[0],items:items.map(i=>i.id==='b'?{...i,estimate:20,optionalUnpaidEstimateCurrency:'AUD'}:i)}]};
 const proposal=proposeSpendLess(p,life,c,15,{expenses:[paid]});assert.equal(proposal.status,'ready');if(proposal.status!=='ready')return;
 assert.equal(proposal.budget.savings,20);const r=await reviewScenario(p,life,c,proposal,lookup([]),signal);
 assert.equal(r.status,'ready');if(r.status==='ready')assert.equal(r.block,null);assert.equal(paid.amount,12000);
});
test('unconfirmed hotel allows activity preview, but not Apply; disconnected route is never fabricated',async()=>{
 const proposal=proposeSkip(plan,life,c,'b');const a={...c,stay:{...accommodation,uncertain:true}};
 const review=await reviewScenario(plan,life,a,proposal,lookup([]),signal);assert.equal(review.status,'ready');if(review.status==='ready'){assert.ok(review.block);assert.equal(confirmScenario(plan,life,a,review,true,true),null);}
 const missing=await reviewScenario(plan,life,c,proposal,async q=>q.destination[0]===-31.94?null:{metres:10,seconds:10,source:'fixture'},signal);
 assert.equal(missing.status,'ready');if(missing.status==='ready'){assert.equal(missing.after,null);assert.ok(missing.block);}
});

test('today: removing the last future stop still checks the return from the last visited stop',async()=>{
 const today={...c,localToday:date,localMinute:510,movableIds:['e'],lockedIds:['a','b','c','d']};
 const proposal=proposeSkip(plan,life,today,'e'),calls:WalkQuery[]=[];
 assert.equal(proposal.status,'ready');const r=await reviewScenario(plan,life,today,proposal,lookup(calls),signal);
 assert.equal(r.status,'ready');if(r.status!=='ready')return;
 assert.equal(r.block,null);assert.equal(r.routeItems.after[0].id,'d');assert.equal(r.routeItems.after.at(-1)?.title,'Return to Hotel B');
 assert.equal(r.accommodation?.afterReturn,520);assert.ok(calls.some(q=>q.origin[0]===items[3].place!.latitude&&q.destination[0]===-31.94));
});
test('today: hotel departure proof expires once the latest departure passes, even before the first visit starts',async()=>{
 const today={...c,localToday:date,localMinute:270};const proposal=proposeSleepAdjustment(plan,life,today,315);
 const r=await reviewScenario(plan,life,today,proposal,lookup([]),signal);assert.equal(r.status,'ready');if(r.status!=='ready')return;
 assert.equal(r.block,null);assert.equal(r.accommodation?.afterDeparture,305);
 assert.equal(confirmScenario(plan,life,{...today,localMinute:306},r,true,true),null);
});
test('incomplete hotel route may show a partial walking suggestion but cannot apply or claim full route',async()=>{
 const ctx={...c,movableIds:['b','c','d'],lockedIds:['a','e']};
 const r=await simulateWalkLess(plan,life,ctx,async q=>{if(q.origin[0]===-32.01||q.destination[0]===-31.94)return null;
  const p=q.origin[0],n=q.destination[0];return {metres:p===-32&&n===-31.98||p===-31.98&&n===-31.99||p===-31.99&&n===-31.97?100:1000,seconds:300,source:'fixture'};},signal);
 assert.equal(r.status,'ready');if(r.status!=='ready')return;
 assert.equal(r.accommodationIncomplete,true);assert.equal(r.includesAccommodation,undefined);assert.equal(r.original.metres,4000);assert.equal(confirmWalkLess(plan,life,ctx,r,true),null);
});
