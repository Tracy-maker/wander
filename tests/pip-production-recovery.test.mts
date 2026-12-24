import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pipTravelRequest,matchesRequestedDestination,applyDietaryConstraint} from '../src/utils/pipTravelRequest.ts';
import {runTravelAgent} from '../server/travel-agent.mts';
import {validateEditableItinerary,saveItinerary,readItineraries} from '../src/utils/pipItinerary.ts';
import {fillTripDraft,tripCandidates} from '../src/utils/pipFillTrip.ts';
import {validateTripPreferences} from '../src/utils/pipTripPreferences.ts';
const q='Plan a 2-day trip to Tokyo, Japan starting 2027-03-20 for 1 adult, total budget AUD 300, vegetarian only, museums, walk less.';
const plan={destination:'Tokyo, Japan',currency:'AUD',budget:300,startDate:'2027-03-20',days:[{items:[{title:'Steak House lunch',time:'12:30',category:'Food',estimate:20},{title:'Museum',time:'15:00',category:'Sightseeing',estimate:null}]},{items:[{title:'Breakfast',time:'09:00',category:'Food',estimate:null}]}]};
test('explicit qualified city and preferences survive clarification, model failure and guided fallback context',()=>{
 const context=pipTravelRequest(q,null);
 assert.equal(context.destination,'Tokyo, Japan');assert.deepEqual(context.preferences,{food:'vegetarian',sight:'culture',pace:'relaxed'});
 assert.equal(matchesRequestedDestination(context.destination,'Tokyo'),true);
 assert.equal(matchesRequestedDestination(context.destination,'Paris, France'),false);
 assert.equal(matchesRequestedDestination(context.destination,'Tokyo, France'),false);
});
test('a structurally valid but wrong-city response never creates a draft; both models share the same validation',async()=>{
 const r=await runTravelAgent({question:q},{complete:async()=>({content:JSON.stringify({...plan,destination:'Paris, France'})})});
 assert.equal(r.itinerary,undefined);assert.equal(r.itineraryIncomplete,true);
 const correct=await runTravelAgent({question:q},{complete:async()=>({content:JSON.stringify(plan)})});
 assert.equal(correct.itinerary?.destination,'Tokyo, Japan');
 assert.equal(correct.itinerary?.days[0].items[0].title,'Lunch · vegetarian venue to confirm');
 assert.equal(correct.itinerary?.days[0].items[0].estimate,null);
 assert.equal(correct.itinerary?.days[0].items[1].title,'Museum');
});
test('reviewed preferences round-trip through save and read; private prose is not stored as a preference',()=>{
 const editable=validateEditableItinerary({...plan,planningPreferences:{food:'vegetarian',sight:'culture',pace:'relaxed',privateNote:'private'}});
 const rows=new Map<string,string>();const storage={getItem:(k:string)=>rows.get(k)??null,setItem:(k:string,v:string)=>rows.set(k,v)};
 const saved=saveItinerary(storage,editable,{reviewedDraft:true});
 assert.deepEqual(readItineraries(storage)[0].planningPreferences,{food:'vegetarian',sight:'culture',pace:'relaxed'});
 assert.equal(saved.planningPreferences?.food,'vegetarian');assert.doesNotMatch(JSON.stringify(readItineraries(storage)),/privateNote/);
 assert.equal(validateTripPreferences({food:'vegetarian',sight:'culture',pace:'invalid'}),undefined);
 const checked=applyDietaryConstraint({...editable,conversation:[]},{food:'vegetarian',sight:'culture'});
 assert.equal(checked.days[0].items[0].estimate,null);
});
test('vegetarian option never suggests a steakhouse with unknown dietary evidence; unfilled meal time is reviewable',()=>{
 const city={lat:35.6762,lng:139.6503,country:'JP'},draft={...validateEditableItinerary({...plan,days:[{items:[]}]}),id:'qa'};
 const candidates=tripCandidates(city,[],[],[{id:'steak',name:'Steak House',kind:'restaurant',latitude:35.6762,longitude:139.6503,source:'Fixture',cuisine:'steak'} as any]);
 const filled=fillTripDraft(draft,city,candidates,'relaxed',false,0,'2027-03-20',true,{food:'vegetarian',sight:''});
 assert.doesNotMatch(JSON.stringify(filled),/Steak House/);
 assert.ok(filled[0].slots.some(s=>s.mealPlaceholder&&s.activity.title.includes('vegetarian')));
});
test('a fully specified plan is a dedicated draft request; prose is never a successful itinerary',async()=>{
 const r=await runTravelAgent({question:'Draft a 2-day trip to Melbourne, Australia starting 2027-03-20 for 1 adult with total budget AUD 300, Balanced, museums and parks.'},{complete:async(messages,tools,_signal,intent)=>{
  assert.equal(intent,'itinerary-draft');assert.deepEqual(tools,[]);assert.match(messages[0].content||'',/exactly one JSON object/);
  return {content:'Day 1: Melbourne Museum, free admission. Day 2: parks.'};
 }});
 assert.equal(r.itinerary,undefined);assert.equal(r.itineraryIncomplete,true);assert.doesNotMatch(r.answer,/free admission/);
});

test('Pip preserves a longer transport note through the provider response and confirmed device save',async()=>{
 // The live audit response had already been limited to 100 characters. Replay
 // a synthetic extension of its captured prefix; the missing original text is
 // unknown, so this is not a reconstruction or a fresh model request.
 const note='Use Kyoto City Bus or Subway for local travel; purchase a 2-day tourist pass; consider a taxi for sh'+' [synthetic regression continuation: check the official transport options before travel.]';
 const result=await runTravelAgent({question:q.replace("Tokyo","Kyoto")},{complete:async()=>({content:JSON.stringify({...plan,destination:"Kyoto, Japan",transport:note})})});
 assert.equal(result.itinerary?.transport,note);
 const rows=new Map<string,string>();const storage={getItem:(k:string)=>rows.get(k)??null,setItem:(k:string,v:string)=>rows.set(k,v)};
 const saved=saveItinerary(storage,validateEditableItinerary(result.itinerary),{reviewedDraft:true});
 assert.equal(saved.transport,note);
 assert.equal(readItineraries(storage)[0].transport,note);
});
