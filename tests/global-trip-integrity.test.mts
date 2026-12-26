import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildStarterItinerary,validateEditableItinerary,saveItinerary,updateItinerary,itineraryKey,readItineraries} from '../src/utils/pipItinerary.mjs';
import {confirmedChatCity,tripDestinationCity,savedTripCityKey} from '../src/utils/itineraryDestination.ts';
import {journeyCity} from '../src/utils/journeyContext.ts';
import {favoriteTripCity} from '../src/utils/itineraryFavorites.ts';
import {discoveryTripDays} from '../src/utils/discoveryTrip.ts';
import {setCloudTrip,readCloudTrips,saveTripToDevice} from '../src/utils/tripSync.mjs';
import {toPortableTrip} from '../src/utils/portableTrip.ts';
import {draftBudgetPolicy,fillTripDraft,fillSnapshot,applyTripFill,tripCandidates} from '../src/utils/pipFillTrip.ts';
import {carryPipDraftDates} from '../src/utils/pipDraftEdits.ts';
const memory=()=>{const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>m.set(k,v)}};
const city={name:'Ballina, Connacht, Ireland',country:'IE',region:'Connacht',lat:54.114,lng:-9.151,zone:'Europe/Dublin',providerId:'geonames:2966778'};
const otherCity={...city,lat:53.114,providerId:'geonames:123'};
const origin={name:'Melbourne, Australia',country:'AU',zone:'Australia/Melbourne',lat:-37.8136,lng:144.9631,providerId:'geonames:2158177'};
const preferences={food:'local' as const,sight:'culture' as const,pace:'relaxed' as const};
const starter=()=>buildStarterItinerary({destination:city.name,destinationCity:city,departureCity:'Melbourne, Australia',departureLocation:origin,currency:'AUD',budget:350,days:2,startDate:'2031-05-10',travelerCount:2,budgetAllocation:{mode:'money-saver'}});
test('restored confirmed city overrides stale same-name cache in My Plan, Favorites, Explore and journey context',()=>{
 const a=memory(),b=memory(),plan=saveItinerary(a,validateEditableItinerary({...starter(),planningPreferences:preferences,accommodation:'Hotel note',transport:'Train'}));
 b.setItem(savedTripCityKey(plan.id),JSON.stringify({destination:city.name,city:otherCity}));
 const synced=readCloudTrips({schema:1,revision:1,trips:setCloudTrip(readCloudTrips(undefined),plan)}).trips[0];
 saveTripToDevice(b,synced);
 const restored=readItineraries(b)[0];
 assert.deepEqual(restored.destinationCity,city);assert.deepEqual(restored.departureLocation,origin);
 assert.deepEqual(restored.planningPreferences,preferences);
 for(const read of [tripDestinationCity,journeyCity,favoriteTripCity])assert.deepEqual(read(restored,b),city);
 const favorite={id:'local',kind:'attraction' as const,name:'Local museum',address:city.name,latitude:city.lat,longitude:city.lng,url:null,admission:'free' as const,start:null,end:null};
 assert.equal(discoveryTripDays([restored],favorite,city,undefined,b).length,2);
 const changed=updateItinerary(b,plan.id,{transport:'Bus'});
 assert.equal(changed.transport,'Bus');
 for(const key of ['destinationCity','departureLocation','planningPreferences','budgetAllocation','currency','budget','travelerCount','accommodation','days'] as const)assert.deepEqual(changed[key],restored[key]);
 assert.deepEqual(toPortableTrip(changed).destinationCity,city);
 assert.equal(a.getItem(itineraryKey),JSON.stringify([plan]));
});
test('optional, free-only and explicit zero budgets are distinct and a real allocation constrains sightseeing',()=>{
 const plan={...starter(),id:'budget'};
 const later={...plan,budget:0,budgetIntent:'later' as const};
 const zero={...plan,budget:0,budgetIntent:'zero' as const};
 assert.equal(draftBudgetPolicy(later).freeSightsOnly,false);
 assert.equal(draftBudgetPolicy(zero).freeSightsOnly,true);
 assert.equal(draftBudgetPolicy({...later,budgetIntent:'free'}).freeEventsOnly,true);
 const candidates=tripCandidates(city,[],[
  {id:'paid',name:'Paid museum',latitude:city.lat,longitude:city.lng,source:'Listing',rating:0,kind:'museum',admission:'paid'},
  {id:'free',name:'Free park',latitude:city.lat,longitude:city.lng,source:'Listing',rating:0,kind:'park',admission:'free'}
 ],[]);
 assert.equal(fillTripDraft(zero,city,candidates,'balanced',false).flatMap(d=>d.slots).some(s=>s.activity.place?.id==='paid'),false);
 assert.equal(fillTripDraft(later,city,candidates,'balanced',false).flatMap(d=>d.slots).some(s=>s.activity.place?.id==='paid'),true);
 assert.throws(()=>applyTripFill({...plan,travelerCount:3},fillSnapshot(plan),[]),/trip changed/i);
});
test('date adjustment preserves title, city, budget scope, preferences and surviving stop identities',()=>{
 const before=validateEditableItinerary({...starter(),name:'My named journey',budgetScope:{accommodation:'excluded'},planningPreferences:preferences,accommodation:'Hotel note',days:[{items:[{title:'Town walk',time:'10:00',estimate:null}]},{items:[{title:'Museum',time:'10:00',estimate:null}]}]});
 const after=validateEditableItinerary({...before,startDate:'2031-05-11',days:[{items:[]},{items:[]}]});
 const result=carryPipDraftDates(before,after);
 assert.equal(result.omitted,1);
 assert.equal(result.plan.name,before.name);
 assert.deepEqual(result.plan.days[0],{...before.days[1],day:1});
 for(const key of ['destinationCity','departureLocation','planningPreferences','budgetAllocation','budgetScope','currency','budget','travelerCount','accommodation'] as const)assert.deepEqual(result.plan[key],before[key]);
});
test('legacy device backup promotes only a strict valid cached city and never overwrites a confirmed identity',async()=>{
 const {readDeviceBackup,parseDeviceBackup,encodeDeviceBackup}=await import('../src/utils/deviceBackup.ts');
 const rows=new Map<string,string>();
 const store={get length(){return rows.size;},key:(i:number)=>[...rows.keys()][i]??null,getItem:(k:string)=>rows.get(k)??null,setItem:(k:string,v:string)=>rows.set(k,v)};
 const plan={...starter(),id:'legacy',createdAt:'2031-01-01T00:00:00Z'};
 store.setItem(itineraryKey,JSON.stringify([{...plan,destinationCity:undefined}]));
 store.setItem(savedTripCityKey(plan.id),JSON.stringify({destination:city.name,city}));
 const imported=parseDeviceBackup(encodeDeviceBackup(readDeviceBackup(store)));
 assert.deepEqual(JSON.parse(imported.entries[itineraryKey])[0].destinationCity,city);
 assert.equal(JSON.parse(store.getItem(itineraryKey)!)[0].destinationCity,undefined);
 store.setItem(itineraryKey,JSON.stringify([plan]));
 store.setItem(savedTripCityKey(plan.id),JSON.stringify({destination:city.name,city:otherCity}));
 assert.deepEqual(JSON.parse(readDeviceBackup(store).entries[itineraryKey])[0].destinationCity,city);
});

test('promoting a legacy confirmed city preserves the same exact review fingerprint across a no-op write',()=>{
 const store=memory(),plan=saveItinerary(store,validateEditableItinerary({...starter(),destinationCity:undefined}));
 store.setItem(savedTripCityKey(plan.id),JSON.stringify({destination:plan.destination,city}));
 const before=readItineraries(store)[0];
 assert.deepEqual(before.destinationCity,city);
 updateItinerary(store,plan.id,{days:before.days});
 assert.equal(JSON.stringify(readItineraries(store)[0]),JSON.stringify(before));
 assert.deepEqual(JSON.parse(store.getItem(itineraryKey)!)[0].destinationCity,city);
});

test('confirmed non-catalog chat city retains exact provider identity through saved and portable trip',()=>{
 const selected=confirmedChatCity({label:city.name,lat:city.lat,lng:city.lng,identity:{id:city.providerId,country:city.country,region:city.region,zone:city.zone}});
 assert.deepEqual(selected,city);
 assert.equal(confirmedChatCity({label:city.name,lat:0,lng:0,city}),null);
 assert.equal(confirmedChatCity({label:'Current location',lat:city.lat,lng:city.lng}),null);
 assert.equal(confirmedChatCity({label:'Ballina, Australia',lat:city.lat,lng:city.lng,city}),null);
 const store=memory(),saved=saveItinerary(store,{...starter(),destinationCity:selected!});
 assert.deepEqual(toPortableTrip(readItineraries(store)[0]).destinationCity,city);
 assert.equal(saved.destinationCity?.providerId,city.providerId);
});
test('remaining same-currency known costs constrain additional sightseeing without inventing unknown prices',()=>{
 const plan={...starter(),id:'costed',budget:350,budgetAllocation:{mode:'custom' as const,weights:{'Accommodation':30,'Food & Drinks':25,'Transportation':10,'Attractions':10,'Events & Activities':10,'Shopping':5,'Emergency Reserve':5,'Other':5}},days:starter().days};
 const existing={...plan,days:plan.days.map((day,i)=>i?day:{...day,items:[{id:'known',title:'Confirmed museum',category:'Sightseeing',time:'10:00',estimate:35}]})};
 assert.equal(draftBudgetPolicy(plan).freeSightsOnly,false);
 assert.equal(draftBudgetPolicy(existing).freeSightsOnly,true);
 const candidates=tripCandidates(city,[],[{id:'paid',name:'Paid gallery',latitude:city.lat,longitude:city.lng,source:'Listing',rating:0,kind:'gallery',admission:'paid'},{id:'free',name:'Free park',latitude:city.lat,longitude:city.lng,source:'Listing',rating:0,kind:'park',admission:'free'}],[]);
 const picks=fillTripDraft(existing,city,candidates,'balanced',false).flatMap(d=>d.slots);
 assert.ok(picks.some(s=>s.activity.place?.id==='free'));
 assert.ok(picks.every(s=>s.activity.place?.id!=='paid'&&s.activity.estimate===null));
});
