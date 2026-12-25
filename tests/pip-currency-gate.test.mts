import test from 'node:test';
import assert from 'node:assert/strict';
import {pipPlanningChoices} from '../src/utils/pipPlanningContext.ts';
import {runTravelAgent} from '../server/travel-agent.mjs';
const draft={destination:'Melbourne, Australia',currency:'AUD',budget:999,days:[{items:[{title:'Museum visit',time:'11:00'}]}]};
const noModel=async()=>assert.fail('Missing currency must not consume model quota');
test('ambiguous dollar, yen and unsupported currency amounts ask before any model call',async()=>{
 for(const question of ['Plan a 1-day trip to Melbourne with a total budget of 500','Plan a 1-day trip to Melbourne for $500','Plan a 1-day trip to Melbourne with ¥500','Plan a 1-day trip to Melbourne with budget XYZ 500','帮我规划墨尔本1天旅行，总预算500']){
  const result=await runTravelAgent({question},{complete:noModel});
  assert.match(result.answer,/budget and currency|总预算和币种/);assert.equal(result.itinerary,undefined);
 }
});
test('one supported currency-only reply completes the previous monetary total without guessing',async()=>{
 const question='Plan a 1-day trip to Melbourne with total budget 200000';
 const clarification=await runTravelAgent({question},{complete:noModel});
 const history=[{role:'user' as const,content:question},{role:'assistant' as const,content:clarification.answer}];
 assert.deepEqual(pipPlanningChoices('Japanese yen',history).budget,{amount:200000,currency:'JPY'});
 const result=await runTravelAgent({question:'JPY',history},{complete:async()=>({content:JSON.stringify(draft)})});
 assert.equal(result.itinerary?.currency,'JPY');assert.equal(result.itinerary?.budget,200000);
});
test('currency-only reply cannot infer a date, day count or more than one amount',async()=>{
 const prompt='What is your total budget and currency?';
 for(const text of ['Plan a 1-day trip to Melbourne from 2027-03-20','Plan a trip to Melbourne with budget $500 or $1000','Plan a trip to Melbourne with $500 or $1000','Plan a 1-day trip to Melbourne with an earlier budget of AUD 700']){
  const history=[{role:'user' as const,content:text},{role:'assistant' as const,content:prompt}];
  const result=await runTravelAgent({question:'JPY',history},{complete:noModel});
  assert.equal(result.itinerary,undefined);assert.match(result.answer,/budget and currency/);
 }
});
test('no model-generated AUD total is accepted without explicit user monetary input',async()=>{
 const result=await runTravelAgent({question:'Plan a 1-day trip to Melbourne'},{complete:async()=>({content:JSON.stringify(draft)})});
 assert.equal(result.itinerary,undefined);assert.match(result.answer,/budget and currency/);
});
test('explicit supported source currency and legitimate nonmonetary turns remain available',async()=>{
 assert.deepEqual(pipPlanningChoices('Plan a trip to Melbourne with 200000 Japanese yen').budget,{amount:200000,currency:'JPY'});
 assert.deepEqual(pipPlanningChoices('Plan a trip to Tokyo with 500 Australian dollars').budget,{amount:500,currency:'AUD'});
 const result=await runTravelAgent({question:'What is Melbourne famous for?'},{complete:async()=>({content:'Its coffee culture.'})});
 assert.equal(result.answer,'Its coffee culture.');
 const result2=await runTravelAgent({question:'Plan a 1-day trip to Melbourne with an AUD 500 budget'},{complete:async()=>({content:JSON.stringify(draft)})});
 assert.equal(result2.itinerary?.currency,'AUD');assert.equal(result2.itinerary?.budget,500);
});
