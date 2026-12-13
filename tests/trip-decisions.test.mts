import assert from 'node:assert/strict';
import {test} from 'node:test';
import {reviewTripDecisions,type DecisionInput} from '../src/utils/tripDecisions.ts';
const base:DecisionInput={tripId:'tokyo',cityKey:'JP:Tokyo',localDate:'2026-12-13',stops:[{id:'walk',time:'10:00–11:00',setting:'outdoor'},{id:'museum',time:'10:30',setting:'indoor'},{id:'dinner',time:'Evening',setting:'unknown'}],budget:{currency:'JPY',minor:1000},receipts:[{tripId:'tokyo',currency:'JPY',minor:1100},{tripId:'tokyo',currency:'AUD',minor:150},{tripId:'osaka',currency:'JPY',minor:5000}]};
test('separates confirmed schedule and budget conflicts, forecast risks and unknowns without writes',()=>{
 const input={...base,forecast:{cityKey:base.cityKey,localDate:base.localDate,source:'synthetic forecast',probability:70}};
 const before=structuredClone(input);
 const result=reviewTripDecisions(input);
 assert.deepEqual(result.map(x=>[x.code,x.status]),[['time-overlap','confirmed'],['time-unknown','unknown'],['rain-risk','risk'],['over-budget','confirmed'],['other-currencies','unknown']]);
 assert.deepEqual(result[2].stopIds,['walk']);
 assert.deepEqual(result[3].evidence,{currency:'JPY',budgetMinor:1000,actualMinor:1100,overMinor:100});
 assert.deepEqual(input,before);
});
test('does not reuse a different day, destination, or invalid forecast',()=>{
 for(const forecast of [undefined,{cityKey:'AU:Melbourne',localDate:base.localDate,source:'fixture',probability:99},{cityKey:base.cityKey,localDate:'2026-12-14',source:'fixture',probability:99},{cityKey:base.cityKey,localDate:base.localDate,source:'fixture',probability:101}]){
  const result=reviewTripDecisions({...base,forecast});
  assert.strictEqual(result.some(x=>x.code==='rain-risk'),false);
  assert.strictEqual(result.find(x=>x.code==='weather-unknown')?.status,'unknown');
 }
});
test('missing or unsafely totalled data are unknown, and amount zero is valid',()=>{
 const input:DecisionInput={...base,stops:[],budget:{currency:'JPY',minor:0},receipts:[{tripId:'tokyo',currency:'JPY',minor:10}]};
 assert.equal(reviewTripDecisions(input)[0].code,'over-budget');
 assert.equal(reviewTripDecisions({...input,budget:undefined})[0].code,'budget-unknown');
 assert.equal(reviewTripDecisions({...input,receipts:[{tripId:'tokyo',currency:'JPY',minor:-1}]})[0].status,'unknown');
});
