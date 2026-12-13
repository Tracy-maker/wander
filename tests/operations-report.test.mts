import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fromJsonLines,summarizeOperations} from '../scripts/operations-report.mts';
test('operations report measures only accepted aggregate data, with unknown usage explicitly null',()=>{
 const result=summarizeOperations([
  {service:'Pip',outcome:'ok',elapsedMs:20,completedProviderAttempts:2,observedTokens:{input:{count:50,attemptsReporting:1}},message:'DROP_PRIVATE_TEXT'},
  {service:'Pip',outcome:'timeout',elapsedMs:24000,completedProviderAttempts:1},
  {service:'Explore',outcome:'ok',elapsedMs:101,location:'DROP_PRIVATE_TEXT'},
  {service:'DROP_PRIVATE_TEXT',outcome:'ok',elapsedMs:200},
 ]);
 assert.equal(result.ignored,1);
 assert.equal(result.services[0].p95Ms,24000);
 assert.deepEqual(result.services[0].tokens?.input,{count:50,attemptsReporting:1});
 assert.deepEqual(result.services[0].tokens?.total,{count:null,attemptsReporting:0});
 assert.doesNotMatch(JSON.stringify(result),/DROP_PRIVATE_TEXT/);
 assert.deepEqual(summarizeOperations(fromJsonLines('')).services,[]);
});
test('invalid measurement records are never reflected in reports',()=>{
 assert.equal(summarizeOperations(fromJsonLines('not JSON\n{"service":"Pip","outcome":"ok","elapsedMs":-1}')).accepted,0);
 assert.throws(()=>fromJsonLines('x'.repeat(5000001)),/5 MB/);
});
