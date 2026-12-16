import test from 'node:test';
import assert from 'node:assert/strict';
import {permitsMeteredProvider, quotaAllowsReservation} from '../server/provider-cost-policy.mts';
const now=1_798_000_000_000;
const quota={limit:1000,usedIncludingReservation:949,checkedAtMs:now-1_000,resetsAtMs:now+60_000,hardNoOverageLimit:true};

test('quota guard sends the reservation that reaches 95% to fallback',()=>{
 assert.equal(quotaAllowsReservation(quota,95,now),true);
 assert.equal(quotaAllowsReservation({...quota,usedIncludingReservation:950},95,now),false);
 assert.equal(quotaAllowsReservation({...quota,usedIncludingReservation:951},95,now),false);
});
test('unknown, stale, malformed or not hard capped uses the open fallback',()=>{
 assert.equal(quotaAllowsReservation(null,95,now),false);
 for(const unsafe of [
  {checkedAtMs:now-60_001},{checkedAtMs:now+1},{resetsAtMs:now},{limit:Infinity},{limit:0},
  {usedIncludingReservation:0},{usedIncludingReservation:9.5},{hardNoOverageLimit:false},
 ])assert.equal(quotaAllowsReservation({...quota,...unsafe},95,now),false);
 assert.equal(permitsMeteredProvider('travelAdvisor'),false);
});
