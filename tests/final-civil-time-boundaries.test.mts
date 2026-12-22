import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clock,solarPosition,solarAltitude,daylight} from '../src/utils/worldTime.ts';
import {tripReviewClock} from '../src/utils/tripLifecycle.ts';
import {tripDate,validDate} from '../src/utils/pipItinerary.ts';
import {actualExpenseDateError,shiftDay,shiftMonth,validDay} from '../src/utils/tripPlan.ts';
import {globePosition,nearestGlobeCity} from '../src/app/components/WorldGlobe/globeGeometry.ts';

test('the same instant straddles New Year at the International Date Line without changing a trip civil date',()=>{
 const instant=new Date('2026-12-31T10:30:00Z');
 assert.equal(clock(instant,'Pacific/Kiritimati').time,'00:30:00');
 assert.match(clock(instant,'Pacific/Kiritimati').date,/1 Jan/);
 assert.equal(clock(instant,'Pacific/Pago_Pago').time,'23:30:00');
 assert.match(clock(instant,'Pacific/Pago_Pago').date,/30 Dec/);
 assert.deepEqual(tripReviewClock('Pacific/Kiritimati',instant),{today:'2027-01-01',evening:false});
 assert.deepEqual(tripReviewClock('Pacific/Pago_Pago',instant),{today:'2026-12-30',evening:true});
 assert.equal(tripDate('2026-12-31',1),'2027-01-01');
});

test('DST spring gap and fall repeated hour are distinct instants and preserve the local civil date',()=>{
 const zone='America/New_York';
 const pre=clock(new Date('2026-03-08T06:59:00Z'),zone),post=clock(new Date('2026-03-08T07:00:00Z'),zone);
 assert.equal(pre.time,'01:59:00');assert.equal(pre.offset,'GMT-5');
 assert.equal(post.time,'03:00:00');assert.equal(post.offset,'GMT-4');assert.equal(pre.date,post.date);
 const first=clock(new Date('2026-11-01T05:30:00Z'),zone),second=clock(new Date('2026-11-01T06:30:00Z'),zone);
 assert.equal(first.time,'01:30:00');assert.equal(second.time,'01:30:00');
 assert.equal(first.offset,'GMT-4');assert.equal(second.offset,'GMT-5');
 assert.equal(tripReviewClock(zone,new Date('2026-11-01T06:30:00Z')).today,'2026-11-01');
});

test('leap day remains a valid civil date for itinerary, expense and calendar, invalid dates stay invalid',()=>{
 assert.equal(validDate('2028-02-29'),true);assert.equal(validDay('2028-02-29'),true);
 assert.equal(validDate('2027-02-29'),false);assert.equal(validDay('2027-02-29'),false);
 assert.equal(tripDate('2028-02-28',1),'2028-02-29');assert.equal(tripDate('2028-02-28',2),'2028-03-01');
 assert.equal(shiftDay('2028-03-01',-1),'2028-02-29');assert.equal(shiftMonth('2026-12',1),'2027-01');
 assert.ok(actualExpenseDateError('2028-02-29','2028-02-28'));assert.ok(!actualExpenseDateError('2028-02-29','2028-02-29'));
 const sun=solarPosition(new Date('2028-02-29T12:00:00Z'));
 assert.ok(Number.isFinite(sun.declination)&&Number.isFinite(sun.longitude));
 assert.equal(daylight(solarAltitude(0,sun.longitude,sun)),'Daylight');
});

test('3D nearest-city selection crosses the antimeridian through the short arc, never a fabricated city',()=>{
 const suva={name:'Suva',zone:'Pacific/Fiji',lat:-18.1248,lng:178.4501};
 const apia={name:'Apia',zone:'Pacific/Apia',lat:-13.8333,lng:-171.75};
 const hit=nearestGlobeCity(globePosition(-18.1248,-179.9),[suva,apia]);
 assert.equal(hit?.city.name,'Suva');assert.ok(hit!.km<200);
 assert.equal(nearestGlobeCity(globePosition(0,170),[suva,apia]),null);
});
