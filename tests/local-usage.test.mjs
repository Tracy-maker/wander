import assert from 'node:assert/strict';
import {test} from 'node:test';
import {countUsage,readUsage,setLocalUsage,usageConsentKey,usageCountersKey} from '../src/utils/localUsage.ts';
function store(){
 const data=new Map();
 return {data,getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
}
test('anonymous action counts are opt-in, bounded, never contain submitted text, and revoke clears them',()=>{
 const local=store();
 countUsage('manual_plan_created',local);
 assert.equal(local.data.size,0);
 assert.equal(setLocalUsage(local,true),true);
 countUsage('manual_plan_created',local);
 countUsage('manual_plan_created',local);
 countUsage('pip_plan_ready',local);
 countUsage('private-token-or-city',local);
 assert.deepEqual(readUsage(local),{manual_plan_created:2,pip_plan_ready:1});
 assert.doesNotMatch(local.getItem(usageCountersKey),/private-token-or-city/);
 assert.equal(setLocalUsage(local,false),true);
 assert.equal(local.getItem(usageCountersKey),null);
 assert.equal(local.getItem(usageConsentKey),null);
 countUsage('expense_logged',local);
 assert.deepEqual(readUsage(local),{});
});
