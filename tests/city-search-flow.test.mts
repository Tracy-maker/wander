import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyCityMatches,withCitySearchDeadline} from '../src/utils/citySearchFlow.ts';

test('exact matches select directly but a suggested or ambiguous city remains a choice',()=>{
 const tokyo={label:'Tokyo',lat:35.68,lng:139.69};
 const suggested={...tokyo,suggestion:true};
 assert.deepEqual(classifyCityMatches([]),{kind:'empty'});
 assert.deepEqual(classifyCityMatches([tokyo]),{kind:'exact',city:tokyo});
 assert.deepEqual(classifyCityMatches([suggested]),{kind:'choices',cities:[suggested]});
 assert.equal(classifyCityMatches([tokyo,{...tokyo,label:'Tokyo, other'}]).kind,'choices');
});

test('city deadline keeps the page-owned abort controller and clears settled timers',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const controller=new AbortController();
 const timely=new AbortController();
 const aborted=(signal:AbortSignal)=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error(String(signal.reason))),{once:true}));
 const check=withCitySearchDeadline(controller,signal=>{assert.equal(signal,controller.signal);return aborted(signal);});
 const reported=assert.rejects(check,/timeout/);
 assert.equal(await withCitySearchDeadline(timely,async()=>true),true);
 t.mock.timers.tick(11_999);
 assert.equal(controller.signal.aborted,false);
 t.mock.timers.tick(1);
 await reported;
 assert.equal(controller.signal.reason,'timeout');
 assert.equal(timely.signal.aborted,false);
 const superseded=new AbortController(), cancellation=assert.rejects(withCitySearchDeadline(superseded,aborted),/superseded/);
 superseded.abort('superseded');
 await cancellation;
 t.mock.timers.tick(60_000);
 assert.equal(superseded.signal.reason,'superseded');
});
