import test from 'node:test';
import assert from 'node:assert/strict';
import {pipTravelRequest,applyDietaryConstraint} from '../src/utils/pipTravelRequest.ts';
import {pipPlanningChoices} from '../src/utils/pipPlanningContext.ts';
import {validateTripPreferences} from '../src/utils/pipTripPreferences.ts';
import {runTravelAgent} from '../server/travel-agent.mjs';
const question='Plan a 3-day trip to Tokyo, Japan from Melbourne, Australia starting 2031-03-20 for 2 travelers with AUD 2,000, Money Saver, vegan food, beaches and museums, wheelchair access.';
test('public origin and destination remain separate with explicit travel choices',()=>{
 const travel=pipTravelRequest(question,null),choices=pipPlanningChoices(question);
 assert.equal(travel.destination,'Tokyo, Japan');assert.equal(travel.departureCity,'Melbourne, Australia');
 assert.equal(travel.preferences?.food,'vegan');assert.deepEqual(travel.preferences?.sightInterests,['culture','outdoors']);
 assert.equal(travel.preferences?.accessibility,'step-free');assert.equal(travel.preferences?.pace,'relaxed');
 assert.deepEqual(choices.budget,{amount:2000,currency:'AUD'});assert.equal(choices.days,3);assert.equal(choices.travelerCount,2);assert.equal(choices.startDate,'2031-03-20');
 const history=[{role:'user' as const,content:'Plan a 3-day trip to Tokyo, Japan with AUD2000'},{role:'assistant' as const,content:'Where are you leaving from?'}];
 const reply=pipTravelRequest('Melbourne, Australia',history);assert.equal(reply.destination,'Tokyo, Japan');assert.equal(reply.departureCity,'Melbourne, Australia');
});
test('explicit exclusions are not silently recorded as positive interests or dietary needs',()=>{
 const result=pipTravelRequest('Plan a trip to Tokyo, Japan with vegetarian food, no vegan, no museums, beaches, no wheelchair',null);
 assert.equal(result.preferences?.food,'vegetarian');assert.equal(result.preferences?.sight,'outdoors');assert.equal(result.preferences?.accessibility,undefined);
});
test('nights preserve duration, but contradictory day count requires confirmation and hotel nights are not trip duration',()=>{
 assert.deepEqual(pipPlanningChoices('Plan a trip to Tokyo for 2 nights'),{days:3,nights:2});
 assert.equal(pipPlanningChoices('Plan a 5-day trip to Tokyo for 2 nights').needsDateClarification,true);
 assert.deepEqual(pipPlanningChoices('Plan a 5-day trip to Tokyo with hotel for 2 nights'),{days:5});
});
test('legacy preferences remain valid and additive metadata excludes unrecognized values',()=>{
 assert.deepEqual(validateTripPreferences({food:'vegetarian',sight:'culture'}),{food:'vegetarian',sight:'culture'});
 assert.deepEqual(validateTripPreferences({food:'vegan',sight:'culture',sightInterests:['culture','outdoors','untrusted'],accessibility:'step-free'}),{food:'vegan',sight:'culture',sightInterests:['culture','outdoors'],accessibility:'step-free'});
});
test('free chat accepts only explicit origin, budget and user dietary preference; model claims remain unverified',async()=>{
 const model={destination:'Tokyo, Japan',departureCity:'Osaka, Japan',budget:123,currency:'JPY',days:Array.from({length:3},()=>({items:[{title:'Invented restaurant',time:'12:30',category:'Food',estimate:100},{title:'Museum idea',time:'15:00',category:'Sightseeing',estimate:50}]}))};
 const result=await runTravelAgent({question},{complete:async()=>({content:JSON.stringify(model)})});
 assert.equal(result.itinerary?.departureCity,'Melbourne, Australia');assert.equal(result.itinerary?.currency,'AUD');assert.equal(result.itinerary?.budget,2000);
 assert.equal(result.itinerary?.planningPreferences?.food,'vegan');assert.equal(result.itinerary?.days[0].items[0].title,'Meal · vegan venue to confirm');
 assert.ok(result.itinerary?.days.every(day=>day.items.every(item=>item.estimate===null&&!item.place)));
 const unconfirmed=await runTravelAgent({question:'Plan a 3-day trip to Tokyo, Japan with AUD2000'},{complete:async()=>({content:JSON.stringify(model)})});
 assert.equal(unconfirmed.itinerary?.departureCity,undefined);
});
