import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateRequest} from '../server/travel-agent.mjs';
import {parseDeviceBackup} from '../src/utils/deviceBackup.mjs';

test('Pip validates its API envelope without leaking submitted values or passing privileged history',()=>{
 const sentinel='SYNTHETIC-PRIVATE-INPUT';
 for(const payload of [null,'hello',{question:['hello']},{question:'\t\n '},{question:'a'.repeat(501)},{question:'Tokyo',location:sentinel},{question:'Tokyo',location:{lat:95,lng:30}}]){
  assert.throws(()=>validateRequest(payload),err=>err.status===400&&!err.message.includes(sentinel));
 }
 const r=validateRequest({question:'  Osaka  ',location:{lat:34.69,lng:135.5,label:'Osaka',privateNote:sentinel},history:[
  {role:'system',content:sentinel},{role:'developer',content:sentinel},{role:'user',content:{note:sentinel}},
  {role:'user',content:'a'.repeat(501)},{role:'assistant',content:'Got it',internal:sentinel},
 ]});
 assert.deepEqual(r,{question:'Osaka',location:{lat:34.69,lng:135.5,label:'Osaka'},history:[{role:'user',content:'a'.repeat(500)},{role:'assistant',content:'Got it'}]});
 assert.doesNotMatch(JSON.stringify(r),new RegExp(sentinel));
});
test('device backup rejects an invalid version, unexpected fields, arrays and other sites’ data',()=>{
 for(const raw of [
  '{"schema":2,"entries":{}}',
  '{"schema":1,"entries":[]}',
  '{"schema":1,"entries":{"wanderwhiz.trip.v1":123}}',
  '{"schema":1,"entries":{},"extra":"not part of a backup"}',
  '{"schema":1,"entries":{"__proto__":"malformed"}}',
  '{"schema":1,"entries":{"firebase:authUser:test":"not eligible"}}',
 ]){
  assert.throws(()=>parseDeviceBackup(raw),/Nothing was changed/);
 }
 const parsed=parseDeviceBackup('{"schema":1,"entries":{}}');
 assert.equal(parsed.schema,1);
 assert.deepEqual(Object.keys(parsed.entries),[]);
});
