import test from 'node:test';
import assert from 'node:assert/strict';
import {itineraryKey,readItineraries,scheduledEvent,updateItinerary,validateItinerary} from '../src/utils/pipItinerary.mjs';
import {addTripStop,moveTripStops,removeTripDay} from '../src/utils/itineraryEditor.mjs';
import {eventDatesLabel,eventItem} from '../src/utils/tripPlan.mjs';
import {favoriteTripDay,withLegacyEventDates} from '../src/utils/itineraryFavorites.ts';

const city={name:'Tokyo',country:'JP'};
const favorite=eventItem({id:'flower-fair',title:'Flower fair',start:'2026-12-17',end:'2026-12-19',
 listedDates:['2026-12-19','2026-12-17']},city);
const eventListing=scheduledEvent(favorite);
const event={id:'event-stop',title:'Flower fair',category:'Event',time:'',estimate:null,eventListing};
const existing={id:'other-stop',title:'Park',category:'Activity',time:'',estimate:null};
const primary={id:'tokyo',name:'Tokyo days',destination:'Tokyo, Japan',createdAt:'2026-12-15T00:00:00Z',startDate:'2026-12-17',budget:0,currency:'JPY',
 days:[{id:'d1',items:[event]},{id:'d2',items:[]},{id:'d3',items:[existing]}]};
const sibling={id:'melbourne',name:'Melbourne days',destination:'Melbourne',createdAt:'2026-12-15T00:00:00Z',startDate:'2026-12-17',budget:0,currency:'AUD',
 days:[{id:'s1',items:[{...existing,id:'museum'}]}]};
function fixture(first=primary){
 const data=new Map([[itineraryKey,JSON.stringify([first,sibling])]]);
 return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
}

test('moving a published event skips unlisted dates, preserves destination stops and leaves the other trip alone',()=>{
 const storage=fixture(),original=storage.getItem(itineraryKey);
 assert.throws(()=>updateItinerary(storage,'tokyo',current=>({days:moveTripStops(current.days,'d1','d2','event-stop')})),
  /not listed for 2026-12-18.*17 Dec 2026, 19 Dec 2026/u);
 assert.equal(storage.getItem(itineraryKey),original);
 const next=updateItinerary(storage,'tokyo',current=>({days:moveTripStops(current.days,'d1','d3','event-stop')}));
 assert.deepEqual(next.days[0].items,[]);
 assert.deepEqual(next.days[2].items,[existing,event]);
 assert.deepEqual(readItineraries(storage)[0].days,next.days);
 assert.equal(readItineraries(storage)[0].days[2].items[1].place,undefined);
 assert.deepEqual(JSON.parse(storage.getItem(itineraryKey))[1],sibling);
});

test('start date, whole-day moves, removing an earlier day and duplicate occurrences validate before storage writes',()=>{
 const storage=fixture(),initial=storage.getItem(itineraryKey);
 assert.throws(()=>updateItinerary(storage,'tokyo',{startDate:'2026-12-18'}),/not listed/);
 assert.throws(()=>updateItinerary(storage,'tokyo',current=>({days:moveTripStops(current.days,'d1','d2')})),/not listed/);
 assert.equal(storage.getItem(itineraryKey),initial);
 const changed=updateItinerary(storage,'tokyo',{startDate:'2026-12-19'});
 assert.deepEqual(changed.days[0].items,[event]);
 assert.equal(changed.startDate,'2026-12-19');
 const withLater=fixture({...primary,days:[{id:'d1',items:[]},{id:'d2',items:[]},{id:'d3',items:[event]}]});
 const original=withLater.getItem(itineraryKey);
 assert.throws(()=>updateItinerary(withLater,'tokyo',current=>({days:removeTripDay(current.days,'d1')})),/not listed/);
 assert.throws(()=>updateItinerary(withLater,'tokyo',current=>({days:addTripStop(current.days,'d3',{...event},'second-event')})),/already planned/);
 assert.equal(withLater.getItem(itineraryKey),original);
});

test('Favorites handoff offers the first available same-city listed day, not a gap, or another city',()=>{
 const [plan,other]=readItineraries(fixture());
 assert.equal(eventDatesLabel(favorite),'17 Dec 2026, 19 Dec 2026');
 assert.equal(favoriteTripDay(plan,favorite),'2026-12-19');
 assert.equal(favoriteTripDay(other,favorite),null);
 assert.equal(favoriteTripDay({...plan,startDate:'2026-12-18',days:plan.days.slice(0,1)},favorite),null);
 assert.equal(favoriteTripDay(plan,{...favorite,kind:'attraction',latitude:35.71,longitude:139.79,id:'poi:park'}),'2026-12-17');
});

test('unambiguous old favorite events are recovered, while Pip output cannot set authoritative event metadata',()=>{
 const {eventListing:_unset,...old}=event;
 const store=fixture({...primary,days:[{id:'d1',items:[old]},{id:'d2',items:[]},{id:'d3',items:[existing]}]});
 const plan=readItineraries(store)[0];
 const days=withLegacyEventDates(plan,plan.days,[favorite]);
 assert.deepEqual(days[0].items[0].eventListing,eventListing);
 assert.equal(withLegacyEventDates(plan,plan.days,[favorite,{...favorite,id:'event:another'}]),plan.days);
 const ai=validateItinerary({...primary,budget:1,days:[{items:[event]}]});
 assert.equal(ai.days[0].items[0].eventListing,undefined);
});
