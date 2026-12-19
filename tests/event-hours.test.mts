import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifiedSchedule,verifiedScheduleDates,localEventHours} from '../src/utils/eventHours.ts';
import {eventOccursOn,eventHoursForDate,eventItem,canPlan} from '../src/utils/tripPlan.ts';
import {assertScheduledEventChanges,scheduledEvent} from '../src/utils/pipItinerary.ts';
import type {EditableItinerary} from '../src/utils/pipItinerary.ts';
import {offlineRegionalEvents} from '../server/events/offline-regional-events.mts';

const data={kind:'exhibition',from:'2026-12-22',to:'2026-12-27',checkedOn:'2026-12-18',
 zone:'Australia/Melbourne',sourceUrl:'https://museum.example/exhibition',
 hours:[{days:[0,1,2,3,4,5,6],opens:'10:00',closes:'17:00'}],
 exceptions:{'2026-12-25':null,'2026-12-26':{opens:'12:00',closes:'16:00'}}};
test('reviewed hours preserve closed dates, overrides, venue and itinerary eligibility',()=>{
 const snapshot={country:'AU',zone:data.zone,checkedOn:'2026-12-18',expiresOn:'2026-12-31',
  events:[{id:'verified',title:'Exhibition',city:'Melbourne',date:data.from,lat:-37.82,lng:144.97,
   venue:'Museum',address:'Museum',category:'Exhibition',publisher:'Museum',url:data.sourceUrl,verifiedSchedule:data}]};
 const run=offlineRegionalEvents(snapshot,{id:'reviewed',name:'Reviewed',publisherLink:false,credits:()=>''});
 const range={city:'Melbourne',country:'AU',zone:data.zone,point:{lat:-37.82,lng:144.97},from:'2026-12-25',to:'2026-12-25'};
 const now=new Date('2026-12-18T02:00:00Z');
 assert.deepEqual(run(range,now).events,[]);
 const [item]=run({...range,from:'2026-12-26',to:'2026-12-26'},now).events;
 assert.equal(item.venue,'Museum');
 assert.equal(eventOccursOn(item,'2026-12-25'),false);
 assert.deepEqual(eventHoursForDate(item,'2026-12-26'),{opens:'12:00',closes:'16:00'});
 const saved=eventItem(item,{name:'Melbourne',country:'AU'});
 assert.equal(saved?.verifiedSchedule?.sourceUrl,data.sourceUrl);
 assert.equal(canPlan(saved??undefined,'2026-12-25'),false);
 assert.equal(canPlan(saved??undefined,'2026-12-26'),true);
 assert.equal(run({...range,from:'2026-12-26',to:'2026-12-26'},new Date('2027-01-01T12:00:00Z')).events.length,0);
});
test('weekday markets, malformed hours or absent closure evidence do not widen a calendar',()=>{
 const market=verifiedSchedule({...data,kind:'market',hours:[{days:[3],opens:'17:00',closes:'22:00'}],exceptions:{}});
 assert.ok(market);assert.deepEqual(verifiedScheduleDates(market),['2026-12-23']);
 assert.equal(localEventHours(market,'2026-12-24'),undefined);
 for(const patch of [{exceptions:undefined},{zone:'Not/Real'},{sourceUrl:'http://museum.example'},
  {hours:[{days:[3],opens:'22:00',closes:'08:00'}]},{exceptions:{'2026-12-28':null}}]){
  assert.equal(verifiedSchedule({...data,...patch}),undefined);
  assert.equal(eventOccursOn({start:data.from,end:data.to,listedDates:['2026-12-23'],verifiedSchedule:{...data,...patch}},'2026-12-23'),false);
 }
});

test('the itinerary write boundary rejects closed dates and explicit times outside local hours',()=>{
 const event=scheduledEvent({id:'event:reviewed',start:data.from,end:data.to,verifiedSchedule:data});
 assert.ok(event);
 const itinerary=(date:string,time:string,include=true)=>({
  startDate:date,days:[{items:include?[{id:'a',title:'Museum',time,eventListing:event}]:[]}]
 } as EditableItinerary);
 const empty=itinerary('2026-12-26','',false);
 assert.doesNotThrow(()=>assertScheduledEventChanges(empty,itinerary('2026-12-26','')));
 assert.doesNotThrow(()=>assertScheduledEventChanges(empty,itinerary('2026-12-26','12:00')));
 assert.throws(()=>assertScheduledEventChanges(empty,itinerary('2026-12-26','11:59')),/12:00–16:00/);
 assert.throws(()=>assertScheduledEventChanges(itinerary('2026-12-26','12:00'),itinerary('2026-12-26','16:00')),/12:00–16:00/);
 assert.throws(()=>assertScheduledEventChanges(empty,itinerary('2026-12-25','12:00')),/not listed/);
});
