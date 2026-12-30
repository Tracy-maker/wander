import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pipPlanContinuation,boundedPipPlanHistory,pipPlanningChoices} from '../src/utils/pipPlanningContext.ts';
import type {PlanningTurn} from '../src/utils/pipPlanningContext.ts';
import {pipJourneyFacts} from '../src/utils/pipJourneyFacts.ts';
import {runTravelAgent} from '../server/travel-agent.mjs';
const q='Plan a 3-day trip to Sydney, Australia with AUD500, Beaches, Seafood, Museums, Local Events, Money Saver.';
const draft={destination:'Sydney, Australia',currency:'JPY',budget:999,days:Array.from({length:3},()=>({items:[{title:'Museum visit',time:'11:00',category:'Sightseeing',estimate:20}]}))};
test('explicit trip intent preserves original amount and selected style rather than model conversion',async()=>{
 assert.deepEqual(pipPlanningChoices(q),{days:3,budget:{amount:500,currency:'AUD'},mode:'money-saver'});
 assert.deepEqual(pipPlanningChoices('Plan a trip to Japan with AUD 2,000'),{budget:{amount:2000,currency:'AUD'}});
 const result=await runTravelAgent({question:q},{complete:async()=>({content:JSON.stringify(draft)})});
 assert.equal(result.itinerary?.currency,'AUD');assert.equal(result.itinerary?.budget,500);
 assert.equal(result.itinerary?.budgetAllocation?.mode,'money-saver');assert.equal(result.itinerary?.days[0].items[0].estimate,null);
});
test('middle-turn duration and budget survive bounded clarification history',async()=>{
 const prior:PlanningTurn[]=[{role:'user',content:'Please draft a trip plan with local activities'},{role:'assistant',content:'Which city?'},{role:'user',content:'Sydney'},{role:'assistant',content:'How many days?'},{role:'user',content:'3 days'},{role:'assistant',content:'What is your total budget?'},{role:'user',content:'AUD500'},{role:'assistant',content:'What interests?'}];
 const question='Beaches, Seafood, Museums, Local Events, Money Saver';
 const active=pipPlanContinuation(question,prior);assert.ok(active);
 const history=boundedPipPlanHistory(active);assert.ok(history.length<=6);assert.equal(history[0].content,prior[0].content);
 assert.deepEqual(pipPlanningChoices(question,history),{days:3,budget:{amount:500,currency:'AUD'},mode:'money-saver'});
 const result=await runTravelAgent({question,history},{complete:async()=>({content:JSON.stringify(draft)})});
 assert.equal(result.itinerary?.days.length,3);assert.equal(result.itinerary?.budget,500);
 const incomplete=await runTravelAgent({question,history},{complete:async()=>({content:JSON.stringify({...draft,days:draft.days.slice(0,1)})})});
 assert.equal(incomplete.itinerary,undefined);assert.equal(incomplete.itineraryIncomplete,true);
 assert.equal(pipPlanContinuation('How is the weather in Rome?',prior),null);
});
test('saved-trip facts use only matching original records and disclose mixed currencies',()=>{
 const plan={...draft,currency:'AUD',budget:500,id:'sydney',source:'manual',startDate:'2031-05-01'};
 const expense=(id:string,currency:string,amount:number,itineraryId:string)=>({id,name:id,currency,amount,itineraryId,day:'2025-05-01',category:'Food'});
 const values:Record<string,string>={'wander.pip.itineraries.v1':JSON.stringify([plan]),'wanderwhiz.trip.v1':JSON.stringify({currency:'AUD',expenses:[expense('one','AUD',10000,'sydney'),expense('two','JPY',1000,'sydney'),expense('other','AUD',999999,'other'),{...expense('future','AUD',999999,'sydney'),day:'2031-05-01'},{...expense('scheduled','AUD',0,'sydney'),status:'planned',plannedAmount:999999}]})};
 const storage={getItem:(key:string)=>values[key]??null};
 const ctx={tripId:'sydney',date:'2031-05-01'};
 const r=pipJourneyFacts("What's my remaining budget?",ctx,storage);
 assert.match(r?.text??'',/remaining AUD\s*400\.00/);assert.match(r?.text??'',/same-currency balance only/);assert.match(r?.text??'',/JPY\s*1,000/);
 assert.match(pipJourneyFacts('What are my trip dates?',ctx,storage)?.text??'',/2031-05-01 to 2031-05-03/);
 assert.match(pipJourneyFacts('What is my budget?',null,storage)?.text??'',/Open the saved trip/);
 assert.equal(pipJourneyFacts('What is the budget for a trip to Tokyo?',ctx,storage),null);
 values['wanderwhiz.trip.v1']='invalid json';assert.match(pipJourneyFacts("What's my remaining budget?",ctx,storage)?.text??'',/couldn’t read/);
});

test('explicit calendar dates and party size override conflicting model fields and survive draft save',async()=>{
 const q='Plan a 3-day trip to Osaka, Japan starting 2031-03-20, 4 travelers, AUD 2,000, Economy.';
 const choices=pipPlanningChoices(q);
 assert.deepEqual(choices,{days:3,budget:{amount:2000,currency:'AUD'},mode:'money-saver',startDate:'2031-03-20',travelerCount:4});
 const estimateDraft={...draft,destination:'Osaka, Japan',currency:'AUD',startDate:'2031-03-21',travelerCount:1,days:[{items:[{title:'Unverified cafe',time:'09:00',category:'Food',estimate:0}]},...draft.days.slice(1)]};
 const r=await runTravelAgent({question:q},{complete:async()=>({content:JSON.stringify(estimateDraft)})});
 assert.equal(r.itinerary?.startDate,'2031-03-20');assert.equal(r.itinerary?.travelerCount,4);
 assert.equal(r.itinerary?.days[0].items[0].estimate,null,'Model zero is not verified free');
 const {validateEditableItinerary,saveItinerary}=await import('../src/utils/pipItinerary.ts');
 const values=new Map<string,string>();
 const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);}};
 const saved=saveItinerary(storage,validateEditableItinerary({...r.itinerary,accommodation:'Local note',transport:'Metro'}));
 assert.equal(saved.travelerCount,4);assert.equal(saved.startDate,'2031-03-20');assert.equal(saved.accommodation,'Local note');assert.equal(saved.transport,'Metro');
 assert.equal(saved.source,undefined);
});

test('explicit date range and group total are supported without reinterpreting ambiguous inputs',async()=>{
 assert.deepEqual(pipPlanningChoices('Plan a trip from 2031-03-20 to 2031-03-22 with 2 adults and 2 children'),{days:3,startDate:'2031-03-20',travelerCount:4});
 assert.deepEqual(pipPlanningChoices('Plan 3 days in Osaka, festival from 20/03 to 22/03'),{days:3});
 assert.deepEqual(pipPlanningChoices('Plan a trip, 4 travelers including 2 adults and 2 children'),{travelerCount:4});
 for(const question of ['Plan a 2-day trip from 2031-03-20 to 2031-03-22 in Japan','Plan a trip starting 2031-02-30 in Japan','Plan a trip with 9 travelers']){
  const r=await runTravelAgent({question},{complete:async()=>assert.fail('Conflicting dates or unsupported party must not spend model quota')});
  assert.equal(r.itinerary,undefined);assert.match(r.answer,/confirm/i);
 }
});

test('local reviewed stop editing preserves other days, event/arrival constraints and original saved trips',async()=>{
 const {editPipDraftStop}=await import('../src/utils/pipDraftEdits.ts');
 const {validateEditableItinerary,saveItinerary}=await import('../src/utils/pipItinerary.ts');
 const plan=validateEditableItinerary({destination:'Tokyo, Japan',currency:'AUD',budget:500,startDate:'2031-03-20',days:[
  {items:[{title:'Breakfast',time:'09:00',category:'Food',estimate:null},{title:'Museum',time:'11:00–12:00',category:'Sightseeing',estimate:null},{title:'Dinner',time:'18:00',category:'Food',estimate:null}]},
  {items:[{title:'Park',time:'',category:'Sightseeing',estimate:null}]}]});
 const original=JSON.stringify(plan);
 const [first,second]=plan.days;
 const museum=first.items[1];
 const edited=editPipDraftStop(plan,{kind:'edit',dayId:first.id,stopId:museum.id,fields:{...museum,time:'10:00–10:45'}});
 assert.equal(edited.days[0].items[1].time,'10:00–10:45');assert.deepEqual(edited.days[1],second);assert.equal(JSON.stringify(plan),original);
 assert.throws(()=>editPipDraftStop(edited,{kind:'edit',dayId:first.id,stopId:museum.id,fields:{...museum,time:'09:00'}}),/overlap/);
 assert.throws(()=>editPipDraftStop(edited,{kind:'earlier',dayId:first.id,stopId:museum.id}),/Edit the local times/);
 const cleared=editPipDraftStop(edited,{kind:'remove',dayId:second.id,stopId:second.items[0].id});
 assert.deepEqual(cleared.days[1].items,[]);assert.deepEqual(cleared.days[0],edited.days[0]);
 const values=new Map<string,string>();const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);}};
 assert.throws(()=>saveItinerary(storage,cleared),/Invalid day/,'provider contract remains strict');
 const saved=saveItinerary(storage,cleared,{reviewedDraft:true,allowConfirmedPlaces:true});
 assert.equal(saved.days[1].items.length,0);
 assert.equal(saved.days[0].items[0].title,'Breakfast');assert.equal(saved.days[0].items[2].title,'Dinner');
});

test('changing draft dates keeps matching calendar-day stops and identifies omitted days for backup',async()=>{
 const {carryPipDraftDates}=await import('../src/utils/pipDraftEdits.ts');
 const {validateEditableItinerary,buildStarterItinerary}=await import('../src/utils/pipItinerary.ts');
 const original=validateEditableItinerary({destination:'Tokyo, Japan',currency:'AUD',budget:500,startDate:'2031-03-20',days:[
  {items:[{title:'Breakfast',time:'09:00',category:'Food',estimate:null}]},
  {items:[{title:'Dinner',time:'18:00',category:'Food',estimate:null}]}
 ]});
 const next=buildStarterItinerary({destination:'Tokyo, Japan',startDate:'2031-03-21',days:2,currency:'AUD',budget:500});
 const changed=carryPipDraftDates(original,next);
 assert.equal(changed.omitted,1);assert.equal(changed.plan.days[0].items[0].title,'Dinner');assert.equal(changed.plan.days[1].items.length,0);
 const arriving={...next,arrival:{date:'2031-03-21',planThatDay:false}};
 const noPlans=carryPipDraftDates(original,arriving);
 assert.equal(noPlans.omitted,2);assert.equal(noPlans.plan.days[0].items.length,0);
 assert.equal(original.days[0].items[0].title,'Breakfast');
});

test('daily, per-person and ambiguous budgets cannot replace the whole-group travel total',async()=>{
 const onlyDaily='Plan a trip to Japan with a daily budget of AUD 50';
 assert.deepEqual(pipPlanningChoices(onlyDaily),{needsBudgetClarification:true});
 assert.deepEqual(pipPlanningChoices('Plan a trip to Japan with AUD 500 per person'),{needsBudgetClarification:true});
 assert.deepEqual(pipPlanningChoices('Plan a trip to Japan with a total budget of AUD 800, daily budget AUD 50'),{budget:{amount:800,currency:'AUD'}});
 const prior:PlanningTurn[]=[{role:'user',content:'Plan a trip to Japan with AUD 800'},{role:'assistant',content:'What is your daily budget?'}];
 assert.deepEqual(pipPlanningChoices('AUD 50 per day',prior),{budget:{amount:800,currency:'AUD'}});
 assert.deepEqual(pipPlanningChoices('AUD 50',prior),{budget:{amount:800,currency:'AUD'}});
 const result=await runTravelAgent({question:onlyDaily},{complete:async()=>assert.fail('A daily budget is not a total; no model needed to clarify')});
 assert.equal(result.itinerary,undefined);assert.match(result.answer,/total budget/);
});

test('changing the draft currency clears only carried old-currency estimates, not the original draft',async()=>{
 const {carryPipDraftDates}=await import('../src/utils/pipDraftEdits.ts');
 const {validateEditableItinerary,buildStarterItinerary}=await import('../src/utils/pipItinerary.ts');
 const original=validateEditableItinerary({destination:'Tokyo, Japan',currency:'AUD',budget:500,startDate:'2031-03-20',days:[
  {items:[{title:'Breakfast',time:'09:00',category:'Food',estimate:20,optionalUnpaidEstimateCurrency:'AUD'}]}]});
 const next=buildStarterItinerary({destination:'Tokyo, Japan',startDate:'2031-03-20',days:1,currency:'JPY',budget:10000});
 const changed=carryPipDraftDates(original,next);
 assert.equal(changed.omitted,0);assert.equal(changed.clearedEstimates,1);assert.equal(changed.plan.days[0].items[0].estimate,null);
 assert.equal(changed.plan.days[0].items[0].optionalUnpaidEstimateCurrency,undefined);
 assert.equal(original.days[0].items[0].estimate,20);
});

test('unconfirmed model events are neutral replaceable time slots, not named activities or quoted prices',async()=>{
 const {applyExplicitPipChoices}=await import('../src/utils/pipPlanningContext.ts');
 const draft={destination:'Sydney',name:'Test',startDate:'2027-01-01',budget:500,currency:'AUD',accommodation:'',transport:'',conversation:[],days:[{day:1,items:[
  {title:'Invented festival',category:'Event',time:'15:00',estimate:55},
  {title:'Lunch',category:'Food',time:'12:00',estimate:12}
 ]}]};
 const actual=applyExplicitPipChoices(draft,{});
 assert.deepEqual(actual.days[0].items[0],{title:'Free time · check Agenda for events',category:'Event',time:'15:00',estimate:null});
 assert.deepEqual(actual.days[0].items[1],{...draft.days[0].items[1],estimate:null});
 assert.equal(draft.days[0].items[1].estimate,12,'Existing input is not mutated; only model-ingress result is cleaned');
});

test('model-ingress clears unsupported positive costs and guarantees while preserving times, places, meals and explicit budget',async()=>{
 const question='Plan a 2-day trip to Tokyo, Japan starting 2027-03-20 for 2 travelers with total budget AUD 800, Balanced, museums.';
 const input={destination:'Tokyo, Japan',budget:800,currency:'AUD',startDate:'2027-03-20',
  accommodation:'Fictional Hotel confirmed free',transport:'2-day subway pass guaranteed AUD10',
  days:[{items:[
   {title:'Invented Museum guaranteed free entry',time:'10:00',category:'Sightseeing',estimate:75,optionalUnpaidEstimateCurrency:'AUD'},
   {title:'Fictitious dated concert March 20',time:'16:00',category:'Sightseeing',estimate:99},
   {title:'Lunch',time:'12:00',category:'Food',estimate:20},
   {title:'Festival Hall visit on March 20',time:'14:00',category:'Sightseeing',estimate:null}
  ]},{items:[
   {title:'3月21日音乐会',time:'10:00',category:'Sightseeing',estimate:10},
   {title:'Park',time:'11:00',category:'Sightseeing',estimate:null}
  ]}]};
 const result=await runTravelAgent({question},{complete:async()=>({content:JSON.stringify(input)})});
 assert.equal(result.itinerary?.budget,800);assert.equal(result.itinerary?.currency,'AUD');
 assert.equal(result.itinerary?.travelerCount,2);assert.equal(result.itinerary?.startDate,'2027-03-20');
 assert.equal(result.itinerary?.budgetAllocation?.mode,'balanced');
 const days=result.itinerary!.days;
 assert.deepEqual(days[0].items.map(i=>i.time),input.days[0].items.map(i=>i.time));
 assert.equal(days[0].items[0].title,'Invented Museum · verify details');
 assert.equal(days[0].items[1].title,'Free time · check Agenda for events');
 assert.equal(days[0].items[2].title,'Lunch');assert.equal(days[0].items[3].title,'Festival Hall visit on March 20');
 assert.equal(days[1].items[0].title,'Free time · check Agenda for events');assert.equal(days[1].items[1].title,'Park');
 assert.ok(days.flatMap(d=>d.items).every(i=>i.estimate===null&&!i.optionalUnpaidEstimateCurrency));
 assert.match(result.itinerary!.transport,/Check official fares/);assert.doesNotMatch(result.itinerary!.transport,/guaranteed|AUD10/);
 assert.match(result.itinerary!.accommodation,/needs confirmation/);assert.doesNotMatch(result.itinerary!.accommodation,/confirmed free/);
 const {validateEditableItinerary,saveItinerary,readItineraries}=await import('../src/utils/pipItinerary.ts');
 const {editPipDraftStop}=await import('../src/utils/pipDraftEdits.ts');
 const editable=validateEditableItinerary(result.itinerary);
 const lunch=editable.days[0].items[2];
 const edited=editPipDraftStop(editable,{kind:'edit',dayId:editable.days[0].id,stopId:lunch.id,fields:{...lunch,time:'12:00',estimate:22}});
 const values=new Map<string,string>();const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);}};
 const saved=saveItinerary(storage,edited,{reviewedDraft:true});
 assert.equal(saved.days[0].items[2].estimate,22,'User-reviewed price remains');
 assert.equal(readItineraries(storage)[0].days[0].items[2].estimate,22);
 assert.equal(readItineraries(storage)[0].days[0].items[0].estimate,null);
});

test('natural one-day city requests are structured plans, not unverified chat prose',async()=>{
 const {isPipTripCreationRequest}=await import('../src/utils/pipItinerary.ts');
 const {pipTravelRequest}=await import('../src/utils/pipTravelRequest.ts');
 const question='Plan one day in Tokyo on 24 March 2027 for one traveller, budget AUD 300, departing Melbourne. Use named places and mark unknown prices and opening times.';
 assert.equal(isPipTripCreationRequest(question),true);
 assert.equal(isPipTripCreationRequest('Can you tell me what to do in Tokyo for one day?'),false);
 assert.deepEqual(pipPlanningChoices(question),{days:1,budget:{amount:300,currency:'AUD'},startDate:'2027-03-24',travelerCount:1});
 const travel=pipTravelRequest(question,null);
 assert.match(travel.destination??'',/^Tokyo(?:, Japan)?$/);
 assert.match(travel.departureCity??'',/^Melbourne(?:, Australia)?$/);
 const prose=await runTravelAgent({question},{complete:async(_m,_t,_s,intent)=>{assert.equal(intent,'itinerary-draft');return {content:'Flight AUD 250, Meiji Shrine open 05:00–18:00.'};}});
 assert.equal(prose.itinerary,undefined);assert.equal(prose.itineraryIncomplete,true);
 assert.doesNotMatch(prose.answer,/250|05:00/);
 const valid=await runTravelAgent({question},{complete:async()=>({content:JSON.stringify({destination:travel.destination,currency:'JPY',budget:1000,days:[{items:[{title:'Museum visit',time:'10:00',category:'Sightseeing',estimate:2}]}]})})});
 assert.equal(valid.itinerary?.startDate,'2027-03-24');assert.equal(valid.itinerary?.currency,'AUD');assert.equal(valid.itinerary?.budget,300);assert.equal(valid.itinerary?.days[0].items[0].estimate,null);
 const missing=await runTravelAgent({question:'Plan two days in Paris'},{complete:async()=>assert.fail('Missing budget must not generate unverified prose')});
 assert.match(missing.answer,/budget/i);
});
