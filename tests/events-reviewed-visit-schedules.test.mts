import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {reviewedVisitScheduleProvider} from '../server/events/reviewed-visit-schedules.mts';
import type {EventRange} from '../server/events/providers.mts';

const now=new Date('2026-12-18T05:00:00Z');
const melbourne={point:{lat:-37.8136,lng:144.9631},city:'Melbourne',country:'AU',zone:'Australia/Melbourne'};
const wellington={point:{lat:-41.287,lng:174.777},city:'Wellington',country:'NZ',zone:'Pacific/Auckland'};
const rows=(place:typeof melbourne,from:string,to=from,at=now)=>{
 const range:EventRange={...place,from,to};
 return reviewedVisitScheduleProvider(range,at)?.run().events??[];
};
test('organiser-backed Melbourne and Wellington exhibitions offer real open days, not Christmas Day',()=>{
 for(const [place,expected] of [[melbourne,'NGV Triennial 2026'],[wellington,'Game Worlds: Whakaaturanga Pureiapo']] as const){
  const events=rows(place,'2026-12-24','2026-12-26');
  assert.deepEqual(events.map(e=>e.title),[expected]);
  assert.deepEqual(events[0].listedDates?.filter(d=>d>='2026-12-24'&&d<='2026-12-26'),['2026-12-24','2026-12-26']);
  assert.equal(events[0].scheduleUnverified,undefined);
  assert.deepEqual(rows(place,'2026-12-25'),[]);
 }
});
test('Queen Victoria summer market only offers verified Wednesday dates, and expiry fails closed',()=>{
 const event=rows(melbourne,'2027-01-06','2027-01-08').find(e=>e.title==='Summer Night Market');
 assert.deepEqual(event?.listedDates?.filter(d=>d<='2027-01-08'),['2027-01-06']);
 assert.equal(rows(melbourne,'2027-01-07').some(e=>e.title==='Summer Night Market'),false);
 assert.deepEqual(rows(melbourne,'2027-01-06','2027-01-08',new Date('2027-01-03T03:00:00Z')),[]);
});
test('provider rejects lookalike and wrong-location queries',()=>{
 assert.equal(reviewedVisitScheduleProvider({...melbourne,city:'Melbourne, United States',country:'US',zone:'America/New_York',from:'2026-12-24',to:'2026-12-26'},now),null);
 assert.equal(reviewedVisitScheduleProvider({...melbourne,point:{lat:-37.98,lng:145.2},from:'2026-12-24',to:'2026-12-26'},now),null);
});

test('cross-source duplicates collapse near a venue but conflicting locations stay separate',async()=>{
 const {collectEvents}=await import('../server/events/providers.mts');
 const [event]=rows(melbourne,'2026-12-24');
 const common={...event,source:'Another source',id:'other'};
 assert.equal(collectEvents([event,{...common,latitude:-37.8227,longitude:144.96928}]).total,1);
 assert.equal(collectEvents([event,{...common,latitude:-37.850,longitude:144.96928}]).total,2);
});
