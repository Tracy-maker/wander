import test from 'node:test';
import assert from 'node:assert/strict';
import {decisionComparison,decisionGoalStatus,scheduleEvidence,decisionChanges} from '../src/utils/whatIfDecisionMetrics.ts';
import type {EditableActivity} from '../src/utils/pipItinerary.ts';
import type {ReadyReview} from '../src/utils/whatIfReview.ts';

const stop=(id:string,time:string,category='Sightseeing',estimate:number|null=10):EditableActivity=>({id,title:id,time,category,estimate});
const original=[stop('a','09:00–10:00'),stop('lunch','12:00–13:00','Food',15),stop('b','14:00–15:00')];
const suggested=[original[1],original[2]];
const walk={metres:2500,seconds:1800,fits:true,sources:['fixture']};
const review=(patch:Partial<ReadyReview>={}):ReadyReview=>({status:'ready',proposal:{status:'ready',summary:'Example',items:suggested},original,suggested,before:walk,after:{...walk,metres:1500,seconds:1200},block:null,hoursNeeded:false,routeItems:{before:original,after:suggested},remainingOnly:false,...patch});

test('all six share actual saved time boundaries, visits, meals, unallocated gaps and checked walking deltas',()=>{
 const evidence=scheduleEvidence(original);
 assert.deepEqual(evidence,{start:540,finish:900,span:360,visits:120,breaks:60,transfers:0,gap:180});
 for(const kind of ['rain','sleep','walk','spend','time','skip'] as const){
  const rows=decisionComparison({...review(),kind,currency:'AUD'}).rows;
  const row=(label:string)=>rows.find(r=>r.label===label)!;
  assert.deepEqual(row('Start'),{label:'Start',before:'09:00',after:'12:00',delta:'180 min later'});
  assert.deepEqual(row('Scheduled day span'),{label:'Scheduled day span',before:'360 min',after:'180 min',delta:'180 min less'});
  assert.deepEqual(row('Walk between stops'),{label:'Walk between stops',before:'2.50 km',after:'1.50 km',delta:'1.00 km less'});
  assert.equal(row('Walking time (estimated)').delta,'10 min less');
  assert.equal(row('Saved cost estimates').delta,'AUD\u00a010.00 less (28.6% of recorded estimates)');
 }
});
test('unknown prices, foreign currency, partial route and missing time produce no invented deltas',()=>{
 const partial=[stop('a','09:00–10:00','Sightseeing',null),stop('b','14:00','Sightseeing',0)];
 const rows=decisionComparison({original:partial,suggested:[original[0]],before:null,after:walk,kind:'skip',currency:'AUD'}).rows;
 const row=(label:string)=>rows.find(r=>r.label===label)!;
 assert.equal(row('Finish').before,'Not set');assert.equal(row('Scheduled day span').delta,undefined);
 assert.equal(row('Scheduled visits').before,'Not set');assert.equal(row('Walk between stops').before,'Not verified');
 assert.equal(row('Walk between stops').delta,undefined);assert.equal(row('Saved cost estimates').delta,undefined);
 const foreign=[{...original[0],optionalUnpaidEstimateCurrency:'JPY'}];
 assert.equal(decisionComparison({original:foreign,suggested:[original[0]],before:null,after:null,currency:'AUD',kind:'spend'}).rows.find(r=>r.label==='Saved cost estimates')?.delta,undefined);
});
test('time and walking goals distinguish achieved, incomplete and missed; no inferred route when manually skipping',()=>{
 assert.match(decisionGoalStatus(review(),{type:'sleep',minute:720,finishBy:900},original),/goal met/);
 assert.match(decisionGoalStatus(review(),{type:'sleep',minute:780,finishBy:900},original),/not met/);
 assert.match(decisionGoalStatus(review(),{type:'time',minute:840},original),/not met/);
 assert.match(decisionGoalStatus(review({block:'Missing route'}),{type:'time',minute:900},original),/needs review/);
 assert.match(decisionGoalStatus(review({before:null}),{type:'walk',metres:1000},original),/cannot be verified/);
 assert.match(decisionGoalStatus(review(),{type:'walk',metres:0,minutes:10},original),/Goal met/);
 assert.match(decisionGoalStatus(review(),{type:'walk',metres:0,minutes:11},original),/not met/);
 assert.match(decisionGoalStatus(review({manualOnly:true,before:null,after:null}),{type:'skip',id:'a'},original),/route not recalculated/);
});
test('change reasons and scopes do not classify retained stops twice',()=>{
 const changes=decisionChanges(original,suggested,'skip');
 assert.equal(changes.kept.length,2);assert.equal(changes.changed.length,0);
 assert.deepEqual(changes.removed.map(x=>x.stop.id),['a']);
 assert.match(changes.removed[0].reason,/set aside/);
});
