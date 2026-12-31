import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetCategories,budgetPlanningForecast,buildBudgetAllocation,pipBudgetEnvelope} from '../src/utils/budgetAllocation.ts';
import {buildStarterItinerary,validateEditableItinerary,validateItinerary} from '../src/utils/pipItinerary.ts';
import {pipPlanningChoices} from '../src/utils/pipPlanningContext.ts';
import {toPortableTrip} from '../src/utils/portableTrip.ts';
import {runTravelAgent} from '../server/travel-agent.mjs';
import type {StayDraft} from '../src/utils/stayDraft.ts';
import type {Expense} from '../src/utils/tripPlan.ts';

const base=buildStarterItinerary({destination:'Sydney, Australia',startDate:'2031-01-01',days:3,currency:'AUD',budget:500,travelerCount:3,budgetAllocation:{mode:'money-saver'}});
const plan={...base,id:'trip',createdAt:'2030-12-30T00:00:00Z',days:base.days.map((day,i)=>({...day,items:i===0?[{id:'museum',title:'Museum',time:'10:00',category:'Culture',estimate:25},{id:'meal',title:'Lunch',time:'12:30',category:'Food',estimate:null},{id:'park',title:'Park',time:'16:00',category:'Outdoor',estimate:0}]:i===2?[{id:'ticket',title:'Ticketed tour',time:'10:00',category:'Attractions',estimate:15}]:[]}))};
const stay:StayDraft={id:'hotel',name:'Stay',checkIn:'2031-01-01',checkOut:'2031-01-03',point:null,estimate:{kind:'estimate',amountMinor:18001,currency:'AUD'},paymentIds:['hotel-pay']};
const paid:Expense={id:'hotel-pay',name:'Stay payment',day:'2030-12-30',amount:18001,currency:'AUD',category:'Accommodation',itineraryId:'trip'};
const sum=(rows:readonly number[])=>rows.reduce((a,b)=>a+b,0);

test('AUD group envelope enters model prompt before generation; reserve and modes are deterministic',async()=>{
 const q='Plan a 3-day trip to Sydney, Australia with budget AUD 500; emergency reserve AUD 50; 2 adults and 1 child; exclude accommodation; flights included; must visit Museum; Money Saver.';
 const choices=pipPlanningChoices(q);
 assert.equal(choices.budget?.amount,500);
 assert.deepEqual(choices.scope,{accommodation:'excluded',airfare:'included',reserve:{currency:'AUD',minor:5000},adults:2,children:1,mustDo:['Museum']});
 const env=pipBudgetEnvelope(choices.budget!,3,3,'money-saver',choices.scope);
 assert.equal(sum(Object.values(env.categoryTargetsMinor)),50000);
 assert.equal(env.categoryTargetsMinor.Accommodation,0);assert.equal(env.categoryTargetsMinor['Emergency Reserve'],5000);
 assert.equal(sum(Object.values(env.mealTargetsMinor)),env.categoryTargetsMinor['Food & Drinks']);
 assert.equal(sum(env.dayTargetsMinor),50000);
 const calls:string[]=[];
 const result=await runTravelAgent({question:q},{complete:async messages=>{calls.push(String(messages[0].content));return {content:JSON.stringify({destination:'Sydney, Australia',budget:999,currency:'JPY',days:Array.from({length:3},()=>({items:[{title:'Museum',time:'10:00',category:'Sightseeing',estimate:0}]}))})};}});
 assert.equal(calls.length,1);assert.match(calls[0],/Pre-generation group budget envelope/);assert.match(calls[0],/"Emergency Reserve":5000/);
 assert.equal(result.itinerary?.budget,500);assert.equal(result.itinerary?.days[0].items[0].estimate,null);
 assert.deepEqual(result.itinerary?.budgetScope,choices.scope);
 assert.deepEqual(toPortableTrip({...validateEditableItinerary(result.itinerary),id:'saved',createdAt:'2030-01-01T00:00:00Z'}).budgetScope,choices.scope);
});
test('explicit reserve exceeding entire budget blocks model request; unknown low-cost options are not claimed free',async()=>{
 const q='Plan a 3-day trip to Sydney, Australia with budget AUD 10; reserve AUD 15.';
 const r=await runTravelAgent({question:q},{complete:async()=>assert.fail('No model needed for this impossible reserve')});
 assert.match(r.answer,/reserve exceeds/i);assert.equal(r.itinerary,undefined);
 const normal=pipBudgetEnvelope({amount:500,currency:'AUD'},3,1,'balanced');
 const comfort=pipBudgetEnvelope({amount:500,currency:'AUD'},3,1,'comfort');
 assert.ok(comfort.categoryTargetsMinor.Accommodation>normal.categoryTargetsMinor.Accommodation);
 assert.ok(comfort.categoryTargetsMinor.Transportation>normal.categoryTargetsMinor.Transportation);
});
test('whole trip known estimates reconcile with nightly, category and cumulative amounts; linked payment never duplicated',()=>{
 const result=buildBudgetAllocation(plan,[paid,paid],[stay],undefined,'2030-12-31','trip');
 assert.equal(result.spent,18001); assert.equal(result.balance,31999); assert.equal(result.pendingAccommodation,0);
 assert.equal(result.known,22001); assert.equal(result.knownBalance,27999);
 assert.equal(result.categories.find(c=>c.category==='Accommodation')?.known,18001);
 assert.ok(result.categories.find(c=>c.category==='Accommodation')!.target>=18001);
 assert.equal(sum(result.categories.map(c=>c.target)),50000);
 assert.equal(sum(result.days.map(d=>d.allocation)),50000);
 assert.equal(sum(result.days.map(d=>d.fullKnown))+result.unassignedStayKnown,22001);
 assert.deepEqual(result.days.map(d=>d.knownByCategory[0]),[9001,9000,0]);
 assert.equal(result.days.at(-1)?.cumulativeKnown,22001);
 assert.equal(result.days[0].fullUnknown,2,'unknown price and bare zero are not free');
 assert.equal(budgetPlanningForecast(plan,[stay]).knownInBudgetCurrency,22001);
 const low=buildBudgetAllocation({...plan,budget:50},[paid],[stay],undefined,'2030-12-31','trip');
 assert.equal(low.fixedShortfall,13001);assert.ok(low.knownBalance<0);assert.equal(sum(low.days.map(d=>d.allocation)),5000);
});
test('scope, currencies and dates are separated; What If forecast recomputes without modifying the original or actual ledger',()=>{
 const original=JSON.stringify(plan),expenses=JSON.stringify([paid]);
 const scope={accommodation:'excluded' as const,airfare:'excluded' as const,reserve:{currency:'AUD',minor:2000}};
 const scoped=buildBudgetAllocation({...plan,budgetScope:scope},[paid],[stay],undefined,'2030-12-31','trip');
 assert.equal(scoped.scopeSpent,0);assert.equal(scoped.spent,18001);assert.equal(scoped.scopeBalance,50000);
 assert.equal(scoped.known,4000);assert.equal(scoped.categories[0].target,0);assert.equal(scoped.reserve,2000);
 assert.equal(budgetPlanningForecast({...plan,budgetScope:scope},[stay]).knownInBudgetCurrency,4000);
 const alternative={...plan,days:plan.days.map((day,i)=>i===0?{...day,items:day.items.filter(stop=>stop.id!=='museum')}:day)};
 const before=buildBudgetAllocation(plan,[paid],[stay],undefined,'2030-12-31','trip');
 const after=buildBudgetAllocation(alternative,[paid],[stay],undefined,'2030-12-31','trip');
 assert.equal(before.known-after.known,2500);assert.equal(before.spent,after.spent);
 assert.equal(JSON.stringify(plan),original);assert.equal(JSON.stringify([paid]),expenses);
 const foreign={...stay,estimate:{kind:'estimate' as const,amountMinor:10000,currency:'JPY'}};
 assert.equal(buildBudgetAllocation(plan,[paid],[foreign],undefined,'2030-12-31','trip').known,4000);
 const jpy=pipBudgetEnvelope({amount:200000,currency:'JPY'},5,5,'comfort');
 assert.equal(sum(Object.values(jpy.categoryTargetsMinor)),200000);assert.equal(sum(jpy.dayTargetsMinor),200000);
});
test('remaining spending guidance waits for uncertain lodging rather than subtracting zero or double counting a receipt',()=>{
 const today='2030-12-31';
 const calc=(stays:readonly StayDraft[]|null,expenses:readonly Expense[]=[],overrides:Partial<typeof plan>={})=>buildBudgetAllocation({...plan,...overrides},expenses,stays,undefined,today,'trip');
 const unpaid={...stay,paymentIds:[]};
 const complete=calc([unpaid]);
 assert.equal(complete.pendingAccommodation,18001);
 assert.equal(complete.remainingDailyTargetReason,null);
 assert.equal(complete.remainingDailyTarget,Math.floor((50000-complete.reserve-18001)/3));
 const withoutRead=calc(null,[paid]);
 assert.equal(withoutRead.pendingAccommodation,null,'a failed read is not an empty stay collection');
 assert.equal(withoutRead.remainingDailyTarget,null);
 assert.equal(withoutRead.remainingDailyTargetReason,'lodging-unavailable');
 const unknown={...stay,id:'missing-estimate',name:'Second stay',checkIn:'2031-01-03',checkOut:'2031-01-04',estimate:null,paymentIds:[]};
 for(const other of [unknown,{...unknown,estimate:{kind:'estimate' as const,amountMinor:10000,currency:'JPY'}},{...unpaid,id:'missing-link',paymentIds:['unreadable-payment']}]) {
  const uncertain=calc([unpaid,other]);
  assert.equal(uncertain.pendingAccommodation,null);
  assert.equal(uncertain.remainingDailyTarget,null,'one unknown lodging amount must not imply daily spending guidance has deducted the rest');
  assert.equal(uncertain.remainingDailyTargetReason,'lodging-uncertain');
 }
 const unlinked=calc([unpaid],[paid]);
 assert.equal(unlinked.spent,paid.amount);
 assert.equal(unlinked.pendingAccommodation,18001);
 assert.equal(unlinked.remainingDailyTarget,null,'the unlinked payment may already cover the lodging estimate');
 assert.equal(unlinked.remainingDailyTargetReason,'unlinked-payment');
 const linked=calc([stay],[paid]);
 assert.equal(linked.spent,unlinked.spent,'linking changes references, not actual spending');
 assert.equal(linked.pendingAccommodation,0);
 assert.equal(linked.remainingDailyTargetReason,null);
 assert.equal(linked.remainingDailyTarget,Math.floor((50000-paid.amount-linked.reserve)/3));
 const legacyPlan={days:plan.days.map((day,i)=>i===0?{...day,items:[...day.items,{id:'hotel-old',title:'Hotel',time:'20:00',category:'Accommodation',estimate:25}]}:day)};
 const legacy=calc([],[],legacyPlan);
 assert.equal(legacy.pendingAccommodation,null);
 assert.equal(legacy.remainingDailyTarget,null);
 assert.equal(legacy.remainingDailyTargetReason,'legacy-lodging');
 const excluded=calc(null,[paid],{budgetScope:{accommodation:'excluded'}});
 assert.equal(excluded.pendingAccommodation,0);
 assert.notEqual(excluded.remainingDailyTarget,null);
 assert.equal(excluded.scopeSpent,0);
 assert.equal(excluded.spent,paid.amount,'the actual ledger keeps receipts outside the budget scope');
});
test('in-scope mixed currency pauses remaining daily guidance while preserving the actual ledger',()=>{
 const foreign:Expense={id:'foreign',name:'Lunch purchase',day:'2030-12-31',amount:3600,currency:'JPY',category:'Food',itineraryId:'trip'};
 const result=buildBudgetAllocation(plan,[paid,foreign],[stay],undefined,'2030-12-31','trip');
 assert.equal(result.foreignCount,1);assert.equal(result.spent,paid.amount);assert.equal(result.remainingDailyTarget,null);assert.equal(result.remainingDailyTargetReason,'mixed-payments');
 const excluded=buildBudgetAllocation({...plan,budgetScope:{accommodation:'excluded'}},[{...foreign,category:'Accommodation'}],[],undefined,'2030-12-31','trip');assert.notEqual(excluded.remainingDailyTarget,null);assert.equal(excluded.foreignCount,1);
 assert.equal(foreign.currency,'JPY');assert.equal(foreign.amount,3600);
});
test('legacy and model-origin zero cannot become verified free admission; only matching sourced saved place evidence survives',()=>{
 const evidence={kind:'listed-free-admission',source:'Fixture listing',placeId:'park',recordedAt:'2030-01-01T00:00:00Z'};
 const raw={...base,days:[{items:[{title:'Park',time:'10:00',category:'Sightseeing',estimate:null,place:{id:'park',name:'Park',latitude:-33.87,longitude:151.2},priceEvidence:evidence}]}]};
 assert.equal(validateItinerary(raw,{allowConfirmedPlaces:true}).days[0].items[0].priceEvidence,undefined);
 assert.equal(validateEditableItinerary(raw).days[0].items[0].priceEvidence?.source,'Fixture listing');
 assert.equal(validateEditableItinerary({...raw,days:[{items:[{...raw.days[0].items[0],place:{...raw.days[0].items[0].place,id:'different'}}]}]}).days[0].items[0].priceEvidence,undefined);
});

test('must-do matching protects the stop and leaves manual edits available; provider scope and price metadata cannot establish facts',async()=>{
 const {stopChangeProtection}=await import('../src/utils/whatIfStops.ts');
 const {applyExplicitPipChoices}=await import('../src/utils/pipPlanningContext.ts');
 const scoped={...plan,budgetScope:{mustDo:['Museum']}};
 const item=plan.days[0].items[0];
 assert.match(stopChangeProtection(item,{stage:'planning',visits:[],reviewedDates:[]},{dayId:plan.days[0].id,movableIds:[item.id],lockedIds:[],localToday:'2030-12-30',localMinute:0},scoped,'2031-01-01')??'',/must-do/);
 const input={...plan,budgetScope:{accommodation:'excluded' as const},days:plan.days.map(d=>({...d,items:d.items.map(i=>({...i,priceEvidence:{kind:'user-estimate' as const,source:'model'}}))})),conversation:[]};
 const clean=applyExplicitPipChoices(input,{});
 assert.equal(clean.budgetScope,undefined);assert.ok(clean.days.flatMap(d=>d.items).every(i=>i.estimate===null&&!('priceEvidence' in i)));
 const foreign=await runTravelAgent({question:'Plan a 3-day trip to Sydney, Australia with budget AUD 500; reserve JPY 1000.'},{complete:async()=>assert.fail('No model call for unconfirmed reserve currency')});
 assert.match(foreign.answer,/reserve is in another currency/);
});

test('existing backups and sync payloads round trip optional budget scope without changing schema or legacy records',async()=>{
 const {readCloudTrips,setCloudTrip,saveTripToDevice}=await import('../src/utils/tripSync.mjs');
 const {readDeviceBackup,encodeDeviceBackup,parseDeviceBackup,restoreDeviceBackup}=await import('../src/utils/deviceBackup.mjs');
 const {itineraryKey,readItineraries}=await import('../src/utils/pipItinerary.mjs');
 const storage=()=>{const map=new Map<string,string>();return {get length(){return map.size;},key:(i:number)=>[...map.keys()][i]??null,getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);}};};
 const a=storage(), b=storage(), c=storage();
 const scope={accommodation:'included' as const,reserve:{currency:'AUD',minor:1000}};
 a.setItem(itineraryKey,JSON.stringify([{...plan,budgetScope:scope},{...plan,id:'legacy'}]));
 const stored=readItineraries(a);
 const cloud=setCloudTrip(readCloudTrips(undefined),stored[0]);
 saveTripToDevice(b,readCloudTrips({schema:1,revision:1,trips:cloud}).trips[0]);
 assert.deepEqual(readItineraries(b)[0].budgetScope,scope);
 restoreDeviceBackup(c,parseDeviceBackup(encodeDeviceBackup(readDeviceBackup(a))));
 assert.deepEqual(readItineraries(c)[0].budgetScope,scope);assert.equal(readItineraries(c)[1].budgetScope,undefined);
});
