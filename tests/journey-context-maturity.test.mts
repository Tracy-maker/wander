import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readJourneyContext} from '../src/utils/journeyContext.ts';
import {exactDestinationCity,savedTripCityKey} from '../src/utils/itineraryDestination.ts';
import {buildStarterItinerary,saveItinerary,readItineraries} from '../src/utils/pipItinerary.ts';
import {tripDiscoveryLink,discoveryTripDays,addDiscoveryTripStop} from '../src/utils/discoveryTrip.ts';
import {placeItem} from '../src/utils/tripPlan.ts';
const store=()=>{const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>m.set(k,v),removeItem:(k:string)=>m.delete(k)}};
test('explicit trip date wins over a remembered day, and linked discovery preserves read-only saved trip context',()=>{
 const storage=store(),plan=saveItinerary(storage,buildStarterItinerary({destination:'Tokyo, Japan',startDate:'2031-03-15',days:3,currency:'AUD',budget:2000,travelerCount:2}));
 const city=exactDestinationCity('Tokyo, Japan')!;
 storage.setItem('wander.trip.explore-day.v1.'+plan.id,plan.days[0].id);
 const initial=readItineraries(storage);
 const ctx=readJourneyContext('/trip/pip/'+plan.id,'?date=2031-03-17',storage)!;
 assert.equal(ctx.date,'2031-03-17');assert.equal(ctx.plan.budget,2000);assert.equal(ctx.plan.currency,'AUD');assert.equal(ctx.travelers,2);
 const link=new URL(tripDiscoveryLink('/attractions',city,'2031-03-17',plan.id),'https://wanderwhiz.invalid');
 assert.equal(readJourneyContext(link.pathname,link.search,storage)?.date,'2031-03-17');
 link.searchParams.set('lat','-37.81');link.searchParams.set('lng','144.96');
 assert.equal(readJourneyContext(link.pathname,link.search,storage),null);
 assert.equal(readJourneyContext('/attractions','?destination=Melbourne',storage),null);
 assert.equal(readJourneyContext('/weather','?trip=deleted&date=2031-03-17',storage),null);
 assert.deepEqual(readItineraries(storage),initial);
});
test('discovery can add a place to the explicitly selected unlisted trip city but never an unrelated city',()=>{
 const storage=store(),city={name:'Reykjanesbær',country:'IS',zone:'Atlantic/Reykjavik',lat:64.0,lng:-22.55};
 const plan=saveItinerary(storage,buildStarterItinerary({destination:'Reykjanesbær, Iceland',startDate:'2031-03-15',days:2,currency:'ISK',budget:10000}));
 storage.setItem(savedTripCityKey(plan.id),JSON.stringify({destination:plan.destination,city}));
 const item=placeItem({id:'fixture-one',name:'Museum fixture',latitude:64.001,longitude:-22.551},'attraction')!;
 const rows=discoveryTripDays([plan],item,city,undefined,storage);
 assert.equal(rows.length,2);assert.equal(rows[1].date,'2031-03-16');
 assert.equal(discoveryTripDays([plan],item,{...city,lat:35.68,lng:139.77},undefined,storage).length,0);
 const updated=addDiscoveryTripStop(storage,rows[1],item,city);
 assert.equal(updated.days[0].items.length,0);assert.equal(updated.days[1].items.length,1);
 assert.equal(updated.destination,plan.destination);
});

test('Pip simulation offers an exact local day review without modifying a trip or calling a route',async()=>{
 const {pipSimulationReply,pipSimulationIntent}=await import('../src/utils/pipSimulation.ts');
 const storage=store(),plan=saveItinerary(storage,buildStarterItinerary({destination:'Tokyo, Japan',startDate:'2031-03-15',days:3,currency:'AUD',budget:2000,travelerCount:2}));
 const before=readItineraries(storage);
 // Tokyo has already reached 16 March.
 const now=new Date('2031-03-15T19:00:00Z');
 const reply=pipSimulationReply('What if it rains tomorrow?', '/trip/pip/'+plan.id,'?date=2031-03-15',storage,undefined,now)!;
 assert.match(reply.to,/view=what-if&date=2031-03-17&pipScenario=rain/);
 assert.match(reply.text,/hypothetical/);
 assert.equal(pipSimulationIntent('What if I book a new trip?'),null);
 assert.equal(pipSimulationIntent('What if I am tired?'),'sleep');
 assert.match(pipSimulationReply('What if it rains tomorrow?', '/trip/pip/'+plan.id,'',storage,undefined,new Date('2031-03-18T00:00Z'))!.text,/outside this trip/);
 assert.deepEqual(readItineraries(storage),before);
});

test('Pip offers useful local advice only when this trip has evidence of actual overspending',async()=>{
 const {pipJourneyOffer}=await import('../src/utils/pipJourneyOffer.ts');
 const {STORAGE}=await import('../src/utils/tripPlan.ts');
 const storage=store(),plan=saveItinerary(storage,buildStarterItinerary({destination:'Tokyo, Japan',startDate:'2031-03-15',days:3,currency:'AUD',budget:500}));
 const path='/trip/pip/'+plan.id,now=new Date('2031-03-15T19:00:00Z');
 assert.equal(pipJourneyOffer(path,'',storage,undefined,now),null);
 storage.setItem(STORAGE,JSON.stringify({currency:'AUD',expenses:[{id:'a',name:'Hotel',day:'2031-03-15',amount:52000,currency:'AUD',category:'Accommodation',itineraryId:plan.id},{id:'b',name:'Other trip',day:'2031-03-15',amount:100000,currency:'AUD',category:'Food',itineraryId:'other'}]}));
 assert.match(pipJourneyOffer(path,'',storage,undefined,now)!.text,/20.00 AUD over/);
 assert.equal(pipJourneyOffer('/trip/pip/other','',storage,undefined,now),null);
 assert.equal(pipJourneyOffer(path,'',storage,undefined,new Date('2031-03-20T00:00Z')),null);
});
