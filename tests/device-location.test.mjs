import assert from 'node:assert/strict';
import test from 'node:test';
import {requestDeviceLocation} from '../src/utils/deviceLocation.mjs';
const options={maximumAge:60000,timeout:6500,enableHighAccuracy:false};
test('a transient location timeout retries once, using the real position if provided',()=>{
 const attempts=[],seen=[];
 requestDeviceLocation({getCurrentPosition(ok,fail,opts){
  attempts.push(opts);
  attempts.length===1?fail({code:3}):ok({coords:{latitude:43.65,longitude:-79.38}});
 }},options,pos=>seen.push(pos.coords.longitude),error=>seen.push(error.code));
 assert.deepEqual(seen,[-79.38]);
 assert.equal(attempts.length,2);
 assert.ok(attempts[1].maximumAge>=options.maximumAge);
});
test('refused permission is never retried, and a superseded request cannot update the page',()=>{
 let requests=0,result=[],delayed;
 requestDeviceLocation({getCurrentPosition(_ok,fail){requests++;fail({code:1});}},options,()=>result.push('success'),e=>result.push(e.code));
 assert.deepEqual(result,[1]);assert.equal(requests,1);
 let active=true;
 requestDeviceLocation({getCurrentPosition(ok){delayed=ok;}},options,()=>result.push('late'),()=>result.push('error'),()=>active);
 active=false;delayed({});
 assert.deepEqual(result,[1]);
});
