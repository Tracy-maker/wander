import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAvailabilityMigrationCommand} from '../scripts/geoapify-availability-migration.mjs';
const DAY=86400000, old=20809, now=(old+1)*DAY+900000;
const state={approval:'exclusive-free-v1',day:String(old),used:'53',pending:'12',last_ms:String(old*DAY+80428000),stopped:'2',active_id:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',pilot_attempts:'10',pilot_baseline_credits:'1'};
const evidence={exclusiveFreeNoOverage:true,operatorAuthorizedAvailabilityMigration:true,oldDayAllKeyObservedNotFinal:true,currentDayAllKeyObservedZero:true,noRequestInFlight:true,noOtherAccountWriters:true,oldDay:old,currentDay:old+1,oldObservedCredits:35,currentCredits:0,observedAtMs:now-5000,digest:'f'.repeat(64)};
const make=(s=state,e=evidence,at=now)=>buildAvailabilityMigrationCommand({state:s,evidence:e,reviewedAtMs:at});
test('rejects unconfirmed evidence, a live day, stale observation, unaccounted usage and weak snapshots',()=>{
 for(const field of ['exclusiveFreeNoOverage','operatorAuthorizedAvailabilityMigration','oldDayAllKeyObservedNotFinal','currentDayAllKeyObservedZero','noRequestInFlight','noOtherAccountWriters'])
  assert.throws(()=>make(state,{...evidence,[field]:false}));
 for(const patch of [{oldObservedCredits:54},{currentCredits:1},{oldDay:old-1},{observedAtMs:now-121000},{observedAtMs:now+10},{digest:'unknown'}])
  assert.throws(()=>make(state,{...evidence,...patch}));
 for(const patch of [{stopped:'0'},{pending:'0'},{pending:'54'},{used:'2700'},{active_id:''},{approval:'pending-verification-v1'},{last_ms:String(now)}])
  assert.throws(()=>make({...state,...patch}));
 assert.throws(()=>make(state,evidence,old*DAY+80000000));
});

test('prepared command is offline, exact-snapshot CAS with explicitly observed not-final evidence',()=>{
 const command=make();
 assert.equal(command[0],'EVAL');assert.equal(command[2],4);
 assert.match(command[1],/observed_old_vendor_all_keys_not_final/);
 assert.match(command[1],/used\+50/);
 assert.match(command[1],/redis.call\('HLEN',state\)~=n/);
 assert.equal(command.slice(7,12).join(','),[old,old+1,35,0,evidence.observedAtMs].join(','));
 assert.equal(command.at(-1),'53'); // sorted final field 'used', exact previously booked credits
});
